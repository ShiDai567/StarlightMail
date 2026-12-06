"""
邮件 HTTP 视图

端点：
  GET    /api/v1/mail/folders                       文件夹列表
  GET    /api/v1/mail/folders/<id>/emails           某文件夹下邮件列表
  GET    /api/v1/mail/emails/<id>                   邮件元数据 + 正文 + 附件
  GET    /api/v1/mail/emails/<id>/content           邮件正文（懒加载）
  GET    /api/v1/mail/emails/<id>/attachments/<aid> 下载附件
  POST   /api/v1/mail/send                          通过 SMTP 发邮件
  POST   /api/v1/mail/sync                          手动触发同步
  POST   /api/v1/mail/emails/<id>/read              标记已读 / 未读
  POST   /api/v1/mail/emails/<id>/flag              切换星标
  POST   /api/v1/mail/emails/<id>/move              在文件夹之间移动（已归档 / 已删除）
"""

from __future__ import annotations

import json
import logging
from typing import Optional

from django.http import FileResponse, Http404, JsonResponse
from django.utils.http import content_disposition_header
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator
from django.utils import timezone

from apps.accounts.services import (
    AuthError,
    ResolvedSession,
    resolve_bearer_token,
)
from apps.mail.models import Attachment, Email, EmailContent, MailFolder
from apps.mail.services import IMAPMailService, SMTPMailService

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# 辅助
# ---------------------------------------------------------------------------

def _auth(request) -> Optional[ResolvedSession]:
    return resolve_bearer_token(request.headers.get("Authorization", ""))


def _err(code: str, message: str, status: int = 400) -> JsonResponse:
    return JsonResponse({"error": code, "message": message}, status=status)


def _folder_to_dict(folder: MailFolder) -> dict:
    return {
        "id": folder.id,
        "name": folder.name,
        "path": folder.path,
        "kind": folder.kind,
        "parent_id": folder.parent_id,
        "unread_count": folder.live_unread,
        "total_count": folder.live_total,
        "uid_validity": folder.uid_validity,
        "uid_next": folder.uid_next,
        "last_synced_at": folder.last_synced_at.isoformat() if folder.last_synced_at else None,
    }


def _email_summary_to_dict(email: Email) -> dict:
    return {
        "id": email.id,
        "folder_id": email.folder_id,
        "folder_kind": email.folder.kind,
        "msg_uid": str(email.msg_uid),
        "message_id": email.message_id,
        "from": _format_address(email.from_address, email.from_name),
        "from_address": email.from_address,
        "from_name": email.from_name,
        "to": email.to_addresses,
        "cc": email.cc_addresses,
        "to_recipients": _recipient_addresses(email.to_addresses),
        "cc_recipients": _recipient_addresses(email.cc_addresses),
        "subject": email.subject or "(无主题)",
        "preview": _make_preview(email),
        "date": email.mail_date.isoformat() if email.mail_date else None,
        "mail_date": email.mail_date.isoformat() if email.mail_date else None,
        "is_read": email.is_read,
        "is_flagged": email.is_flagged,
        "has_attachments": email.has_attachments,
        "size": email.size,
    }


def _recipient_addresses(raw):
    from email.utils import getaddresses

    if not raw:
        return []
    if raw.startswith("["):
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list) and all(isinstance(item, str) for item in parsed):
                return [address for _, address in getaddresses(parsed) if address]
        except ValueError:
            pass
    return [address for _, address in getaddresses([raw]) if address]


def _format_address(email: str, name: str) -> str:
    if name and name != email:
        return f"{name} <{email}>"
    return email


def _make_preview(email: Email) -> str:
    try:
        content = email.content
    except EmailContent.DoesNotExist:
        return ""
    src = content.body_text or content.body_html or ""
    if not src:
        return ""
    # 去标签
    import re
    text = re.sub(r"<[^>]+>", " ", src)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:200]


# ---------------------------------------------------------------------------
# 文件夹
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class FolderListView(View):
    """GET /api/v1/mail/folders"""

    def get(self, request):
        auth = _auth(request)
        if auth is None:
            return _err("unauthorized", "请先登录", 401)
        from django.db.models import Count, Q

        folders = MailFolder.objects.filter(user=auth.user).annotate(
            live_total=Count("emails"),
            live_unread=Count("emails", filter=Q(emails__is_read=False)),
        ).order_by("kind", "path")
        return JsonResponse({
            "folders": [_folder_to_dict(f) for f in folders],
            "starred_count": Email.objects.filter(user=auth.user, is_flagged=True).count(),
        })


# ---------------------------------------------------------------------------
# 文件夹下的邮件列表
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class FolderEmailListView(View):
    """GET /api/v1/mail/folders/<id>/emails"""

    def get(self, request, folder_id: int):
        return self.list_emails(request, folder_id)

    @staticmethod
    def list_emails(request, folder_id, forced_filter=None):
        auth = _auth(request)
        if auth is None:
            return _err("unauthorized", "请先登录", 401)
        try:
            page = int(request.GET.get("page", 1))
            page_size = min(int(request.GET.get("page_size", 50)), 200)
        except (TypeError, ValueError):
            return _err("invalid_parameter", "page / page_size 必须是整数", 400)
        if page < 1 or page_size < 1:
            return _err("invalid_parameter", "page / page_size 必须大于零", 400)

        query = request.GET.get("q", "").strip()
        filter_by = request.GET.get("filter", "all")
        if len(query) > 300 or filter_by not in {"all", "starred", "unread"}:
            return _err("invalid_parameter", "搜索词过长或筛选参数无效", 400)

        starred_only = forced_filter == "starred"
        mails, total, has_more = IMAPMailService.list_mails(
            user=auth.user, password=auth.imap_password,
            folder_id=folder_id, page=page, page_size=page_size,
            query=query, filter_by=filter_by,
            auto_sync=not starred_only, starred_only=starred_only,
        )
        response = JsonResponse({
            "emails": [_email_summary_to_dict(m) for m in mails],
            "total": total,
            "page": page,
            "page_size": page_size,
            "has_more": has_more,
        })
        response.headers["Cache-Control"] = "no-store"
        return response


class StarredEmailListView(View):
    def get(self, request):
        return FolderEmailListView.list_emails(request, None, "starred")


# ---------------------------------------------------------------------------
# 单封邮件详情
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class EmailDetailView(View):
    """GET /api/v1/mail/emails/<id>"""

    def get(self, request, email_id: int):
        auth = _auth(request)
        if auth is None:
            return _err("unauthorized", "请先登录", 401)
        email_obj, content, attachments = IMAPMailService.get_message_with_attachments(
            auth.user, email_id,
        )
        if email_obj is None:
            return _err("not_found", "邮件不存在", 404)
        return JsonResponse({
            **_email_summary_to_dict(email_obj),
            "reply_to_recipients": _recipient_addresses(email_obj.reply_to_addresses),
            "bcc_recipients": (
                _recipient_addresses(email_obj.bcc_addresses)
                if email_obj.folder.kind == MailFolder.KIND_DRAFTS else []
            ),
            "draft_subject": email_obj.subject if email_obj.folder.kind == MailFolder.KIND_DRAFTS else None,
            "body_html": (content.body_html if content else None),
            "body_text": (content.body_text if content else None),
            "attachments": [_attachment_to_dict(a) for a in attachments],
        })


@method_decorator(csrf_exempt, name="dispatch")
class EmailContentView(View):
    """GET /api/v1/mail/emails/<id>/content  懒加载正文"""

    def get(self, request, email_id: int):
        auth = _auth(request)
        if auth is None:
            return _err("unauthorized", "请先登录", 401)
        try:
            email_obj = Email.objects.get(pk=email_id, user=auth.user)
        except Email.DoesNotExist:
            return _err("not_found", "邮件不存在", 404)
        try:
            content = email_obj.content
        except EmailContent.DoesNotExist:
            content = None
        return JsonResponse({
            "email_id": email_obj.id,
            "body_html": content.body_html if content else None,
            "body_text": content.body_text if content else None,
        })


# ---------------------------------------------------------------------------
# 附件下载
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class AttachmentDownloadView(View):
    """GET /api/v1/mail/emails/<id>/attachments/<aid>"""

    def get(self, request, email_id: int, attachment_id: int):
        auth = _auth(request)
        if auth is None:
            return _err("unauthorized", "请先登录", 401)
        try:
            att = Attachment.objects.select_related("email").get(
                pk=attachment_id, email_id=email_id, email__user=auth.user,
            )
        except Attachment.DoesNotExist:
            return _err("not_found", "附件不存在", 404)

        file_path = IMAPMailService._attachment_disk_path(att.storage_path)
        if file_path and file_path.is_file():
            return FileResponse(
                file_path.open("rb"),
                as_attachment=True,
                filename=att.filename,
                content_type=att.content_type or "application/octet-stream",
            )

        attachment_data = IMAPMailService.fetch_attachment(
            user=auth.user,
            password=auth.imap_password,
            email_id=email_id,
            attachment_id=attachment_id,
        )
        if attachment_data is not None:
            from django.http import HttpResponse
            response = HttpResponse(
                attachment_data,
                content_type=att.content_type or "application/octet-stream",
            )
            response["Content-Disposition"] = content_disposition_header(True, att.filename)
            return response

        return _err("not_found", "附件数据不可用", 404)


def _attachment_to_dict(a: Attachment) -> dict:
    return {
        "id": a.id,
        "filename": a.filename,
        "content_type": a.content_type,
        "file_size": a.file_size,
        "content_id": a.content_id,
    }


# ---------------------------------------------------------------------------
# 发送
# ---------------------------------------------------------------------------

def _compose_payload(request):
    multipart = request.content_type == "multipart/form-data"
    data = json.loads(request.POST.get("payload", "{}") if multipart else request.body or b"{}")
    if not isinstance(data, dict):
        raise ValueError("请求体必须是 JSON 对象")
    for key in ("to", "subject", "body"):
        if key in data and not isinstance(data[key], str):
            raise ValueError("收件人、主题和正文必须是文本")
    for key in ("cc", "bcc"):
        addresses = data.get(key) or []
        if not isinstance(addresses, list) or not all(isinstance(address, str) for address in addresses):
            raise ValueError("抄送、密送必须是地址列表")
    files = request.FILES.getlist("attachments") if multipart else []
    if len(files) > 20 or sum(file.size for file in files) > 20 * 1024 * 1024:
        raise ValueError("最多添加 20 个附件，合计不超过 20 MB")
    return data, [(file.name, file.content_type, file.read()) for file in files]

@method_decorator(csrf_exempt, name="dispatch")
class SendMailView(View):
    """POST /api/v1/mail/send"""

    def post(self, request):
        auth = _auth(request)
        if auth is None:
            return _err("unauthorized", "请先登录", 401)
        try:
            data, attachments = _compose_payload(request)
        except ValueError as e:
            return _err("invalid_json", str(e), 400)
        to = (data.get("to") or "").strip()
        subject = (data.get("subject") or "").strip()
        body = (data.get("body") or "").strip()
        cc = data.get("cc") or []
        bcc = data.get("bcc") or []

        if not to or not subject or not body:
            return _err("missing_fields", "to / subject / body 不能为空", 400)

        try:
            message_id = SMTPMailService.send_email(
                from_email=auth.email,
                password=auth.imap_password,
                to_emails=[a.strip() for a in to.split(",") if a.strip()],
                subject=subject,
                body=body,
                cc_emails=cc or None,
                bcc_emails=bcc or None,
                **({"attachments": attachments} if attachments else {}),
            )
        except Exception as e:
            logger.exception("SMTP send failed: %s", e)
            return _err("smtp_error", str(e), 500)

        return JsonResponse({
            "ok": True,
            "message_id": message_id,
            "to": to,
            "subject": subject,
        })


# ---------------------------------------------------------------------------
# 保存草稿
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class SaveDraftView(View):
    """POST /api/v1/mail/drafts"""

    def post(self, request):
        auth = _auth(request)
        if auth is None:
            return _err("unauthorized", "请先登录", 401)
        try:
            data, attachments = _compose_payload(request)
            draft_id = data.get("draft_id")
            if draft_id is not None and (type(draft_id) is not int or draft_id < 1):
                raise ValueError("草稿编号无效")
        except ValueError as e:
            return _err("invalid_json", str(e), 400)

        to = (data.get("to") or "").strip()
        subject = (data.get("subject") or "").strip()
        body = data.get("body") or ""

        draft = None
        if draft_id is not None:
            draft = Email.objects.select_related("folder").filter(
                pk=draft_id, user=auth.user, folder__kind=MailFolder.KIND_DRAFTS,
            ).first()
            if draft is None:
                return _err("not_found", "原草稿不存在，编辑内容仍可另存", 404)

        # 允许保存空草稿
        saved = IMAPMailService.save_draft(
            user=auth.user,
            password=auth.imap_password,
            to=to,
            subject=subject,
            body=body,
            cc=data.get("cc"),
            bcc=data.get("bcc"),
            attachments=attachments,
            draft=draft,
        )
        if not saved:
            return _err("draft_save_failed", "草稿保存失败", 500)

        return JsonResponse({"ok": True, "draft_id": getattr(saved, "id", None)})


# ---------------------------------------------------------------------------
# 同步
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class SyncMailView(View):
    """POST /api/v1/mail/sync"""

    def post(self, request):
        auth = _auth(request)
        if auth is None:
            return _err("unauthorized", "请先登录", 401)
        try:
            result = IMAPMailService.sync_user(auth.user, auth.imap_password)
        except Exception as e:
            logger.exception("Sync failed: %s", e)
            return _err("sync_error", str(e), 500)
        total = sum(result.values())
        return JsonResponse({
            "ok": True,
            "synced_count": total,
            "by_folder": result,
        })


# ---------------------------------------------------------------------------
# 标记已读 / 切换星标
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class EmailReadView(View):
    """POST /api/v1/mail/emails/<id>/read"""

    def post(self, request, email_id: int):
        auth = _auth(request)
        if auth is None:
            return _err("unauthorized", "请先登录", 401)
        try:
            data = json.loads(request.body or b"{}")
        except json.JSONDecodeError:
            data = {}
        is_read = bool(data.get("is_read", True))
        try:
            email_obj = Email.objects.get(pk=email_id, user=auth.user)
        except Email.DoesNotExist:
            return _err("not_found", "邮件不存在", 404)
        # 同步 IMAP \Seen 标记
        try:
            IMAPMailService.set_flag_imap(
                user=auth.user,
                password=auth.imap_password,
                msg_uid=email_obj.msg_uid,
                folder_path=email_obj.folder.path,
                flag="\\Seen",
                value=is_read,
            )
        except Exception as e:
            logger.warning("IMAP read sync failed for %s: %s", email_id, e)
            return _err("imap_flag_failed", "标记已读失败，请重试", 502)

        email_obj.is_read = is_read
        email_obj.save(update_fields=["is_read"])

        # 刷新文件夹 unread_count
        folder = email_obj.folder
        folder.unread_count = Email.objects.filter(
            folder=folder, is_read=False,
        ).count()
        folder.save(update_fields=["unread_count"])

        return JsonResponse({"ok": True, "is_read": email_obj.is_read})


@method_decorator(csrf_exempt, name="dispatch")
class EmailFlagView(View):
    """POST /api/v1/mail/emails/<id>/flag"""

    def post(self, request, email_id: int):
        auth = _auth(request)
        if auth is None:
            return _err("unauthorized", "请先登录", 401)
        try:
            data = json.loads(request.body or b"{}")
        except json.JSONDecodeError:
            data = {}
        flagged = bool(data.get("flagged", True))
        try:
            email_obj = Email.objects.get(pk=email_id, user=auth.user)
        except Email.DoesNotExist:
            return _err("not_found", "邮件不存在", 404)
        # 同步 IMAP \Flagged 标记
        try:
            IMAPMailService.set_flag_imap(
                user=auth.user,
                password=auth.imap_password,
                msg_uid=email_obj.msg_uid,
                folder_path=email_obj.folder.path,
                flag="\\Flagged",
                value=flagged,
            )
        except Exception as e:
            logger.warning("IMAP flag sync failed for %s: %s", email_id, e)
            return _err("imap_flag_failed", "修改星标失败，请重试", 502)

        email_obj.is_flagged = flagged
        email_obj.save(update_fields=["is_flagged"])

        return JsonResponse({"ok": True, "is_flagged": email_obj.is_flagged})


# ---------------------------------------------------------------------------
# 移动到指定类别（trash / archive / 还原）
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class EmailMoveView(View):
    """
    POST /api/v1/mail/emails/<id>/move
    Body: { "kind": "trash" | "archive" | "inbox" }
    先同步到 IMAP 服务器（COPY + STORE \\Deleted + EXPUNGE），成功后更新本地。
    """

    VALID_KINDS = {"trash", "archive", "inbox", "junk"}

    def post(self, request, email_id: int):
        auth = _auth(request)
        if auth is None:
            return _err("unauthorized", "请先登录", 401)
        try:
            data = json.loads(request.body or b"{}")
        except json.JSONDecodeError:
            return _err("invalid_json", "请求体不是合法 JSON", 400)
        kind = (data.get("kind") or "").lower()
        if kind not in self.VALID_KINDS:
            return _err("invalid_kind", f"不支持的 kind: {kind}", 400)

        try:
            email_obj = Email.objects.select_related("folder").get(
                pk=email_id, user=auth.user,
            )
        except Email.DoesNotExist:
            return _err("not_found", "邮件不存在", 404)

        target = MailFolder.objects.filter(user=auth.user, kind=kind).first()
        if target is None:
            return _err("folder_not_found", f"没有类型为 {kind} 的文件夹", 404)

        imap_ok = IMAPMailService.move_email(
            user=auth.user,
            password=auth.imap_password,
            msg_uid=email_obj.msg_uid,
            source_path=email_obj.folder.path,
            target_path=target.path,
        )
        if not imap_ok:
            return _err("imap_move_failed", "服务器端移动失败，请重试", 502)

        email_obj.folder = target
        email_obj.save(update_fields=["folder"])
        return JsonResponse({"ok": True, "folder_id": target.id})
