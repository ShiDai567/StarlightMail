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

from apps.accounts.models import UserSession
from apps.oauth2.models import (
    OAuth2UserAuthorization,
)

pytestmark = pytest.mark.django_db


def bearer_headers(session):
    return {"HTTP_AUTHORIZATION": f"Bearer {session.id}"}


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
