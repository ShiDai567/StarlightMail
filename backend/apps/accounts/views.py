"""
认证相关视图

登录时通过 IMAP 验证邮箱密码，成功后返回 access_token。
后续邮件操作通过 Bearer Token 认证，从 token 中解析邮箱和密码。
"""

import json
import hashlib
import logging
import datetime
from django.http import JsonResponse
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator

from apps.mail_service.services import IMAPConnectionPool, get_mail_config

logger = logging.getLogger(__name__)

# 内存中的 token 存储: token -> {email, password, expires}
# 生产环境应使用 Redis / 数据库
MAIL_SESSIONS = {}


def make_session_token() -> str:
    return hashlib.sha256(str(datetime.datetime.utcnow().timestamp()).encode()).hexdigest()


@method_decorator(csrf_exempt, name="dispatch")
class LoginView(View):
    """
    用户登录端点。
    POST /api/v1/auth/login
    Body: { "email": "user@example.com", "password": "xxx" }

    通过 IMAP 服务器验证邮箱密码，成功后返回 access_token。
    """

    def post(self, request):
        try:
            data = json.loads(request.body)
        except json.JSONDecodeError:
            return JsonResponse({"error": "invalid_json"}, status=400)

        email = data.get("email", "").strip()
        password = data.get("password", "")

        if not email or not password:
            return JsonResponse({
                "error": "missing_fields",
                "message": "email and password are required",
            }, status=400)

        if "@" not in email:
            return JsonResponse({
                "error": "invalid_email",
                "message": "email must include domain (e.g. user@example.com)",
            }, status=400)

        # 通过 IMAP 验证邮箱密码
        try:
            conn = IMAPConnectionPool.get_connection(email, password)
            # 验证成功后关闭连接（不保留登录态，每次操作重新连接）
            conn.logout()
            IMAPConnectionPool.close_connection(email)
        except Exception as e:
            return JsonResponse({
                "error": "authentication_failed",
                "message": str(e),
            }, status=401)

        # 首次登录：触发全量同步
        from apps.mail_service.services import IMAPMailService
        try:
            IMAPMailService.full_sync(email, password)
        except Exception as sync_e:
            logger.warning("Initial full sync failed for %s: %s", email, str(sync_e))

        # 生成 session token
        token = make_session_token()
        MAIL_SESSIONS[token] = {
            "email": email,
            "password": password,
            # 注意：密码仅用于 IMAP/SMTP 实时操作，生产环境建议使用 OAuth2 IMAP 或应用密码
            "expires": datetime.datetime.utcnow() + datetime.timedelta(hours=24),
        }

        return JsonResponse({
            "access_token": token,
            "token_type": "Bearer",
            "expires_in": 86400,
            "email": email,
        })
