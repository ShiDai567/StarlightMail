"""
OAuth2 认证类（供 Django REST Framework 使用）

从请求头中提取 Bearer Token，并在数据库中校验有效性。
"""

from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed
from django.http import HttpRequest
from django.utils import timezone

from apps.oauth2.models import OAuth2AccessToken
from apps.accounts.models import User


class OAuth2Authentication(BaseAuthentication):
    """
    自定义 OAuth2 Bearer Token 认证。
    从数据库验证 Token 有效性。
    """

    def authenticate(self, request: HttpRequest):
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            return None

        token = auth_header.split(" ", 1)[1]

        try:
            token_obj = OAuth2AccessToken.objects.get(token=token)
        except OAuth2AccessToken.DoesNotExist:
            raise AuthenticationFailed("Invalid or expired token.")

        if token_obj.revoked_at is not None:
            raise AuthenticationFailed("Token has been revoked.")

        if timezone.now() > token_obj.expires_at:
            token_obj.delete()
            raise AuthenticationFailed("Token has expired.")

        # 获取真实用户对象
        try:
            user = User.objects.get(id=token_obj.user_id)
        except User.DoesNotExist:
            raise AuthenticationFailed("User not found.")

        return (user, token)
