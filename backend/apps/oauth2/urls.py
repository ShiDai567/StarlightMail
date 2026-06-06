"""
OAuth2 路由注册
"""

from django.urls import path
from .views import AuthorizeView, TokenView, UserInfoView
from .user_views import (
    UserAppsView,
    UserAppDetailView,
    UserAppRefreshSecretView,
    UserAuthorizedAppsView,
    UserRevokeAuthorizationView,
)

# 标准 OAuth2 协议端点
urlpatterns = [
    path("authorize", AuthorizeView.as_view(), name="oauth_authorize"),
    path("token", TokenView.as_view(), name="oauth_token"),
    path("userinfo", UserInfoView.as_view(), name="oauth_userinfo"),
]

# 用户 OAuth2 应用管理端点 (API v1)
user_app_patterns = [
    path("apps", UserAppsView.as_view(), name="user_oauth_apps"),
    path("apps/<str:app_id>", UserAppDetailView.as_view(), name="user_oauth_app_detail"),
    path("apps/<str:app_id>/refresh", UserAppRefreshSecretView.as_view(), name="user_oauth_app_refresh"),
    path("authorized", UserAuthorizedAppsView.as_view(), name="user_oauth_authorized"),
    path("authorized/<str:auth_id>/revoke", UserRevokeAuthorizationView.as_view(), name="user_oauth_revoke"),
]
