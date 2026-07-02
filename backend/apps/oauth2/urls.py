"""
OAuth2 路由注册

┌──────────────────────────────────────────────────────────────────────────────┐
│                         OIDC Discovery 端点                                  │
├──────────────────────────────────────────────────────────────────────────────┤
│  GET  /.well-known/openid-configuration  → OIDC 发现文档（自动发现端点）     │
│  GET  /.well-known/openid-configuration?schema=website  → 同上               │
│  GET  /jwks   → JSON Web Key Set（用于 JWT 验证）                           │
└──────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────────┐
│                         标准 OAuth2 协议端点                                  │
├──────────────────────────────────────────────────────────────────────────────┤
│  GET  /authorize    → 授权端点（返回授权信息供前端渲染）                     │
│  POST /authorize    → 授权决策（用户同意/拒绝后调用）                        │
│  POST /token        → Token 端点（第三方后端交换 code → token）             │
│  GET  /userinfo     → 用户信息端点（第三方后端获取用户信息）                 │
└──────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────────┐
│                         用户授权管理端点                                      │
├──────────────────────────────────────────────────────────────────────────────┤
│  GET  /api/v1/oauth/authorized              → 用户已授权的应用列表           │
│  POST /api/v1/oauth/authorized/<id>/revoke  → 撤销指定授权                  │
└──────────────────────────────────────────────────────────────────────────────┘

注意：OAuth 应用的创建和管理由管理员后台负责，见 apps.admin.urls
"""

from django.urls import path
from .views import (
    OIDCDiscoveryView,
    JWKSView,
    DebugAppsView,
    AuthorizeView,
    TokenView,
    UserInfoView,
)
from .user_views import (
    UserAuthorizedAppsView,
    UserRevokeAuthorizationView,
)

# OIDC Discovery 和 JWKS
well_known_patterns = [
    # /.well-known/openid-configuration 和 /.well-known/openid-configuration?schema=website
    path(".well-known/openid-configuration", OIDCDiscoveryView.as_view(), name="oidc_discovery"),
    path("jwks", JWKSView.as_view(), name="oauth_jwks"),
]

# 标准 OAuth2 协议端点
urlpatterns = well_known_patterns + [
    path("authorize", AuthorizeView.as_view(), name="oauth_authorize"),
    path("token", TokenView.as_view(), name="oauth_token"),
    path("userinfo", UserInfoView.as_view(), name="oauth_userinfo"),
    path("debug/apps", DebugAppsView.as_view(), name="oauth_debug_apps"),  # 仅调试模式
]

# 用户授权管理端点 (API v1)
user_oauth_patterns = [
    path("authorized", UserAuthorizedAppsView.as_view(), name="user_oauth_authorized"),
    path("authorized/<str:auth_id>/revoke", UserRevokeAuthorizationView.as_view(), name="user_oauth_revoke"),
]
