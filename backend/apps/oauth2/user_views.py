"""
OAuth2 用户应用管理视图

提供用户对 OAuth2 应用的 CRUD 操作：
- 列出用户已授权的应用
- 创建新的 OAuth2 应用
- 更新应用信息
- 删除应用
- 启用/禁用应用
- 刷新应用密钥
"""

import json
import secrets
from django.contrib.auth.hashers import make_password
from django.http import JsonResponse
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator
from django.contrib.auth.decorators import login_required
from django.utils import timezone

from apps.oauth2.models import (
    OAuth2Application,
    OAuth2UserAuthorization,
    generate_client_id,
)
from apps.accounts.models import User


# ---------------------------------------------------------------------------
# 辅助函数
# ---------------------------------------------------------------------------

def get_authenticated_user(request):
    """从请求中获取已认证的用户"""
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
        from apps.oauth2.models import OAuth2AccessToken
        try:
            token_obj = OAuth2AccessToken.objects.get(token=token)
            if token_obj.is_valid:
                return User.objects.get(id=token_obj.user_id)
        except Exception:
            pass
    
    return None


# ---------------------------------------------------------------------------
# /api/v1/oauth/apps - 用户应用管理
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class UserAppsView(View):
    """
    用户 OAuth2 应用管理视图。
    GET: 列出用户创建的所有应用
    POST: 创建新的 OAuth2 应用
    """

    def get(self, request):
        user = get_authenticated_user(request)
        if not user:
            return JsonResponse({"error": "unauthorized"}, status=401)

        apps = OAuth2Application.objects.filter(owner=user).order_by("-created_at")
        
        apps_data = []
        for app in apps:
            # 获取用户授权记录
            auth_record = OAuth2UserAuthorization.objects.filter(
                user=user, application=app
            ).first()
            
            apps_data.append({
                "id": str(app.id),
                "name": app.name,
                "description": app.description,
                "clientId": app.client_id,
                "scopes": app.allowed_scopes,
                "redirectUri": app.redirect_uri,
                "createdAt": app.created_at.isoformat(),
                "lastUsedAt": auth_record.last_used_at.isoformat() if auth_record and auth_record.last_used_at else None,
                "isActive": app.is_active,
            })

        return JsonResponse({"data": apps_data})

    def post(self, request):
        user = get_authenticated_user(request)
        if not user:
            return JsonResponse({"error": "unauthorized"}, status=401)

        try:
            data = json.loads(request.body)
        except json.JSONDecodeError:
            return JsonResponse({"error": "invalid_request"}, status=400)

        name = data.get("name", "").strip()
        description = data.get("description", "").strip()
        redirect_uri = data.get("redirectUri", "").strip()
        scopes = data.get("scopes", ["profile"])

        if not name:
            return JsonResponse({"error": "name_required"}, status=400)
        if not redirect_uri:
            return JsonResponse({"error": "redirect_uri_required"}, status=400)

        # 生成 client_secret
        client_secret = secrets.token_hex(32)
        
        # 创建应用
        app = OAuth2Application.objects.create(
            client_id=generate_client_id(),
            client_secret=make_password(client_secret),
            name=name,
            description=description,
            owner=user,
            redirect_uri=redirect_uri,
            allowed_scopes=scopes,
            is_active=True,
        )

        # 创建用户授权记录
        OAuth2UserAuthorization.objects.create(
            user=user,
            application=app,
            granted_scopes=scopes,
            is_active=True,
        )

        return JsonResponse({
            "data": {
                "id": str(app.id),
                "name": app.name,
                "description": app.description,
                "clientId": app.client_id,
                "clientSecret": client_secret,  # 仅在创建时返回
                "scopes": app.allowed_scopes,
                "redirectUri": app.redirect_uri,
                "createdAt": app.created_at.isoformat(),
                "isActive": app.is_active,
            }
        }, status=201)


# ---------------------------------------------------------------------------
# /api/v1/oauth/apps/<id> - 单个应用管理
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class UserAppDetailView(View):
    """
    单个 OAuth2 应用管理视图。
    GET: 获取应用详情
    PUT: 更新应用信息
    DELETE: 删除应用
    """

    def get(self, request, app_id):
        user = get_authenticated_user(request)
        if not user:
            return JsonResponse({"error": "unauthorized"}, status=401)

        try:
            app = OAuth2Application.objects.get(id=app_id, owner=user)
        except (OAuth2Application.DoesNotExist, ValueError):
            return JsonResponse({"error": "not_found"}, status=404)

        auth_record = OAuth2UserAuthorization.objects.filter(
            user=user, application=app
        ).first()

        return JsonResponse({
            "data": {
                "id": str(app.id),
                "name": app.name,
                "description": app.description,
                "clientId": app.client_id,
                "scopes": app.allowed_scopes,
                "redirectUri": app.redirect_uri,
                "createdAt": app.created_at.isoformat(),
                "lastUsedAt": auth_record.last_used_at.isoformat() if auth_record and auth_record.last_used_at else None,
                "isActive": app.is_active,
            }
        })

    def put(self, request, app_id):
        user = get_authenticated_user(request)
        if not user:
            return JsonResponse({"error": "unauthorized"}, status=401)

        try:
            app = OAuth2Application.objects.get(id=app_id, owner=user)
        except (OAuth2Application.DoesNotExist, ValueError):
            return JsonResponse({"error": "not_found"}, status=404)

        try:
            data = json.loads(request.body)
        except json.JSONDecodeError:
            return JsonResponse({"error": "invalid_request"}, status=400)

        # 更新字段
        if "name" in data:
            app.name = data["name"].strip()
        if "description" in data:
            app.description = data["description"].strip()
        if "redirectUri" in data:
            app.redirect_uri = data["redirectUri"].strip()
        if "scopes" in data:
            app.allowed_scopes = data["scopes"]
        if "isActive" in data:
            app.is_active = data["isActive"]
            # 同步更新用户授权记录状态
            OAuth2UserAuthorization.objects.filter(
                user=user, application=app
            ).update(is_active=data["isActive"])

        app.save()

        auth_record = OAuth2UserAuthorization.objects.filter(
            user=user, application=app
        ).first()

        return JsonResponse({
            "data": {
                "id": str(app.id),
                "name": app.name,
                "description": app.description,
                "clientId": app.client_id,
                "scopes": app.allowed_scopes,
                "redirectUri": app.redirect_uri,
                "createdAt": app.created_at.isoformat(),
                "lastUsedAt": auth_record.last_used_at.isoformat() if auth_record and auth_record.last_used_at else None,
                "isActive": app.is_active,
            }
        })

    def delete(self, request, app_id):
        user = get_authenticated_user(request)
        if not user:
            return JsonResponse({"error": "unauthorized"}, status=401)

        try:
            app = OAuth2Application.objects.get(id=app_id, owner=user)
        except (OAuth2Application.DoesNotExist, ValueError):
            return JsonResponse({"error": "not_found"}, status=404)

        # 删除关联的授权记录
        OAuth2UserAuthorization.objects.filter(
            user=user, application=app
        ).delete()

        # 删除应用
        app.delete()

        return JsonResponse({"message": "deleted"}, status=204)


# ---------------------------------------------------------------------------
# /api/v1/oauth/apps/<id>/refresh - 刷新应用密钥
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class UserAppRefreshSecretView(View):
    """
    刷新 OAuth2 应用密钥。
    POST: 生成新的 client_secret
    """

    def post(self, request, app_id):
        user = get_authenticated_user(request)
        if not user:
            return JsonResponse({"error": "unauthorized"}, status=401)

        try:
            app = OAuth2Application.objects.get(id=app_id, owner=user)
        except (OAuth2Application.DoesNotExist, ValueError):
            return JsonResponse({"error": "not_found"}, status=404)

        # 生成新的 client_secret
        new_secret = secrets.token_hex(32)
        app.client_secret = make_password(new_secret)
        app.save(update_fields=["client_secret", "updated_at"])

        return JsonResponse({
            "data": {
                "clientId": app.client_id,
                "clientSecret": new_secret,
            }
        })


# ---------------------------------------------------------------------------
# /api/v1/oauth/authorized - 用户已授权的应用列表
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class UserAuthorizedAppsView(View):
    """
    获取用户已授权的第三方应用列表（非用户创建的，而是用户授权使用的）。
    """

    def get(self, request):
        user = get_authenticated_user(request)
        if not user:
            return JsonResponse({"error": "unauthorized"}, status=401)

        authorizations = OAuth2UserAuthorization.objects.filter(
            user=user, is_active=True
        ).select_related("application").order_by("-authorized_at")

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
    撤销用户对第三方应用的授权。
    """

    def post(self, request, auth_id):
        user = get_authenticated_user(request)
        if not user:
            return JsonResponse({"error": "unauthorized"}, status=401)

        try:
            auth = OAuth2UserAuthorization.objects.get(id=auth_id, user=user)
        except (OAuth2UserAuthorization.DoesNotExist, ValueError):
            return JsonResponse({"error": "not_found"}, status=404)

        auth.revoke()

        return JsonResponse({"message": "revoked"})
