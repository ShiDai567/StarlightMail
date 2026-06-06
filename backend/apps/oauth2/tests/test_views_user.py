"""
oauth2 用户应用管理端点测试 (Section 4)

覆盖接口:
    - GET/POST /api/v1/oauth/apps
    - GET/PUT/DELETE /api/v1/oauth/apps/<app_id>
    - POST /api/v1/oauth/apps/<app_id>/refresh
    - GET /api/v1/oauth/authorized
    - POST /api/v1/oauth/authorized/<auth_id>/revoke

测试分类:
    1. 应用列表/创建测试 (APP-L/APP-C)
    2. 单个应用管理测试 (APP-D/APP-U/APP-DL)
    3. 应用密钥刷新测试 (APP-R)
    4. 已授权应用列表测试 (AUTH-L)
    5. 撤销授权测试 (AUTH-RV)
"""

import json

import pytest

from django.utils import timezone

from apps.accounts.models import User, UserSession
from apps.oauth2.models import (
    OAuth2Application,
    OAuth2UserAuthorization,
    generate_client_id,
    generate_token,
)

pytestmark = pytest.mark.django_db


def bearer_headers(session):
    return {"HTTP_AUTHORIZATION": f"Bearer {session.id}"}


# ========================================================================================
# GET/POST /api/v1/oauth/apps — 列出/创建用户应用
# ========================================================================================


class TestUserAppsListView:
    """用户应用列表与创建测试"""

    # ---------------------------
    # GET 请求测试 (APP-L-001)
    # ---------------------------

    def test_list_apps_multiple(self, client, user_session, oauth2_app):
        """APP-L-001-01: 用户拥有多个应用"""
        response = client.get(
            "/api/v1/oauth/apps",
            **bearer_headers(user_session),
        )
        assert response.status_code == 200
        data = json.loads(response.content)
        assert "data" in data
        assert isinstance(data["data"], list)
        assert len(data["data"]) >= 1

    def test_list_apps_empty(self, client, test_user):
        """APP-L-001-02: 用户无应用"""
        session = UserSession.objects.create(
            user=test_user,
            email=test_user.email,
            password_encrypted="enc",
            expires_at=timezone.now() + timezone.timedelta(hours=24),
        )
        response = client.get(
            "/api/v1/oauth/apps",
            **bearer_headers(session),
        )
        assert response.status_code == 200
        data = json.loads(response.content)
        assert data["data"] == []

    def test_list_apps_unauthorized(self, client):
        """APP-L-001-04: 未认证"""
        response = client.get("/api/v1/oauth/apps")
        assert response.status_code == 401

    # ---------------------------
    # POST 请求测试 (APP-C-001)
    # ---------------------------

    def test_create_app_full(self, client, user_session):
        """APP-C-001-01: 完整合法参数创建应用"""
        response = client.post(
            "/api/v1/oauth/apps",
            data=json.dumps({
                "name": "My New App",
                "description": "A test application",
                "redirectUri": "http://localhost:8080/callback",
                "scopes": ["profile", "email"],
            }),
            content_type="application/json",
            **bearer_headers(user_session),
        )
        assert response.status_code == 201
        data = json.loads(response.content)["data"]
        assert data["name"] == "My New App"
        assert data["clientId"] is not None
        assert "clientSecret" in data

    def test_create_app_minimal(self, client, user_session):
        """APP-C-001-02: 仅必填项创建应用"""
        response = client.post(
            "/api/v1/oauth/apps",
            data=json.dumps({
                "name": "Minimal App",
                "redirectUri": "http://localhost/callback",
            }),
            content_type="application/json",
            **bearer_headers(user_session),
        )
        assert response.status_code == 201
        data = json.loads(response.content)["data"]
        assert data["scopes"] == ["profile"]

    def test_create_app_empty_name(self, client, user_session):
        """APP-C-001-03: name 为空"""
        response = client.post(
            "/api/v1/oauth/apps",
            data=json.dumps({
                "name": "",
                "redirectUri": "http://localhost/callback",
            }),
            content_type="application/json",
            **bearer_headers(user_session),
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "name_required"

    def test_create_app_whitespace_name(self, client, user_session):
        """APP-C-001-04: name 为空白字符"""
        response = client.post(
            "/api/v1/oauth/apps",
            data=json.dumps({
                "name": "   ",
                "redirectUri": "http://localhost/callback",
            }),
            content_type="application/json",
            **bearer_headers(user_session),
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "name_required"

    def test_create_app_empty_redirect_uri(self, client, user_session):
        """APP-C-001-05: redirectUri 为空"""
        response = client.post(
            "/api/v1/oauth/apps",
            data=json.dumps({
                "name": "Test App",
                "redirectUri": "",
            }),
            content_type="application/json",
            **bearer_headers(user_session),
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "redirect_uri_required"

    def test_create_app_invalid_json(self, client, user_session):
        """APP-C-001-08: 请求体非 JSON"""
        response = client.post(
            "/api/v1/oauth/apps",
            data="not valid json",
            content_type="application/json",
            **bearer_headers(user_session),
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "invalid_request"

    def test_create_app_unauthorized(self, client):
        """未认证创建应用"""
        response = client.post(
            "/api/v1/oauth/apps",
            data=json.dumps({
                "name": "Test App",
                "redirectUri": "http://localhost/callback",
            }),
            content_type="application/json",
        )
        assert response.status_code == 401


# ========================================================================================
# GET/PUT/DELETE /api/v1/oauth/apps/<app_id> — 单个应用管理
# ========================================================================================


class TestUserAppDetailView:
    """单个应用管理测试"""

    # ---------------------------
    # GET 请求测试 (APP-D-001)
    # ---------------------------

    def test_get_own_app(self, client, user_session, oauth2_app):
        """APP-D-001-01: 请求自己拥有的应用"""
        response = client.get(
            f"/api/v1/oauth/apps/{oauth2_app.id}",
            **bearer_headers(user_session),
        )
        assert response.status_code == 200
        data = json.loads(response.content)["data"]
        assert data["name"] == oauth2_app.name

    def test_get_other_user_app(self, client, user_session, oauth2_another_app):
        """APP-D-001-02: app_id 存在但不属于当前用户"""
        response = client.get(
            f"/api/v1/oauth/apps/{oauth2_another_app.id}",
            **bearer_headers(user_session),
        )
        assert response.status_code == 404
        data = json.loads(response.content)
        assert data["error"] == "not_found"

    def test_get_nonexistent_app(self, client, user_session):
        """APP-D-001-03: app_id 为随机字符串"""
        response = client.get(
            "/api/v1/oauth/apps/99999",
            **bearer_headers(user_session),
        )
        assert response.status_code == 404

    def test_get_app_unauthorized(self, client, oauth2_app):
        """未认证获取应用详情"""
        response = client.get(f"/api/v1/oauth/apps/{oauth2_app.id}")
        assert response.status_code == 401

    # ---------------------------
    # PUT 请求测试 (APP-U-001)
    # ---------------------------

    def test_update_all_fields(self, client, user_session, oauth2_app):
        """APP-U-001-01: 更新所有可写字段"""
        response = client.put(
            f"/api/v1/oauth/apps/{oauth2_app.id}",
            data=json.dumps({
                "name": "Updated App",
                "description": "Updated description",
                "redirectUri": "http://localhost:9090/callback",
                "scopes": ["profile", "email", "mail:read"],
                "isActive": False,
            }),
            content_type="application/json",
            **bearer_headers(user_session),
        )
        assert response.status_code == 200
        data = json.loads(response.content)["data"]
        assert data["name"] == "Updated App"
        assert data["isActive"] is False

    def test_update_name_only(self, client, user_session, oauth2_app):
        """APP-U-001-02: 仅更新 name"""
        original_redirect = oauth2_app.redirect_uri
        response = client.put(
            f"/api/v1/oauth/apps/{oauth2_app.id}",
            data=json.dumps({"name": "Renamed App"}),
            content_type="application/json",
            **bearer_headers(user_session),
        )
        assert response.status_code == 200
        data = json.loads(response.content)["data"]
        assert data["name"] == "Renamed App"
        assert data["redirectUri"] == original_redirect

    def test_update_deactivate_app(self, client, user_session, oauth2_app):
        """APP-U-001-03: 更新 isActive 为 false"""
        response = client.put(
            f"/api/v1/oauth/apps/{oauth2_app.id}",
            data=json.dumps({"isActive": False}),
            content_type="application/json",
            **bearer_headers(user_session),
        )
        assert response.status_code == 200
        oauth2_app.refresh_from_db()
        assert oauth2_app.is_active is False

    def test_update_nonexistent_app(self, client, user_session):
        """APP-U-001-04: 更新不存在的 app_id"""
        response = client.put(
            "/api/v1/oauth/apps/99999",
            data=json.dumps({"name": "Test"}),
            content_type="application/json",
            **bearer_headers(user_session),
        )
        assert response.status_code == 404

    def test_update_invalid_json(self, client, user_session, oauth2_app):
        """APP-U-001-05: 请求体非 JSON"""
        response = client.put(
            f"/api/v1/oauth/apps/{oauth2_app.id}",
            data="not json",
            content_type="application/json",
            **bearer_headers(user_session),
        )
        assert response.status_code == 400

    # ---------------------------
    # DELETE 请求测试 (APP-DL-001)
    # ---------------------------

    def test_delete_own_app(self, client, user_session, oauth2_app):
        """APP-DL-001-01: 删除自己拥有的应用"""
        response = client.delete(
            f"/api/v1/oauth/apps/{oauth2_app.id}",
            **bearer_headers(user_session),
        )
        assert response.status_code == 204
        assert not OAuth2Application.objects.filter(id=oauth2_app.id).exists()

    def test_delete_nonexistent_app(self, client, user_session):
        """APP-DL-001-02: 删除不存在的应用"""
        response = client.delete(
            "/api/v1/oauth/apps/99999",
            **bearer_headers(user_session),
        )
        assert response.status_code == 404

    def test_delete_other_user_app(self, client, user_session, oauth2_another_app):
        """APP-DL-001-03: 删除不属于自己的应用"""
        response = client.delete(
            f"/api/v1/oauth/apps/{oauth2_another_app.id}",
            **bearer_headers(user_session),
        )
        assert response.status_code == 404

    def test_delete_then_get(self, client, user_session, oauth2_app):
        """APP-DL-001-04: 删除后 GET 该应用"""
        app_id = oauth2_app.id
        client.delete(
            f"/api/v1/oauth/apps/{app_id}",
            **bearer_headers(user_session),
        )
        response = client.get(
            f"/api/v1/oauth/apps/{app_id}",
            **bearer_headers(user_session),
        )
        assert response.status_code == 404


# ========================================================================================
# POST /api/v1/oauth/apps/<app_id>/refresh — 刷新应用密钥
# ========================================================================================


class TestUserAppRefreshSecretView:
    """应用密钥刷新测试"""

    def test_refresh_secret(self, client, user_session, oauth2_app):
        """APP-R-001-01: 刷新自己应用的密钥"""
        old_secret = oauth2_app.client_secret
        response = client.post(
            f"/api/v1/oauth/apps/{oauth2_app.id}/refresh",
            **bearer_headers(user_session),
        )
        assert response.status_code == 200
        data = json.loads(response.content)["data"]
        assert data["clientSecret"] != old_secret

    def test_refresh_nonexistent_app(self, client, user_session):
        """APP-R-001-02: 刷新不存在的应用"""
        response = client.post(
            "/api/v1/oauth/apps/99999/refresh",
            **bearer_headers(user_session),
        )
        assert response.status_code == 404

    def test_refresh_other_user_app(self, client, user_session, oauth2_another_app):
        """APP-R-001-03: 刷新不属于自己的应用"""
        response = client.post(
            f"/api/v1/oauth/apps/{oauth2_another_app.id}/refresh",
            **bearer_headers(user_session),
        )
        assert response.status_code == 404

    def test_refresh_unauthorized(self, client, oauth2_app):
        """未认证刷新密钥"""
        response = client.post(f"/api/v1/oauth/apps/{oauth2_app.id}/refresh")
        assert response.status_code == 401


# ========================================================================================
# GET /api/v1/oauth/authorized — 已授权应用列表
# ========================================================================================


class TestUserAuthorizedAppsView:
    """已授权应用列表测试"""

    def test_list_authorized_apps_with_auth(self, client, user_session):
        """AUTH-L-001-01: 正常请求已授权应用列表"""
        response = client.get(
            "/api/v1/oauth/authorized",
            **bearer_headers(user_session),
        )
        assert response.status_code == 200
        data = json.loads(response.content)
        assert "data" in data
        assert isinstance(data["data"], list)

    def test_list_authorized_apps_empty(self, client, test_user):
        """AUTH-L-001-03: 用户无授权"""
        session = UserSession.objects.create(
            user=test_user,
            email=test_user.email,
            password_encrypted="enc",
            expires_at=timezone.now() + timezone.timedelta(hours=24),
        )
        response = client.get(
            "/api/v1/oauth/authorized",
            **bearer_headers(session),
        )
        assert response.status_code == 200
        data = json.loads(response.content)
        assert data["data"] == []

    def test_list_authorized_apps_unauthorized(self, client):
        """AUTH-L-001-04: 未认证"""
        response = client.get("/api/v1/oauth/authorized")
        assert response.status_code == 401


# ========================================================================================
# POST /api/v1/oauth/authorized/<auth_id>/revoke — 撤销授权
# ========================================================================================


class TestUserRevokeAuthorizationView:
    """撤销授权测试"""

    def test_revoke_own_authorization(self, client, user_session, oauth2_app):
        """AUTH-RV-001-01: 撤销自己有效的授权"""
        auth = OAuth2UserAuthorization.objects.create(
            user=user_session.user,
            application=oauth2_app,
            granted_scopes=["profile", "email"],
            is_active=True,
        )
        response = client.post(
            f"/api/v1/oauth/authorized/{auth.id}/revoke",
            **bearer_headers(user_session),
        )
        assert response.status_code == 200
        data = json.loads(response.content)
        assert data["message"] == "revoked"
        auth.refresh_from_db()
        assert auth.is_active is False
        assert auth.revoked_at is not None

    def test_revoke_nonexistent_authorization(self, client, user_session):
        """AUTH-RV-001-02: 撤销不存在的授权"""
        response = client.post(
            "/api/v1/oauth/authorized/99999/revoke",
            **bearer_headers(user_session),
        )
        assert response.status_code == 404

    def test_revoke_other_user_authorization(self, client, user_session, another_user, oauth2_another_app):
        """AUTH-RV-001-03: 撤销不属于自己的授权"""
        auth = OAuth2UserAuthorization.objects.create(
            user=another_user,
            application=oauth2_another_app,
            granted_scopes=["profile"],
            is_active=True,
        )
        response = client.post(
            f"/api/v1/oauth/authorized/{auth.id}/revoke",
            **bearer_headers(user_session),
        )
        assert response.status_code == 404

    def test_revoke_already_revoked(self, client, user_session, oauth2_app):
        """AUTH-RV-001-04: 重复撤销同一授权"""
        auth = OAuth2UserAuthorization.objects.create(
            user=user_session.user,
            application=oauth2_app,
            granted_scopes=["profile"],
            is_active=False,
            revoked_at=timezone.now(),
        )
        response = client.post(
            f"/api/v1/oauth/authorized/{auth.id}/revoke",
            **bearer_headers(user_session),
        )
        assert response.status_code == 200

    def test_revoke_unauthorized(self, client):
        """未认证撤销授权"""
        response = client.post("/api/v1/oauth/authorized/1/revoke")
        assert response.status_code == 401
