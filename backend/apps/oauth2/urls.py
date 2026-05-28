"""
OAuth2 路由注册
"""

from django.urls import path
from .views import AuthorizeView, TokenView, UserInfoView

urlpatterns = [
    path("authorize", AuthorizeView.as_view(), name="oauth_authorize"),
    path("token", TokenView.as_view(), name="oauth_token"),
    path("userinfo", UserInfoView.as_view(), name="oauth_userinfo"),
]
