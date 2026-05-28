"""
OAuth2 Provider 核心视图

实现标准 OAuth2 授权码模式 (Authorization Code Flow) 的
Authorize / Token / UserInfo 等关键端点。
"""

import json
import uuid
import hashlib
import datetime
from typing import Optional, Dict, List
from django.http import JsonResponse, HttpResponse, HttpResponseRedirect
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator
from django.contrib.auth import authenticate
from django.core.cache import cache
from django.conf import settings

from core.config_loader import config

# ---------------------------------------------------------------------------
# 配置加载：从 YAML 读取 OAuth2 客户端配置
# ---------------------------------------------------------------------------

_REGISTERED_CLIENTS: Dict[str, dict] = {}


def _load_oauth_clients() -> Dict[str, dict]:
    """从 YAML 配置加载已注册的 OAuth2 客户端。"""
    raw = getattr(config, "oauth2_clients", None)
    if not raw:
        # 若 YAML 未配置，使用默认演示客户端
        return {
            "starlight_client": {
                "client_id": "starlight_client",
                "client_secret": "super_secret_hash",
                "redirect_uris": ["http://localhost:3000/auth/callback"],
                "name": "StarlightMail Demo App",
                "scopes": ["profile", "email", "read:mail"],
            }
        }
    clients = {}
    for client_id, cfg in raw.to_dict().items():
        clients[client_id] = {
            "client_id": client_id,
            "client_secret": cfg.get("client_secret", ""),
            "redirect_uris": cfg.get("redirect_uris", []),
            "name": cfg.get("name", client_id),
            "scopes": cfg.get("scopes", ["profile"]),
        }
    return clients


REGISTERED_CLIENTS: Dict[str, dict] = _load_oauth_clients()

# key: authorization_code, value: {client_id, user_id, redirect_uri, scope, expires}
AUTHORIZATION_CODES: Dict[str, dict] = {}

# key: access_token, value: {client_id, user_id, scope, expires}
ACCESS_TOKENS: Dict[str, dict] = {}

# key: refresh_token, value: {client_id, user_id, scope, expires}
REFRESH_TOKENS: Dict[str, dict] = {}


# ---------------------------------------------------------------------------
# Token 过期时间 (来自 YAML)
# ---------------------------------------------------------------------------

_ACCESS_TOKEN_EXPIRE_SECONDS = getattr(
    settings, "OAUTH2_ACCESS_TOKEN_EXPIRE_SECONDS", 3600
)
_REFRESH_TOKEN_EXPIRE_SECONDS = getattr(
    settings, "OAUTH2_REFRESH_TOKEN_EXPIRE_SECONDS", 604800
)


# ---------------------------------------------------------------------------
# 辅助函数
# ---------------------------------------------------------------------------

def make_token() -> str:
    return hashlib.sha256(uuid.uuid4().bytes).hexdigest()


def make_authorization_code() -> str:
    return hashlib.sha256(uuid.uuid4().bytes).hexdigest()[:32]


def verify_client(client_id: str, client_secret: Optional[str] = None) -> dict:
    client = REGISTERED_CLIENTS.get(client_id)
    if not client:
        raise ValueError("Invalid client_id")
    if client_secret and client["client_secret"] != client_secret:
        raise ValueError("Invalid client_secret")
    return client


# ---------------------------------------------------------------------------
# /oauth/authorize - 授权端点
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class AuthorizeView(View):
    """
    处理 OAuth2 授权请求。
    GET:  渲染授权确认页面 (或返回 JSON 描述)
    POST: 用户确认 / 拒绝授权后，重定向回客户端
    """

    def get(self, request):
        client_id = request.GET.get("client_id")
        redirect_uri = request.GET.get("redirect_uri")
        scope = request.GET.get("scope", "profile")
        state = request.GET.get("state")

        try:
            client = verify_client(client_id)
        except ValueError as e:
            return JsonResponse({"error": "invalid_client", "error_description": str(e)}, status=400)

        # 实际生产中这里应该渲染 HTML 页面让终端用户确认
        return JsonResponse({
            "client_name": client["name"],
            "scopes": scope.split(" "),
            "redirect_uri": redirect_uri,
            "state": state,
        })

    def post(self, request):
        """
        用户点击 "同意" 或 "拒绝" 后，服务端生成 authorization_code 并重定向。
        """
        try:
            data = json.loads(request.body)
        except json.JSONDecodeError:
            return JsonResponse({"error": "invalid_request"}, status=400)

        client_id = data.get("client_id")
        redirect_uri = data.get("redirect_uri")
        scope = data.get("scope", "profile")
        state = data.get("state")
        approved = data.get("approved", False)

        try:
            verify_client(client_id)
        except ValueError:
            return JsonResponse({"error": "invalid_client"}, status=400)

        if not approved:
            error_redirect = f"{redirect_uri}?error=access_denied"
            if state:
                error_redirect += f"&state={state}"
            return JsonResponse({"redirect_url": error_redirect})

        # 生成授权码
        code = make_authorization_code()
        AUTHORIZATION_CODES[code] = {
            "client_id": client_id,
            "user_id": request.user.id if request.user.is_authenticated else "anonymous",  # 简化示例
            "redirect_uri": redirect_uri,
            "scope": scope,
            "expires": datetime.datetime.utcnow() + datetime.timedelta(minutes=10),
        }

        redirect_url = f"{redirect_uri}?code={code}"
        if state:
            redirect_url += f"&state={state}"

        return JsonResponse({"redirect_url": redirect_url})


# ---------------------------------------------------------------------------
# /oauth/token - Token 端点
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class TokenView(View):
    """
    交换 authorization_code 获取 access_token 和 refresh_token。
    同时支持 refresh_token 刷新。
    """

    def post(self, request):
        try:
            data = json.loads(request.body)
        except json.JSONDecodeError:
            data = request.POST

        grant_type = data.get("grant_type")
        client_id = data.get("client_id")
        client_secret = data.get("client_secret")

        try:
            verify_client(client_id, client_secret)
        except ValueError:
            return JsonResponse({"error": "invalid_client"}, status=401)

        # Authorization Code 模式
        if grant_type == "authorization_code":
            code = data.get("code")
            redirect_uri = data.get("redirect_uri")

            auth = AUTHORIZATION_CODES.pop(code, None)
            if not auth:
                return JsonResponse({"error": "invalid_grant"}, status=400)

            if auth["redirect_uri"] != redirect_uri:
                return JsonResponse({"error": "invalid_grant"}, status=400)

            if datetime.datetime.utcnow() > auth["expires"]:
                return JsonResponse({"error": "invalid_grant", "error_description": "Code expired"}, status=400)

            access_token = make_token()
            refresh_token = make_token()

            ACCESS_TOKENS[access_token] = {
                "client_id": client_id,
                "user_id": auth["user_id"],
                "scope": auth["scope"],
                "expires": datetime.datetime.utcnow() + datetime.timedelta(seconds=_ACCESS_TOKEN_EXPIRE_SECONDS),
            }

            REFRESH_TOKENS[refresh_token] = {
                "client_id": client_id,
                "user_id": auth["user_id"],
                "scope": auth["scope"],
                "expires": datetime.datetime.utcnow() + datetime.timedelta(seconds=_REFRESH_TOKEN_EXPIRE_SECONDS),
            }

            return JsonResponse({
                "access_token": access_token,
                "token_type": "Bearer",
                "expires_in": _ACCESS_TOKEN_EXPIRE_SECONDS,
                "refresh_token": refresh_token,
                "scope": auth["scope"],
            })

        # Refresh Token 模式
        elif grant_type == "refresh_token":
            old_refresh = data.get("refresh_token")
            token_data = REFRESH_TOKENS.get(old_refresh)

            if not token_data:
                return JsonResponse({"error": "invalid_grant"}, status=400)

            if datetime.datetime.utcnow() > token_data["expires"]:
                return JsonResponse({"error": "invalid_grant", "error_description": "Refresh token expired"}, status=400)

            new_access = make_token()
            new_refresh = make_token()

            ACCESS_TOKENS[new_access] = {
                "client_id": client_id,
                "user_id": token_data["user_id"],
                "scope": token_data["scope"],
                "expires": datetime.datetime.utcnow() + datetime.timedelta(seconds=_ACCESS_TOKEN_EXPIRE_SECONDS),
            }

            REFRESH_TOKENS[new_refresh] = {
                "client_id": client_id,
                "user_id": token_data["user_id"],
                "scope": token_data["scope"],
                "expires": datetime.datetime.utcnow() + datetime.timedelta(seconds=_REFRESH_TOKEN_EXPIRE_SECONDS),
            }

            # 可选: 使旧 refresh_token 失效 (单点刷新策略)
            # del REFRESH_TOKENS[old_refresh]

            return JsonResponse({
                "access_token": new_access,
                "token_type": "Bearer",
                "expires_in": _ACCESS_TOKEN_EXPIRE_SECONDS,
                "refresh_token": new_refresh,
            })

        return JsonResponse({"error": "unsupported_grant_type"}, status=400)


# ---------------------------------------------------------------------------
# /oauth/userinfo - 用户信息端点
# ---------------------------------------------------------------------------

class UserInfoView(View):
    """
    返回当前授权用户的基本信息。
    需要在请求头中携带 Bearer Token。
    """

    def get(self, request):
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            return JsonResponse({"error": "invalid_token"}, status=401)

        token = auth_header.split(" ")[1]
        token_data = ACCESS_TOKENS.get(token)

        if not token_data:
            return JsonResponse({"error": "invalid_token"}, status=401)

        if datetime.datetime.utcnow() > token_data["expires"]:
            return JsonResponse({"error": "token_expired"}, status=401)

        # 简化示例: 生产中应从数据库查询用户
        return JsonResponse({
            "sub": token_data["user_id"],
            "name": "示例用户",
            "email": "user@example.com",
            "scope": token_data["scope"],
        })
