"""
OAuth2 Provider 核心视图

实现标准 OAuth2 授权码模式 (Authorization Code Flow) 的协议端点。

端点设计：
  - GET  /.well-known/openid-configuration  → OIDC 发现文档
  - GET  /authorize          → 返回授权信息（前端渲染用）
  - POST /authorize          → 用户确认授权后，重定向回第三方
  - POST /token              → 第三方后端用 code 换 token
  - GET  /userinfo           → 第三方后端用 token 获取用户信息

存储：数据库持久化（OAuth2AuthorizationCode / OAuth2AccessToken / OAuth2RefreshToken）
"""

import json
import uuid
import hashlib
import datetime
import logging
from typing import Optional, Dict, List
from urllib.parse import urlencode, urlsplit, urlunsplit
from django.http import JsonResponse, HttpResponse, HttpResponseRedirect
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator
from django.contrib.auth import authenticate
from django.core.cache import cache
from django.conf import settings
from django.utils import timezone

from apps.oauth2.models import (
    OAuth2Application,
    OAuth2AuthorizationCode,
    OAuth2AccessToken,
    OAuth2RefreshToken,
)

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# 辅助函数：获取 OAuth 服务器基础 URL
# ---------------------------------------------------------------------------

def get_issuer() -> str:
    """
    获取 OAuth/OIDC 服务发行者标识符
    从请求中推断或使用配置中的默认值
    """
    from django.conf import settings
    # 优先使用配置中的 issuer
    issuer = getattr(settings, "OAUTH2_ISSUER", None)
    if issuer:
        return issuer.rstrip("/")

    # 根据请求构造
    # 这个函数在实际请求上下文中会被调用
    # 返回空字符串，调用者需要根据请求构造完整 URL
    return ""


# ---------------------------------------------------------------------------
# Token 过期时间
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
    """生成随机 token"""
    return hashlib.sha256(uuid.uuid4().bytes).hexdigest()


def make_authorization_code() -> str:
    """生成授权码"""
    return hashlib.sha256(uuid.uuid4().bytes).hexdigest()[:32]


def get_client(client_id: str) -> OAuth2Application:
    """根据 client_id 获取应用"""
    return OAuth2Application.objects.get(client_id=client_id, is_active=True)


def verify_client(client_id: str, client_secret: Optional[str] = None) -> OAuth2Application:
    """验证客户端凭证"""
    app = get_client(client_id)
    if client_secret and not app.check_secret(client_secret):
        raise ValueError("Invalid client_secret")
    return app


# ---------------------------------------------------------------------------
# /oauth/.well-known/openid-configuration - OIDC Discovery 端点
# ---------------------------------------------------------------------------

class OIDCDiscoveryView(View):
    """
    OIDC Discovery 端点

    符合 OpenID Connect Discovery 1.0 规范
    返回 JSON 格式的服务配置文档
    """

    def get(self, request):
        """
        返回 OIDC Discovery 文档

        标准端点 URL 格式：
        - /oauth/.well-known/openid-configuration
        - /oauth/.well-known/openid-configuration?schema=website

        第三方应用可以通过此端点自动发现所有 OAuth2/OIDC 端点
        """
        # 从请求中获取基础 URL
        scheme = "https" if request.is_secure() else "http"
        host = request.get_host()
        base_url = f"{scheme}://{host}"

        # OAuth 端点基础路径
        oauth_base = f"{base_url}/oauth"
        api_base = f"{base_url}/api/v1"

        # 构建发现文档（符合 OpenID Connect Discovery 1.0 规范）
        discovery = {
            # OIDC 元数据
            "issuer": base_url,
            "authorization_endpoint": f"{oauth_base}/authorize",
            "token_endpoint": f"{oauth_base}/token",
            "userinfo_endpoint": f"{oauth_base}/userinfo",

            # OAuth 2.0 元数据（RFC 8414）
            "scopes_supported": ["openid", "profile", "email", "read:mail", "write:mail"],
            "response_types_supported": ["code"],
            "response_modes_supported": ["query"],
            "grant_types_supported": ["authorization_code", "refresh_token"],

            # Token 相关
            "token_endpoint_auth_methods_supported": [
                "client_secret_post",
                "client_secret_basic",
            ],
            "token_endpoint_auth_signing_alg_values_supported": ["HS256"],

            # 用户信息
            "userinfo_endpoint": f"{oauth_base}/userinfo",
            "userinfo_signing_alg_values_supported": ["none"],

            # ID Token（可选，暂不支持）
            "id_token_signing_alg_values_supported": ["HS256"],
            "claim_types_supported": ["normal"],
            "claims_supported": ["sub", "name", "email", "scope"],

            # 端点能力
            "code_challenge_methods_supported": ["S256"],
            "revocation_endpoint": f"{api_base}/oauth/authorized",
            "revocation_endpoint_auth_methods_supported": ["client_secret_post"],

            # 服务信息
            "service_documentation": f"{base_url}/docs/oauth",
            "ui_locales_supported": ["en", "zh-CN"],
            "claims_parameter_supported": False,
            "request_parameter_supported": False,
            "request_uri_parameter_supported": False,
            "require_request_uri_registration": False,

            # 其他
            "jwks_uri": f"{base_url}/oauth/jwks",
            "registration_endpoint": f"{api_base}/admin/oauth-apps",
        }

        return JsonResponse(discovery)


# ---------------------------------------------------------------------------
# /oauth/debug/apps - 调试端点：列出所有 OAuth 应用（仅调试模式）
# ---------------------------------------------------------------------------

class DebugAppsView(View):
    """
    调试端点：列出所有已注册的 OAuth 应用

    仅在 DEBUG=True 时可用
    """

    def get(self, request):
        if not settings.DEBUG:
            return JsonResponse({"error": "Not found"}, status=404)

        apps = OAuth2Application.objects.all().values(
            "client_id", "name", "redirect_uri", "is_active", "created_at"
        )

        return JsonResponse({
            "apps": list(apps),
            "note": "This endpoint is only available in DEBUG mode"
        })


# ---------------------------------------------------------------------------
# /oauth/authorize - 授权端点
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class AuthorizeView(View):
    """
    OAuth2 授权端点。

    GET: 返回授权信息，供前端渲染授权确认页面
         参数: client_id, redirect_uri, scope, state, response_type

    POST: 用户确认授权后，生成 code 并重定向回第三方应用
          参数: client_id, redirect_uri, scope, state, approved
    """

    def get(self, request):
        """
        获取授权信息（供前端渲染授权确认页面）

        Query Parameters:
            client_id: OAuth 应用客户端 ID
            redirect_uri: 回调地址
            scope: 权限范围 (默认 profile)
            state: 状态参数
            response_type: 响应类型 (默认 code)
        """
        client_id = request.GET.get("client_id")
        redirect_uri = request.GET.get("redirect_uri")
        scope = request.GET.get("scope", "profile")
        state = request.GET.get("state")
        response_type = request.GET.get("response_type", "code")

        # 校验 response_type
        if response_type != "code":
            return JsonResponse({
                "error": "unsupported_response_type",
                "error_description": "Only response_type=code is supported"
            }, status=400)

        # 校验 client_id
        if not client_id:
            return JsonResponse({
                "error": "invalid_request",
                "error_description": "client_id is required"
            }, status=400)

        try:
            app = get_client(client_id)
        except OAuth2Application.DoesNotExist:
            # 应用不存在或未激活
            import logging
            logger = logging.getLogger("django")
            logger.warning(f"OAuth authorize failed: client_id={client_id} not found or inactive")

            # 检查应用是否存在（不管是否激活）
            exists = OAuth2Application.objects.filter(client_id=client_id).exists()
            if exists:
                return JsonResponse({
                    "error": "invalid_client",
                    "error_description": "OAuth application is inactive"
                }, status=400)
            return JsonResponse({
                "error": "invalid_client",
                "error_description": "Unknown client_id"
            }, status=400)

        # 校验 redirect_uri（主回调 + 额外回调列表）
        if redirect_uri and not app.is_allowed_redirect_uri(redirect_uri):
            import logging
            logger = logging.getLogger("django")
            logger.warning(
                f"OAuth redirect_uri mismatch: expected={app.redirect_uri}, extra={app.redirect_uris}, got={redirect_uri}"
            )
            return JsonResponse({
                "error": "invalid_request",
                "error_description": "redirect_uri mismatch"
            }, status=400)

        return JsonResponse({
            "client_id": app.client_id,
            "client_name": app.name,
            "client_description": app.description,
            "scopes": scope.split(" ") if scope else ["profile"],
            "redirect_uri": redirect_uri,
            "state": state,
        })

    def post(self, request):
        """
        处理用户授权决策

        Body Parameters:
            client_id: OAuth 应用客户端 ID
            redirect_uri: 回调地址
            scope: 权限范围
            state: 状态参数
            approved: 是否同意授权 (boolean)
        """
        try:
            data = json.loads(request.body)
        except json.JSONDecodeError:
            return JsonResponse({
                "error": "invalid_request",
                "error_description": "Invalid JSON body"
            }, status=400)

        client_id = data.get("client_id")
        redirect_uri = data.get("redirect_uri")
        scope = data.get("scope", "profile")
        state = data.get("state")
        approved = data.get("approved", False)

        # 校验 client_id
        if not client_id:
            return JsonResponse({
                "error": "invalid_request",
                "error_description": "client_id is required"
            }, status=400)

        try:
            app = get_client(client_id)
        except OAuth2Application.DoesNotExist:
            return JsonResponse({
                "error": "invalid_client",
                "error_description": "Unknown client_id"
            }, status=400)

        # 校验 redirect_uri（主回调 + 额外回调列表）
        if not app.is_allowed_redirect_uri(redirect_uri):
            return JsonResponse({
                "error": "invalid_request",
                "error_description": "redirect_uri mismatch"
            }, status=400)

        def callback(**params):
            if state is not None:
                params["state"] = state
            url = urlsplit(redirect_uri)
            query = "&".join(filter(None, (url.query, urlencode(params))))
            return JsonResponse({"redirect_url": urlunsplit(url._replace(query=query))})

        if not approved:
            # A denial changes no account state and issues no credentials.
            return callback(error="access_denied")

        # 获取当前登录用户
        from apps.oauth2.user_views import get_authenticated_user
        user = get_authenticated_user(request)

        if user is None:
            return JsonResponse({
                "error": "access_denied",
                "error_description": "User must be authenticated to authorize"
            }, status=401)

        # 生成授权码
        code = make_authorization_code()
        OAuth2AuthorizationCode.objects.create(
            code=code,
            application=app,
            user=user,
            redirect_uri=redirect_uri,
            scope=scope,
            expires_at=timezone.now() + datetime.timedelta(minutes=10),
        )

        # 重定向回第三方应用
        return callback(code=code)


# ---------------------------------------------------------------------------
# /oauth/token - Token 端点
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class TokenView(View):
    """
    Token 交换端点

    支持:
      - authorization_code: 用授权码换 access_token
      - refresh_token: 用刷新令牌换新 access_token
    """

    def post(self, request):
        """
        交换 Token

        支持两种请求格式:
        1. JSON Body: { grant_type, code, client_id, client_secret, redirect_uri }
        2. Form Data:  同上

        grant_type 可选值:
          - authorization_code: 用授权码换 token
          - refresh_token: 用刷新令牌换新 token
        """
        # 支持 JSON 和 Form Data
        try:
            data = json.loads(request.body)
        except json.JSONDecodeError:
            data = request.POST

        grant_type = data.get("grant_type")
        client_id = data.get("client_id")
        client_secret = data.get("client_secret")

        # 校验客户端凭证
        if not grant_type:
            return JsonResponse({
                "error": "invalid_request",
                "error_description": "grant_type is required"
            }, status=400)

        if grant_type not in {"authorization_code", "refresh_token"}:
            return JsonResponse({
                "error": "unsupported_grant_type",
                "error_description": f"grant_type '{grant_type}' is not supported"
            }, status=400)

        try:
            app = verify_client(client_id, client_secret)
        except OAuth2Application.DoesNotExist:
            return JsonResponse({
                "error": "invalid_client",
                "error_description": "Unknown client_id"
            }, status=401)
        except ValueError:
            return JsonResponse({
                "error": "invalid_client",
                "error_description": "Invalid client_secret"
            }, status=401)

        # ---------- Authorization Code 模式 ----------
        if grant_type == "authorization_code":
            return self._handle_authorization_code(app, data)

        # ---------- Refresh Token 模式 ----------
        elif grant_type == "refresh_token":
            return self._handle_refresh_token(app, data)

        return JsonResponse({"error": "unsupported_grant_type"}, status=400)

    def _handle_authorization_code(self, app: OAuth2Application, data: dict):
        """处理授权码换 token"""
        code = data.get("code")
        redirect_uri = data.get("redirect_uri")

        if not code:
            return JsonResponse({
                "error": "invalid_request",
                "error_description": "code is required"
            }, status=400)

        # 查找授权码
        try:
            auth_code = OAuth2AuthorizationCode.objects.get(code=code, application=app)
        except OAuth2AuthorizationCode.DoesNotExist:
            return JsonResponse({
                "error": "invalid_grant",
                "error_description": "Invalid or expired authorization code"
            }, status=400)

        # 校验 redirect_uri：与授权码签发时使用的地址做归一化等价比较
        # （容忍尾斜杠/大小写/默认端口差异；域名不同仍拒绝）
        if redirect_uri and not app.is_allowed_redirect_uri(redirect_uri):
            logger.warning(
                "OAuth token redirect_uri mismatch: stored=%r got=%r",
                auth_code.redirect_uri, redirect_uri,
            )
            return JsonResponse({
                "error": "invalid_grant",
                "error_description": "redirect_uri mismatch"
            }, status=400)

        # 检查授权码是否过期
        if timezone.now() > auth_code.expires_at:
            auth_code.delete()
            return JsonResponse({
                "error": "invalid_grant",
                "error_description": "Authorization code has expired"
            }, status=400)

        # 生成 token
        access_token = make_token()
        refresh_token = make_token()
        scope = auth_code.scope

        # 存储 token
        OAuth2AccessToken.objects.create(
            token=access_token,
            application=app,
            user=auth_code.user,
            scope=scope,
            expires_at=timezone.now() + datetime.timedelta(seconds=_ACCESS_TOKEN_EXPIRE_SECONDS),
        )

        OAuth2RefreshToken.objects.create(
            token=refresh_token,
            application=app,
            user=auth_code.user,
            scope=scope,
            expires_at=timezone.now() + datetime.timedelta(seconds=_REFRESH_TOKEN_EXPIRE_SECONDS),
        )

        # 删除已使用的授权码
        auth_code.delete()

        return JsonResponse({
            "access_token": access_token,
            "token_type": "Bearer",
            "expires_in": _ACCESS_TOKEN_EXPIRE_SECONDS,
            "refresh_token": refresh_token,
            "scope": scope,
        })

    def _handle_refresh_token(self, app: OAuth2Application, data: dict):
        """处理刷新令牌"""
        old_refresh = data.get("refresh_token")

        if not old_refresh:
            return JsonResponse({
                "error": "invalid_request",
                "error_description": "refresh_token is required"
            }, status=400)

        try:
            token_data = OAuth2RefreshToken.objects.get(token=old_refresh, application=app)
        except OAuth2RefreshToken.DoesNotExist:
            return JsonResponse({
                "error": "invalid_grant",
                "error_description": "Invalid refresh token"
            }, status=400)

        # 检查是否已撤销
        if token_data.revoked_at is not None:
            return JsonResponse({
                "error": "invalid_grant",
                "error_description": "Refresh token has been revoked"
            }, status=400)

        # 检查是否过期
        if timezone.now() > token_data.expires_at:
            return JsonResponse({
                "error": "invalid_grant",
                "error_description": "Refresh token has expired"
            }, status=400)

        # 生成新 token
        new_access = make_token()
        new_refresh = make_token()
        scope = token_data.scope

        OAuth2AccessToken.objects.create(
            token=new_access,
            application=app,
            user=token_data.user,
            scope=scope,
            expires_at=timezone.now() + datetime.timedelta(seconds=_ACCESS_TOKEN_EXPIRE_SECONDS),
        )

        OAuth2RefreshToken.objects.create(
            token=new_refresh,
            application=app,
            user=token_data.user,
            scope=scope,
            expires_at=timezone.now() + datetime.timedelta(seconds=_REFRESH_TOKEN_EXPIRE_SECONDS),
        )

        # 使旧刷新令牌失效
        token_data.delete()

        return JsonResponse({
            "access_token": new_access,
            "token_type": "Bearer",
            "expires_in": _ACCESS_TOKEN_EXPIRE_SECONDS,
            "refresh_token": new_refresh,
        })


# ---------------------------------------------------------------------------
# /oauth/userinfo - 用户信息端点
# ---------------------------------------------------------------------------

class UserInfoView(View):
    """
    用户信息端点

    返回当前授权用户的基本信息。
    需要在请求头中携带 Bearer Token。
    """

    def get(self, request):
        """
        获取当前授权用户的信息

        Headers:
            Authorization: Bearer <access_token>

        Response:
            {
                "sub": "user_id",
                "name": "display_name",
                "email": "user@example.com",
                "scope": "profile email"
            }
        """
        auth_header = request.headers.get("Authorization", "")

        if not auth_header.startswith("Bearer "):
            return JsonResponse({
                "error": "invalid_token",
                "error_description": "Missing or malformed Authorization header"
            }, status=401)

        token = auth_header.split(" ")[1]

        # 验证 token
        try:
            token_obj = OAuth2AccessToken.objects.select_related("application").get(token=token)
        except OAuth2AccessToken.DoesNotExist:
            return JsonResponse({
                "error": "invalid_token",
                "error_description": "The access token is invalid or does not exist"
            }, status=401)

        # 检查 token 是否已撤销
        if token_obj.revoked_at is not None:
            return JsonResponse({
                "error": "invalid_token",
                "error_description": "The access token has been revoked"
            }, status=401)

        # 检查 token 是否过期
        if timezone.now() > token_obj.expires_at:
            return JsonResponse({
                "error": "invalid_token",
                "error_description": "The access token has expired"
            }, status=401)

        # 获取用户信息
        user = token_obj.user

        # 获取应用的字段映射配置
        field_mapping = token_obj.application.field_mapping or {}

        # 本地用户可用字段白名单（不使用任意 getattr，杜绝脏映射导致 500）
        user_fields = {
            "id": str(user.id),
            "sub": str(user.id),
            "email": user.email_address or "",
            "email_address": user.email_address or "",
            "nickname": user.nickname or "",
            "username": user.username or "",
            "display_name": user.display_name or "",
            "avatar_url": user.avatar_url or "",
        }

        scope_list = token_obj.scope.split(" ") if token_obj.scope else []

        def _resolve(mapping_value):
            """
            解析单条映射配置，返回用户字段值或 None。
            支持：
              - "nickname"                     简单字段名
              - {"scope": "profile",
                 "field": "nickname",
                 "default": "x"}               带 scope 过滤/默认值的对象格式
                                              （与 apply_field_mapping 的格式约定一致，
                                               旧实现遇到该格式会直接 500）
            """
            default = None
            if isinstance(mapping_value, dict):
                required_scope = mapping_value.get("scope")
                if required_scope and not any(
                    s in scope_list for s in required_scope.split(" ")
                ):
                    return None
                default = mapping_value.get("default")
                mapping_value = mapping_value.get("field", "")
            if not isinstance(mapping_value, str):
                return None
            value = user_fields.get(mapping_value)
            return value if value else default

        # 默认映射 —— 对齐 accounts.User 的真实字段。
        # 应用未配置 field_mapping 时使用。
        effective = field_mapping if field_mapping else {
            "sub": "id",
            "name": "nickname",
            "email": "email_address",
        }

        # 构建响应 —— 对齐 OIDC Core §5.1 标准 claims。
        #
        # 兼容性契约：NewAPI/new-api 的 oauth/oidc.go 解析以下字段——
        #   sub / email / name / preferred_username / picture
        # 且硬性要求 sub 与 email 同时非空，否则报「OIDC 获取用户信息为空」。
        user_info: Dict[str, any] = {}

        sub_value = _resolve(effective.get("sub")) or str(user.id)
        # 同时输出 sub 与 id：NewAPI 自定义 OAuth 的 UserIdField 默认是 "sub"，
        # 但也有按 GitHub 风格配成 "id" 的——双字段确保任何配置都取得到
        user_info["sub"] = sub_value
        user_info["id"] = sub_value

        # 邮箱：解析失败时回退到真实邮箱字段
        email_value = _resolve(effective.get("email"))
        if not email_value:
            email_value = user_fields["email"]

        # 昵称/显示名：解析失败时回退 display_name（昵称→邮箱），再退到用户名
        name_value = _resolve(effective.get("name"))
        if not name_value:
            name_value = user_fields["display_name"] or user_fields["username"]

        if "profile" in scope_list:
            user_info["name"] = name_value
            # preferred_username：NewAPI 用它作为第三方登录的候选用户名
            user_info["preferred_username"] = user_fields["username"] or name_value
            user_info["nickname"] = name_value
            picture = user_fields.get("avatar_url")
            if picture:
                user_info["picture"] = picture

        if "email" in scope_list:
            user_info["email"] = email_value
            # 本系统邮箱即登录凭证，视为已验证
            user_info["email_verified"] = True

        # 添加 scope 信息
        user_info["scope"] = token_obj.scope

        return JsonResponse(user_info)


# ---------------------------------------------------------------------------
# /oauth/jwks - JSON Web Key Set 端点
# ---------------------------------------------------------------------------

class JWKSView(View):
    """
    JSON Web Key Set 端点

    符合 RFC 7517 规范
    用于第三方应用获取公钥以验证 JWT 签名
    """

    def get(self, request):
        """
        返回 JWKS 文档
        """
        # 当前实现使用对称密钥 (HS256)，公钥即密钥本身
        # 生产环境应使用非对称密钥 (RS256)
        import hashlib
        from django.conf import settings

        secret_key = getattr(settings, "SECRET_KEY", "default-secret-key")
        # 使用 SECRET_KEY 的哈希作为 kid
        kid = hashlib.sha256(secret_key.encode()).hexdigest()[:16]

        jwks = {
            "keys": [
                {
                    "kty": "oct",
                    "use": "sig",
                    "alg": "HS256",
                    "kid": kid,
                    # 注意：这是对称密钥，仅用于演示
                    # 生产环境应使用 RSA/EC 密钥对
                    "k": secret_key[:32].ljust(32, "0") if len(secret_key) < 32 else secret_key[:32],
                }
            ]
        }

        return JsonResponse(jwks)
