"""
OAuth2 用户管理视图

提供用户对 OAuth2 应用的查看和授权管理：

用户视角：
  - GET  /api/v1/oauth/authorized           → 我授权过的第三方应用
  - POST /api/v1/oauth/authorized/<id>/revoke → 撤销授权

OAuth 应用的创建/管理由管理员后台负责，见 apps.admin.views
"""

import json
from django.contrib.auth.hashers import make_password
from django.http import JsonResponse
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator
from django.utils import timezone

from apps.oauth2.models import (
    OAuth2Application,
    OAuth2UserAuthorization,
    generate_client_id,
)
from apps.accounts.models import User


# ---------------------------------------------------------------------------
# 认证辅助函数
# ---------------------------------------------------------------------------

def get_authenticated_user(request):
    """
    从请求中获取已认证的用户。

    支持两种认证方式：
    1. Django Session 认证（前端登录用户）
    2. Bearer Token 认证（支持 UserSession 和 OAuth2AccessToken）
    """
    # 优先使用 Django session 认证
    if request.user.is_authenticated:
        return request.user

    # 其次使用 Bearer Token 认证
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header.split(" ")[1]

        # 尝试从 UserSession 解析（前端使用的 token 格式）
        from apps.accounts.models import UserSession
        try:
            session = UserSession.objects.get(id=token)
            if not session.is_expired:
                return session.user
        except (UserSession.DoesNotExist, Exception):
            pass

        # 尝试从 OAuth2AccessToken 解析
        try:
            from apps.oauth2.models import OAuth2AccessToken
            token_obj = OAuth2AccessToken.objects.get(token=token)
            if token_obj.is_valid:
                return User.objects.get(id=token_obj.user_id)
        except Exception:
            pass

    return None


def require_auth(view_func):
    """装饰器：要求用户已认证"""
    def wrapper(self, request, *args, **kwargs):
        user = get_authenticated_user(request)
        if not user:
            return JsonResponse({"error": "unauthorized"}, status=401)
        request.starlight_user = user
        return view_func(self, request, *args, **kwargs)
    return wrapper


# ---------------------------------------------------------------------------
# /api/v1/oauth/authorized - 用户已授权的应用列表
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class UserAuthorizedAppsView(View):
    """
    用户已授权的第三方应用列表

    GET: 返回用户授权过的所有第三方应用
    """

    def get(self, request):
        """
        获取用户已授权的第三方应用列表

        Response:
            {
                "data": [
                    {
                        "id": "auth_id",
                        "appId": "app_id",
                        "name": "应用名称",
                        "description": "应用描述",
                        "clientId": "client_id",
                        "scopes": ["profile", "email"],
                        "authorizedAt": "2024-01-01T00:00:00Z",
                        "lastUsedAt": "2024-01-02T00:00:00Z"
                    }
                ]
            }
        """
        user = get_authenticated_user(request)
        if not user:
            return JsonResponse({"error": "unauthorized"}, status=401)

        # 查询用户授权记录
        authorizations = (
            OAuth2UserAuthorization.objects
            .filter(user=user, is_active=True)
            .select_related("application")
            .order_by("-authorized_at")
        )

        apps_data = []
        for auth in authorizations:
            app = auth.application
            apps_data.append({
                "id": str(auth.id),
                "appId": str(app.id),
                "name": app.name,
                "description": app.description,
                "clientId": app.client_id,
                "scopes": auth.granted_scopes,
                "authorizedAt": auth.authorized_at.isoformat(),
                "lastUsedAt": auth.last_used_at.isoformat() if auth.last_used_at else None,
            })

        return JsonResponse({"data": apps_data})


# ---------------------------------------------------------------------------
# /api/v1/oauth/authorized/<id>/revoke - 撤销授权
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class UserRevokeAuthorizationView(View):
    """
    撤销用户对第三方应用的授权
    """

    def post(self, request, auth_id):
        """
        撤销指定授权

        Path Parameters:
            auth_id: 授权记录 ID

        Response:
            { "message": "revoked" }
        """
        user = get_authenticated_user(request)
        if not user:
            return JsonResponse({"error": "unauthorized"}, status=401)

        try:
            auth = OAuth2UserAuthorization.objects.get(id=auth_id, user=user)
        except (OAuth2UserAuthorization.DoesNotExist, ValueError):
            return JsonResponse({"error": "not_found"}, status=404)

        # 执行撤销
        auth.revoke()

        return JsonResponse({"message": "revoked"})