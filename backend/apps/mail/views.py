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
        "unread_count": folder.unread_count,
        "total_count": folder.total_count,
        "uid_validity": folder.uid_validity,
        "uid_next": folder.uid_next,
        "last_synced_at": folder.last_synced_at.isoformat() if folder.last_synced_at else None,
    }


def _email_summary_to_dict(email: Email) -> dict:
    return {
        "id": email.id,
        "folder_id": email.folder_id,
        "msg_uid": str(email.msg_uid),
        "message_id": email.message_id,
        "from": _format_address(email.from_address, email.from_name),
        "from_address": email.from_address,
        "from_name": email.from_name,
        "to": email.to_addresses,
        "cc": email.cc_addresses,
        "subject": email.subject or "(无主题)",
        "preview": _make_preview(email),
        "date": email.mail_date.isoformat() if email.mail_date else None,
        "mail_date": email.mail_date.isoformat() if email.mail_date else None,
        "is_read": email.is_read,
        "is_flagged": email.is_flagged,
        "has_attachments": email.has_attachments,
        "size": email.size,
    }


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
        folders = list(
            MailFolder.objects.filter(user=auth.user).order_by("kind", "path")
        )
        return JsonResponse({"folders": [_folder_to_dict(f) for f in folders]})


# ---------------------------------------------------------------------------
# 文件夹下的邮件列表
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class FolderEmailListView(View):
    """GET /api/v1/mail/folders/<id>/emails"""

    def get(self, request, folder_id: int):
        auth = _auth(request)
        if auth is None:
            return _err("unauthorized", "请先登录", 401)
        try:
            page = int(request.GET.get("page", 1))
            page_size = min(int(request.GET.get("page_size", 50)), 200)
        except (TypeError, ValueError):
            return _err("invalid_parameter", "page / page_size 必须是整数", 400)

        mails, total, has_more = IMAPMailService.list_mails(
            user=auth.user, password=auth.imap_password,
            folder_id=folder_id, page=page, page_size=page_size,
        )
        return JsonResponse({
            "emails": [_email_summary_to_dict(m) for m in mails],
            "total": total,
            "page": page,
            "page_size": page_size,
            "has_more": has_more,
        })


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

        if att.storage_path:
            from pathlib import Path
            from django.conf import settings
            file_path = Path(settings.MEDIA_ROOT) / att.storage_path
            if file_path.exists():
                return FileResponse(
                    open(file_path, "rb"),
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
            response["Content-Disposition"] = f'attachment; filename="{att.filename}"'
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

@method_decorator(csrf_exempt, name="dispatch")
class SendMailView(View):
    """POST /api/v1/mail/send"""

    def post(self, request):
        auth = _auth(request)
        if auth is None:
            return _err("unauthorized", "请先登录", 401)
        try:
            data = json.loads(request.body or b"{}")
        except json.JSONDecodeError:
            return _err("invalid_json", "请求体不是合法 JSON", 400)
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
            data = json.loads(request.body or b"{}")
        except json.JSONDecodeError:
            return _err("invalid_json", "请求体不是合法 JSON", 400)

        to = (data.get("to") or "").strip()
        subject = (data.get("subject") or "").strip()
        body = (data.get("body") or "").strip()

        # 允许保存空草稿
        ok = IMAPMailService.save_draft(
            email=auth.email,
            password=auth.imap_password,
            to=to,
            subject=subject,
            body=body,
        )
        if not ok:
            return _err("draft_save_failed", "草稿保存失败", 500)

        draft_uid = IMAPMailService.get_last_draft_uid(
            email=auth.email,
            password=auth.imap_password,
        ) if hasattr(IMAPMailService, "get_last_draft_uid") else None

        return JsonResponse({"ok": True, "draft_id": draft_uid, "msg_uid": draft_uid})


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
        email_obj.is_read = is_read
        email_obj.save(update_fields=["is_read"])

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
        email_obj.is_flagged = flagged
        email_obj.save(update_fields=["is_flagged"])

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
