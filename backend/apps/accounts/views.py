"""
认证相关视图

登录时通过 IMAP 验证邮箱密码，成功后创建 User + UserSession。
后续邮件操作通过 Bearer Token 认证，从 UserSession 中解析用户信息。
"""

import json
import logging
import datetime
from django.http import JsonResponse
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator
from django.utils import timezone
from django.contrib.auth.hashers import make_password

from apps.accounts.models import User, UserSession
from apps.mail.services import IMAPConnectionPool

logger = logging.getLogger(__name__)


def _encrypt_password(password: str) -> str:
    """简单加密邮箱密码（生产环境应使用 AES 等对称加密）"""
    import hashlib, base64
    return base64.b64encode(password.encode()).decode()


def _decrypt_password(encrypted: str) -> str:
    """解密邮箱密码"""
    import base64
    return base64.b64decode(encrypted.encode()).decode()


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
            conn.logout()
            IMAPConnectionPool.close_connection(email)
        except Exception as e:
            return JsonResponse({
                "error": "authentication_failed",
                "message": str(e),
            }, status=401)

        # 创建或获取系统用户
        username = email.split("@")[0]
        user, created = User.objects.get_or_create(
            email=email,
            defaults={
                "username": username,
                "display_name": username,
                "password": make_password(None),  # 无本地密码，IMAP 验证
            },
        )

        # 创建登录会话（持久化到数据库）
        encrypted_pwd = _encrypt_password(password)
        session = UserSession.objects.create(
            user=user,
            email=email,
            password_encrypted=encrypted_pwd,
            expires_at=timezone.now() + datetime.timedelta(hours=24),
        )

        # 首次登录：触发全量同步（INBOX + Sent）
        from apps.mail.services import IMAPMailService
        try:
            IMAPMailService.sync_all(email, password, user=user, full=True)
        except Exception as sync_e:
            logger.warning("Initial full sync failed for %s: %s", email, str(sync_e))

        return JsonResponse({
            "access_token": str(session.id),
            "token_type": "Bearer",
            "expires_in": 86400,
            "email": email,
        })
