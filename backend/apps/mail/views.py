"""
邮件服务核心视图

提供收件箱列表、邮件详情、发送邮件、域名列表、邮件同步等 API 端点。
同步策略：
  1. 首次登录：全量拉取 IMAP → 存入数据库 (SyncedMail)
  2. 后续访问：优先从数据库读取，增量同步新邮件
  3. 手动/定时刷新：执行增量同步
"""

import json
import logging
import datetime
import imaplib
from django.http import JsonResponse
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator
from django.utils import timezone
from django.conf import settings

from apps.accounts.models import UserSession
from apps.accounts.views import _decrypt_password
from apps.mail.services import IMAPMailService, SMTPMailService, IMAPConnectionPool, get_mail_config
from apps.mail.models import UserMailAccount, SyncedMail

logger = logging.getLogger(__name__)


def get_auth_user_session(request):
    """从请求头中提取 Bearer Token，返回 (user, email, password, session) 或 (None, None, None, None)。"""
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return None, None, None, None

    token = auth_header.split(" ", 1)[1].strip()
    if not token:
        return None, None, None, None

    try:
        session = UserSession.objects.select_related("user").get(id=token)
    except (UserSession.DoesNotExist, Exception):
        return None, None, None, None

    if session.is_expired:
        session.delete()
        return None, None, None, None

    password = _decrypt_password(session.password_encrypted)
    return session.user, session.email, password, session


def _detect_sent_folder(email: str, password: str) -> str:
    """
    检测 Sent 文件夹名称的通用辅助函数。
    避免在多个视图中重复检测逻辑。
    """
    sent_folder = "Sent"
    probe_conn = None
    try:
        cfg = get_mail_config(email)
        if cfg.imap_use_ssl:
            probe_conn = imaplib.IMAP4_SSL(cfg.imap_host, cfg.imap_port)
        else:
            probe_conn = imaplib.IMAP4(cfg.imap_host, cfg.imap_port)

        status, _ = probe_conn.login(email, password)
        if status == "OK":
            sent_folder = IMAPMailService.detect_sent_folder(probe_conn)
        else:
            logger.warning("IMAP login failed during Sent folder detection for %s", email)
    except Exception as e:
        logger.warning("Sent folder detection failed for %s: %s", email, str(e))
    finally:
        if probe_conn:
            try:
                probe_conn.logout()
            except Exception:
                pass

    return sent_folder


def _mail_to_dict(mail):
    """将 SyncedMail 模型对象转换为 API 返回的字典格式。"""
    date_val = mail.date.isoformat() if mail.date else timezone.now().isoformat()
    return {
        "id": str(mail.id),
        "subject": mail.subject,
        "from": mail.sender,
        "date": date_val,
        "preview": mail.body_preview,
        "is_read": mail.is_read,
    }


@method_decorator(csrf_exempt, name="dispatch")
class DomainListView(View):
    """
    GET /api/v1/mail/domains
    返回系统支持的所有邮箱域名列表。
    """

    def get(self, request):
        domains = getattr(settings, "MAIL_DOMAINS", ["example.com"])
        return JsonResponse({
            "domains": [{"label": d, "value": d} for d in domains]
        })


@method_decorator(csrf_exempt, name="dispatch")
class InboxView(View):
    """
    GET /api/v1/mail/inbox
    获取收件箱邮件列表。
    支持 page / page_size 分页参数。
    """

    def get(self, request):
        user, email, password, session = get_auth_user_session(request)
        if not email:
            return JsonResponse({"error": "unauthorized"}, status=401)

        try:
            page = int(request.GET.get("page", 1))
            page_size = int(request.GET.get("page_size", 20))
        except (ValueError, TypeError):
            return JsonResponse({"error": "invalid_parameter", "message": "page and page_size must be integers"}, status=400)

        try:
            messages = IMAPMailService.list_mails(email, password, folder="INBOX", page=page, page_size=page_size, user=user)
        except Exception as e:
            return JsonResponse({"error": "imap_error", "message": str(e)}, status=500)

        results = [
            {
                "id": msg.id,
                "subject": msg.subject,
                "from": msg.sender,
                "date": msg.date,
                "preview": msg.preview,
                "is_read": msg.is_read,
            }
            for msg in messages
        ]

        return JsonResponse({"results": results})


@method_decorator(csrf_exempt, name="dispatch")
class MailDetailView(View):
    """
    GET /api/v1/mail/<msg_id>
    从本地数据库获取单封邮件的完整内容。
    """

    def get(self, request, msg_id):
        user, email, password, session = get_auth_user_session(request)
        if not email:
            return JsonResponse({"error": "unauthorized"}, status=401)

        try:
            account = UserMailAccount.objects.filter(email=email).first()
            if not account:
                return JsonResponse({"error": "account_not_found"}, status=404)

            mail = SyncedMail.objects.filter(user_account=account, id=msg_id).first()
            if not mail:
                return JsonResponse({"error": "message_not_found"}, status=404)

            date_val = mail.date.isoformat() if mail.date else timezone.now().isoformat()
            return JsonResponse({
                "id": str(mail.id),
                "subject": mail.subject or "(无主题)",
                "from": mail.sender,
                "to": mail.recipients,
                "date": date_val,
                "body": mail.body_html or mail.body_text or "",
                "is_read": mail.is_read,
            })

        except Exception as e:
            return JsonResponse({"error": "server_error", "message": str(e)}, status=500)


@method_decorator(csrf_exempt, name="dispatch")
class SentMailView(View):
    """
    GET /api/v1/mail/sent
    获取已发送邮件列表。
    自动探测 Sent 文件夹的真实名称，兼容各种邮件服务商。
    """

    def get(self, request):
        user, email, password, session = get_auth_user_session(request)
        if not email:
            return JsonResponse({"error": "unauthorized"}, status=401)

        page = int(request.GET.get("page", 1))
        page_size = int(request.GET.get("page_size", 20))

        sent_folder = _detect_sent_folder(email, password)

        try:
            messages = IMAPMailService.list_mails(email, password, folder=sent_folder, page=page, page_size=page_size, user=user)
        except Exception as e:
            return JsonResponse({"error": "imap_error", "message": str(e)}, status=500)

        results = [_mail_to_dict_from_msg(msg) for msg in messages]
        return JsonResponse({"results": results})


def _mail_to_dict_from_msg(msg):
    """将 MailMessage dataclass 转换为 API 返回格式。"""
    return {
        "id": msg.id,
        "subject": msg.subject,
        "from": msg.sender,
        "date": msg.date,
        "preview": msg.preview,
        "is_read": msg.is_read,
    }


@method_decorator(csrf_exempt, name="dispatch")
class DraftsView(View):
    """
    GET /api/v1/mail/drafts
    获取草稿箱邮件列表。
    自动探测 Drafts 文件夹的真实名称，兼容各种邮件服务商。
    """

    def get(self, request):
        user, email, password, session = get_auth_user_session(request)
        if not email:
            return JsonResponse({"error": "unauthorized"}, status=401)

        page = int(request.GET.get("page", 1))
        page_size = int(request.GET.get("page_size", 20))

        conn = None
        try:
            cfg = get_mail_config(email)
            if cfg.imap_use_ssl:
                conn = imaplib.IMAP4_SSL(cfg.imap_host, cfg.imap_port)
            else:
                conn = imaplib.IMAP4(cfg.imap_host, cfg.imap_port)
            status, _ = conn.login(email, password)

            if status == "OK":
                drafts_folder = IMAPMailService.detect_drafts_folder(conn)
            else:
                drafts_folder = "Drafts"
        except Exception:
            drafts_folder = "Drafts"
        finally:
            if conn:
                try:
                    conn.logout()
                except Exception:
                    pass

        try:
            messages = IMAPMailService.list_mails(email, password, folder=drafts_folder, page=page, page_size=page_size, user=user)
        except Exception as e:
            return JsonResponse({"error": "imap_error", "message": str(e)}, status=500)

        results = [_mail_to_dict_from_msg(msg) for msg in messages]
        return JsonResponse({"results": results})


@method_decorator(csrf_exempt, name="dispatch")
class JunkMailView(View):
    """
    GET /api/v1/mail/junk
    获取垃圾邮件列表。
    自动探测 Junk/Spam 文件夹的真实名称，兼容各种邮件服务商。
    """

    def get(self, request):
        user, email, password, session = get_auth_user_session(request)
        if not email:
            return JsonResponse({"error": "unauthorized"}, status=401)

        page = int(request.GET.get("page", 1))
        page_size = int(request.GET.get("page_size", 20))

        conn = None
        try:
            cfg = get_mail_config(email)
            if cfg.imap_use_ssl:
                conn = imaplib.IMAP4_SSL(cfg.imap_host, cfg.imap_port)
            else:
                conn = imaplib.IMAP4(cfg.imap_host, cfg.imap_port)
            status, _ = conn.login(email, password)

            if status == "OK":
                junk_folder = IMAPMailService.detect_junk_folder(conn)
            else:
                junk_folder = "Junk"
        except Exception:
            junk_folder = "Junk"
        finally:
            if conn:
                try:
                    conn.logout()
                except Exception:
                    pass

        try:
            messages = IMAPMailService.list_mails(email, password, folder=junk_folder, page=page, page_size=page_size, user=user)
        except Exception as e:
            return JsonResponse({"error": "imap_error", "message": str(e)}, status=500)

        results = [_mail_to_dict_from_msg(msg) for msg in messages]
        return JsonResponse({"results": results})


@method_decorator(csrf_exempt, name="dispatch")
class SendMailView(View):
    """
    POST /api/v1/mail/send
    通过 SMTP 发送真实邮件，发送后立即写入本地 Sent 记录。
    """

    def post(self, request):
        user, email, password, session = get_auth_user_session(request)
        if not email:
            return JsonResponse({"error": "unauthorized"}, status=401)

        try:
            data = json.loads(request.body)
        except json.JSONDecodeError:
            return JsonResponse({"error": "invalid_json"}, status=400)

        to = data.get("to", "").strip()
        subject = data.get("subject", "").strip()
        body = data.get("body", "").strip()

        if not to or not subject or not body:
            return JsonResponse(
                {"error": "missing_fields", "message": "to, subject and body are required"},
                status=400,
            )

        try:
            message_id = SMTPMailService.send_email(
                from_email=email,
                password=password,
                to_emails=[to],
                subject=subject,
                body=body,
            )

            # 发送成功后立即写入本地 Sent 文件夹数据库记录
            try:
                account = UserMailAccount.objects.filter(email=email).first()
                if account:
                    sent_folder = _detect_sent_folder(email, password)

                    SyncedMail.objects.create(
                        user_account=account,
                        imap_uid=message_id,
                        folder=sent_folder,
                        subject=subject,
                        sender=email,
                        recipients=to,
                        date=timezone.now(),
                        message_id=message_id,
                        body_preview=body[:200].replace("\n", " ").replace("\r", " "),
                        body_html=body,
                        body_text=body,
                        is_read=True,
                    )
                    logger.info("Sent mail saved to local DB for %s: %s", email, subject)
            except Exception as save_e:
                logger.warning("Failed to save sent mail to local DB: %s", str(save_e))

            return JsonResponse({
                "message": "mail sent",
                "message_id": message_id,
                "to": to,
                "subject": subject,
            })
        except Exception as e:
            return JsonResponse({"error": "smtp_error", "message": str(e)}, status=500)


@method_decorator(csrf_exempt, name="dispatch")
class SyncMailView(View):
    """
    POST /api/v1/mail/sync
    执行邮件同步（手动/定时刷新时调用）。
    """

    def post(self, request):
        user, email, password, session = get_auth_user_session(request)
        if not email:
            return JsonResponse({"error": "unauthorized"}, status=401)

        try:
            account = UserMailAccount.objects.filter(email=email).first()
            full = not account or not account.is_first_synced
            synced_count = IMAPMailService.sync_all(email, password, user=user, full=full)
            return JsonResponse({
                "sync_type": "full" if full else "incremental",
                "synced_count": synced_count,
                "message": "Sync completed successfully.",
            })
        except Exception as e:
            return JsonResponse({"error": "sync_error", "message": str(e)}, status=500)
