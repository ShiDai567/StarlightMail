"""
admin 模块 — views HTTP 视图测试
"""

import json
import pytest
import datetime

from django.contrib.auth.hashers import make_password
from django.utils import timezone

from apps.accounts.crypto import encrypt
from apps.accounts.models import User
from apps.admin.models import AdminUser, AdminSession
from apps.oauth2.models import OAuth2Application, generate_client_id

pytestmark = pytest.mark.django_db


def _admin_auth(admin_session):
    return {"HTTP_AUTHORIZATION": f"Bearer {admin_session.id}"}


# ========================================================================================
# POST /api/v1/admin/login
# ========================================================================================


class TestAdminLoginView:

    def test_login_success(self, client, admin_user):
        resp = client.post(
            "/api/v1/admin/login",
            data=json.dumps({"username": "test_admin", "password": "admin_test_password"}),
            content_type="application/json",
        )
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert "access_token" in data
        assert data["username"] == "test_admin"

    def test_login_wrong_password(self, client, admin_user):
        resp = client.post(
            "/api/v1/admin/login",
            data=json.dumps({"username": "test_admin", "password": "wrong"}),
            content_type="application/json",
        )
        assert resp.status_code == 401

    def test_login_nonexistent_user(self, client):
        resp = client.post(
            "/api/v1/admin/login",
            data=json.dumps({"username": "noone", "password": "x"}),
            content_type="application/json",
        )
        assert resp.status_code == 401

    def test_login_disabled_admin(self, client, disabled_admin_user):
        resp = client.post(
            "/api/v1/admin/login",
            data=json.dumps({"username": "disabled_admin", "password": "disabled_admin_password"}),
            content_type="application/json",
        )
        assert resp.status_code == 403

    def test_login_missing_fields(self, client):
        resp = client.post(
            "/api/v1/admin/login",
            data=json.dumps({"username": "a"}),
            content_type="application/json",
        )
        assert resp.status_code == 400

    def test_login_invalid_json(self, client):
        resp = client.post(
            "/api/v1/admin/login",
            data="not json",
            content_type="application/json",
        )
        assert resp.status_code == 400


# ========================================================================================
# POST /api/v1/admin/logout
# ========================================================================================


class TestAdminLogoutView:

    def test_logout_success(self, client, admin_session):
        resp = client.post(
            "/api/v1/admin/logout",
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {admin_session.id}",
        )
        assert resp.status_code == 200

    def test_logout_no_token(self, client):
        resp = client.post("/api/v1/admin/logout", content_type="application/json")
        assert resp.status_code == 401


# ========================================================================================
# GET /api/v1/admin/me
# ========================================================================================


class TestAdminMeView:

    def test_me_success(self, client, admin_user, admin_session):
        resp = client.get("/api/v1/admin/me", **_admin_auth(admin_session))
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert data["username"] == admin_user.username
        assert data["account_type"] == "admin"

    def test_me_unauthorized(self, client):
        resp = client.get("/api/v1/admin/me")
        assert resp.status_code == 401


# ========================================================================================
# GET /api/v1/admin/dashboard
# ========================================================================================


class TestAdminDashboardView:

    def test_dashboard_success(self, client, admin_session):
        resp = client.get("/api/v1/admin/dashboard", **_admin_auth(admin_session))
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert "data" in data
        assert "total_users" in data["data"]

    def test_dashboard_unauthorized(self, client):
        resp = client.get("/api/v1/admin/dashboard")
        assert resp.status_code == 401


# ========================================================================================
# GET /api/v1/admin/users
# ========================================================================================


class TestAdminUserListView:

    def test_list_users(self, client, test_user, admin_session):
        resp = client.get("/api/v1/admin/users", **_admin_auth(admin_session))
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert "data" in data
        assert "pagination" in data

    def test_list_users_with_search(self, client, test_user, admin_session):
        resp = client.get(
            "/api/v1/admin/users?search=test@",
            **_admin_auth(admin_session),
        )
        assert resp.status_code == 200

    def test_list_users_with_status_filter(self, client, test_user, admin_session):
        resp = client.get(
            "/api/v1/admin/users?status=active",
            **_admin_auth(admin_session),
        )
        assert resp.status_code == 200

    def test_list_users_pagination(self, client, test_user, admin_session):
        resp = client.get(
            "/api/v1/admin/users?page=1&page_size=10",
            **_admin_auth(admin_session),
        )
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert data["pagination"]["page"] == 1

    def test_list_users_unauthorized(self, client):
        resp = client.get("/api/v1/admin/users")
        assert resp.status_code == 401


# ========================================================================================
# GET /api/v1/admin/users/<id>
# ========================================================================================


class TestAdminUserDetailView:

    def test_get_user_detail(self, client, test_user, admin_session):
        resp = client.get(
            f"/api/v1/admin/users/{test_user.id}",
            **_admin_auth(admin_session),
        )
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert data["data"]["email"] == test_user.email_address

    def test_get_user_not_found(self, client, admin_session):
        resp = client.get("/api/v1/admin/users/99999", **_admin_auth(admin_session))
        assert resp.status_code == 404

    def test_get_user_unauthorized(self, client, test_user):
        resp = client.get(f"/api/v1/admin/users/{test_user.id}")
        assert resp.status_code == 401


# ========================================================================================
# PUT /api/v1/admin/users/<id>/update
# ========================================================================================


class TestAdminUserUpdateView:

    def test_update_status(self, client, test_user, admin_session):
        resp = client.put(
            f"/api/v1/admin/users/{test_user.id}/update",
            data=json.dumps({"status": "disabled"}),
            content_type="application/json",
            **_admin_auth(admin_session),
        )
        assert resp.status_code == 200
        test_user.refresh_from_db()
        assert test_user.status == "disabled"

    def test_update_is_staff(self, client, test_user, admin_session):
        resp = client.put(
            f"/api/v1/admin/users/{test_user.id}/update",
            data=json.dumps({"is_staff": True}),
            content_type="application/json",
            **_admin_auth(admin_session),
        )
        assert resp.status_code == 200
        test_user.refresh_from_db()
        assert test_user.is_staff is True

    def test_update_is_active(self, client, test_user, admin_session):
        resp = client.put(
            f"/api/v1/admin/users/{test_user.id}/update",
            data=json.dumps({"is_active": False}),
            content_type="application/json",
            **_admin_auth(admin_session),
        )
        assert resp.status_code == 200
        test_user.refresh_from_db()
        assert test_user.is_active is False

    def test_update_nickname(self, client, test_user, admin_session):
        resp = client.put(
            f"/api/v1/admin/users/{test_user.id}/update",
            data=json.dumps({"nickname": "新昵称"}),
            content_type="application/json",
            **_admin_auth(admin_session),
        )
        assert resp.status_code == 200
        test_user.refresh_from_db()
        assert test_user.nickname == "新昵称"

    def test_update_invalid_status(self, client, test_user, admin_session):
        resp = client.put(
            f"/api/v1/admin/users/{test_user.id}/update",
            data=json.dumps({"status": "invalid_status"}),
            content_type="application/json",
            **_admin_auth(admin_session),
        )
        assert resp.status_code == 400

    def test_update_is_staff_not_bool(self, client, test_user, admin_session):
        resp = client.put(
            f"/api/v1/admin/users/{test_user.id}/update",
            data=json.dumps({"is_staff": "yes"}),
            content_type="application/json",
            **_admin_auth(admin_session),
        )
        assert resp.status_code == 400

    def test_update_is_active_not_bool(self, client, test_user, admin_session):
        resp = client.put(
            f"/api/v1/admin/users/{test_user.id}/update",
            data=json.dumps({"is_active": 1}),
            content_type="application/json",
            **_admin_auth(admin_session),
        )
        assert resp.status_code == 400

    def test_update_nickname_too_long(self, client, test_user, admin_session):
        resp = client.put(
            f"/api/v1/admin/users/{test_user.id}/update",
            data=json.dumps({"nickname": "A" * 65}),
            content_type="application/json",
            **_admin_auth(admin_session),
        )
        assert resp.status_code == 400

    def test_update_user_not_found(self, client, admin_session):
        resp = client.put(
            "/api/v1/admin/users/99999/update",
            data=json.dumps({"status": "active"}),
            content_type="application/json",
            **_admin_auth(admin_session),
        )
        assert resp.status_code == 404

    def test_update_invalid_json(self, client, test_user, admin_session):
        resp = client.put(
            f"/api/v1/admin/users/{test_user.id}/update",
            data="bad json",
            content_type="application/json",
            **_admin_auth(admin_session),
        )
        assert resp.status_code == 400

    def test_update_unauthorized(self, client, test_user):
        resp = client.put(
            f"/api/v1/admin/users/{test_user.id}/update",
            data=json.dumps({"status": "active"}),
            content_type="application/json",
        )
        assert resp.status_code == 401


# ========================================================================================
# GET /api/v1/admin/oauth-apps
# ========================================================================================


class TestAdminOAuthAppListView:

    def test_list_oauth_apps(self, client, admin_session, oauth2_app):
        resp = client.get("/api/v1/admin/oauth-apps", **_admin_auth(admin_session))
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert "data" in data
        assert len(data["data"]) >= 1

    def test_list_oauth_apps_empty(self, client, admin_session):
        resp = client.get("/api/v1/admin/oauth-apps", **_admin_auth(admin_session))
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert data["data"] == []

    def test_list_oauth_apps_unauthorized(self, client):
        resp = client.get("/api/v1/admin/oauth-apps")
        assert resp.status_code == 401


# ========================================================================================
# GET /api/v1/admin/stats
# ========================================================================================


class TestAdminStatsView:

    def test_stats_success(self, client, admin_session):
        resp = client.get("/api/v1/admin/stats", **_admin_auth(admin_session))
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert "data" in data
        assert "users_by_status" in data["data"]
        assert "users_by_day_last_30d" in data["data"]
        assert "oauth_apps_by_day_last_30d" in data["data"]
        assert "active_sessions_count" in data["data"]
        assert "active_admin_sessions_count" in data["data"]

    def test_stats_unauthorized(self, client):
        resp = client.get("/api/v1/admin/stats")
        assert resp.status_code == 401
