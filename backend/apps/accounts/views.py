"""
账号相关 HTTP 视图

端点：
  POST /api/v1/auth/login            登录（首次/常规）
  POST /api/v1/auth/activate         设置 webmail 密码（pending → active）
  POST /api/v1/auth/logout           登出
  GET  /api/v1/auth/me               当前会话信息
"""

from __future__ import annotations

import json
import logging

from django.http import JsonResponse
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator

from apps.accounts.services import (
    AccountDisabled,
    AuthError,
    InvalidActivationToken,
    InvalidCredentials,
    WeakPassword,
    activate_user,
    login_with_imap_credentials,
    logout_session,
    resolve_bearer_token,
)

logger = logging.getLogger(__name__)


def _err(code: str, message: str, status: int) -> JsonResponse:
    return JsonResponse({"error": code, "message": message}, status=status)


def _session_payload(token: str, expires_in: int) -> dict:
    return {
        "access_token": token,
        "token_type": "Bearer",
        "expires_in": expires_in,
    }


# ---------------------------------------------------------------------------
# POST /api/v1/auth/login
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class LoginView(View):
    """
    登录入口。

    Body: { "email": "...", "password": "..." }

    200 OK · active
        {
          "status": "active",
          "email": "...",
          "access_token": "uuid",
          "token_type": "Bearer",
          "expires_in": 86400
        }

    200 OK · pending（需要引导设置 webmail 密码）
        {
          "status": "pending",
          "email": "...",
          "activation_token": "raw-token",
          "next": "set_password",
          "expires_in": 600
        }

    401：账号或授权码错误
    403：账号已禁用
    """

    def post(self, request):
        try:
            data = json.loads(request.body or b"{}")
        except json.JSONDecodeError:
            return _err("invalid_json", "请求体不是合法 JSON", 400)

        email = (data.get("email") or "").strip()
        password = data.get("password") or ""
        if not email or not password:
            return _err("missing_fields", "email and password are required", 400)
        if "@" not in email:
            return _err("invalid_email", "邮箱格式不合法", 400)

        try:
            outcome = login_with_imap_credentials(email, password)
        except InvalidCredentials as e:
            return _err(e.code, e.message, 401)
        except AccountDisabled as e:
            return _err(e.code, e.message, 403)
        except Exception as e:
            logger.exception("login failed: %s", e)
            return _err("server_error", "服务器内部错误", 500)

        if outcome.status == "pending":
            return JsonResponse({
                "status": "pending",
                "email": outcome.user.email_address,
                "activation_token": outcome.activation_token,
                "next": "set_password",
                "expires_in": 600,
            }, status=200)

        from django.conf import settings
        return JsonResponse({
            "status": "active",
            "email": outcome.user.email_address,
            **_session_payload(
                str(outcome.session.id),
                settings.SESSION_DEFAULT_TTL_SECONDS,
            ),
        })


# ---------------------------------------------------------------------------
# POST /api/v1/auth/activate
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class ActivateView(View):
    """
    Body: { "activation_token": "...", "new_password": "..." }

    200 → 颁发真正的 access_token，前端用其跳转到 /mail
    400 → 密码强度不足
    401 → 激活令牌无效/过期
    """

    def post(self, request):
        try:
            data = json.loads(request.body or b"{}")
        except json.JSONDecodeError:
            return _err("invalid_json", "请求体不是合法 JSON", 400)

        token = (data.get("activation_token") or "").strip()
        new_pwd = data.get("new_password") or ""
        if not token or not new_pwd:
            return _err("missing_fields", "activation_token and new_password are required", 400)

        try:
            user, session = activate_user(token, new_pwd)
        except WeakPassword as e:
            return _err(e.code, e.message, 400)
        except InvalidActivationToken as e:
            return _err(e.code, e.message, 401)
        except Exception as e:
            logger.exception("activate failed: %s", e)
            return _err("server_error", "服务器内部错误", 500)

        from django.conf import settings
        return JsonResponse({
            "status": "active",
            "email": user.email_address,
            **_session_payload(
                str(session.id),
                settings.SESSION_DEFAULT_TTL_SECONDS,
            ),
        })


# ---------------------------------------------------------------------------
# POST /api/v1/auth/logout
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class LogoutView(View):
    def post(self, request):
        auth = request.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return _err("unauthorized", "缺少 Bearer Token", 401)
        token = auth.split(" ", 1)[1].strip()
        logout_session(token)
        return JsonResponse({"ok": True})


# ---------------------------------------------------------------------------
# GET /api/v1/auth/me
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class MeView(View):
    def get(self, request):
        resolved = resolve_bearer_token(request.headers.get("Authorization", ""))
        if resolved is None:
            return _err("unauthorized", "登录已过期", 401)
        return JsonResponse({
            "email": resolved.user.email_address,
            "status": resolved.user.status,
            "is_activated": resolved.user.is_activated,
        })
