"""
邮件服务核心视图

提供收件箱列表、邮件详情、发送邮件、域名列表、邮件同步等 API 端点。
同步策略：
  1. 首次登录：全量拉取 IMAP → 存入数据库 (SyncedMail)
  2. 后续访问：优先从数据库读取，增量同步新邮件
  3. 手动/定时刷新：执行增量同步
"""

import json
import datetime
from django.http import JsonResponse
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator
from django.conf import settings

from apps.accounts.views import MAIL_SESSIONS
from apps.mail_service.services import IMAPMailService, SMTPMailService
from apps.mail_service.models import UserMailAccount, SyncedMail


def get_auth_email_password(request):
    """从请求头中提取 Bearer Token，返回 (email, password)。"""
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return None, None

    token = auth_header.split(" ", 1)[1]
    session = MAIL_SESSIONS.get(token)

    if not session:
        return None, None

    if datetime.datetime.utcnow() > session["expires"]:
        MAIL_SESSIONS.pop(token, None)
        return None, None

    return session["email"], session["password"]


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
    从本地数据库获取收件箱邮件列表（首次登录时会自动全量同步）。
    支持 page / page_size 分页参数。
    """

    def get(self, request):
        email, password = get_auth_email_password(request)
        if not email:
            return JsonResponse({"error": "unauthorized"}, status=401)

        page = int(request.GET.get("page", 1))
        page_size = int(request.GET.get("page_size", 20))

        try:
            messages = IMAPMailService.list_inbox(email, password, page=page, page_size=page_size)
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
        email, password = get_auth_email_password(request)
        if not email:
            return JsonResponse({"error": "unauthorized"}, status=401)

        try:
            account = UserMailAccount.objects.filter(email=email).first()
            if not account:
                return JsonResponse({"error": "account_not_found"}, status=404)

            # 从本地数据库读取
            mail = SyncedMail.objects.filter(user_account=account, id=msg_id).first()
            if not mail:
                return JsonResponse({"error": "message_not_found"}, status=404)

            return JsonResponse({
                "id": str(mail.id),
                "subject": mail.subject or "(无主题)",
                "from": mail.sender,
                "to": mail.recipients,
                "date": mail.date.isoformat() if mail.date else "",
                "body": mail.body_html or mail.body_text or "",
                "is_read": mail.is_read,
            })

        except Exception as e:
            return JsonResponse({"error": "server_error", "message": str(e)}, status=500)


@method_decorator(csrf_exempt, name="dispatch")
class SentMailView(View):
    """
    GET /api/v1/mail/sent
    从本地数据库获取已发送邮件列表。
    """

    def get(self, request):
        email, password = get_auth_email_password(request)
        if not email:
            return JsonResponse({"error": "unauthorized"}, status=401)

        page = int(request.GET.get("page", 1))
        page_size = int(request.GET.get("page_size", 20))

        account = UserMailAccount.objects.filter(email=email).first()
        if not account:
            return JsonResponse({"results": []})

        start = (page - 1) * page_size
        end = start + page_size

        mails = (
            SyncedMail.objects.filter(user_account=account, folder="Sent", is_deleted=False)
            .order_by("-date")
            [start:end]
        )

        results = [
            {
                "id": str(mail.id),
                "subject": mail.subject,
                "from": mail.sender,
                "date": mail.date.isoformat() if mail.date else "",
                "preview": mail.body_preview,
                "is_read": mail.is_read,
            }
            for mail in mails
        ]

        return JsonResponse({"results": results})


@method_decorator(csrf_exempt, name="dispatch")
class SendMailView(View):
    """
    POST /api/v1/mail/send
    通过 SMTP 发送真实邮件。
    """

    def post(self, request):
        email, password = get_auth_email_password(request)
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
    执行邮件增量同步（手动/定时刷新时调用）。
    如果本地没有该邮箱账号记录，则触发首次全量同步。
    """

    def post(self, request):
        email, password = get_auth_email_password(request)
        if not email:
            return JsonResponse({"error": "unauthorized"}, status=401)

        try:
            account = UserMailAccount.objects.filter(email=email).first()
            if not account or not account.is_first_synced:
                synced_count = IMAPMailService.full_sync(email, password)
                return JsonResponse({
                    "sync_type": "full",
                    "synced_count": synced_count,
                    "message": "Full sync completed successfully.",
                })
            else:
                synced_count = IMAPMailService.incremental_sync(email, password)
                return JsonResponse({
                    "sync_type": "incremental",
                    "synced_count": synced_count,
                    "message": "Incremental sync completed successfully.",
                })
        except Exception as e:
            return JsonResponse({"error": "sync_error", "message": str(e)}, status=500)
