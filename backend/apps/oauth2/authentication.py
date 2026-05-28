"""
OAuth2 认证类（供 Django REST Framework 使用）

从请求头中提取 Bearer Token，并在内存中校验有效性。
生产环境应替换为数据库存储 / Redis 缓存。
"""

from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed
from django.http import HttpRequest

# 从 views 中导入 token 存储（简化示例，生产环境应使用统一存储层）
from .views import ACCESS_TOKENS


class OAuth2Authentication(BaseAuthentication):
    """
    自定义 OAuth2 Bearer Token 认证。
    """

    def authenticate(self, request: HttpRequest):
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            return None

        token = auth_header.split(" ", 1)[1]
        token_data = ACCESS_TOKENS.get(token)

        if not token_data:
            raise AuthenticationFailed("Invalid or expired token.")

        # 构造一个极简的 "user" 对象供 DRF 使用
        user = type("OAuthUser", (), {
            "is_authenticated": True,
            "id": token_data.get("user_id"),
            "token_scope": token_data.get("scope"),
        })()
        return (user, token)
