"""
accounts 模块 — views HTTP 视图测试
"""

import json
import datetime

import pytest
from unittest.mock import patch
from django.contrib.auth.hashers import make_password, check_password
from django.utils import timezone

from apps.accounts.crypto import encrypt
from apps.accounts.models import User, UserSession, ActivationToken

pytestmark = pytest.mark.django_db


def _auth(user_session):
    return {"HTTP_AUTHORIZATION": f"Bearer {user_session.id}"}


# ========================================================================================
# POST /api/v1/auth/login
# ========================================================================================


class TestLoginView:

    @patch("apps.accounts.views.login_with_imap_credentials")
    def test_login_active_user(self, mock_login, client, test_user):
        from apps.accounts.services import LoginOutcome
        session = UserSession.objects.create(
            user=test_user,
            email=test_user.email_address,
            imap_password_encrypted=encrypt("p"),
            expires_at=timezone.now() + timezone.timedelta(hours=24),
        )
        mock_login.return_value = LoginOutcome(
            user=test_user, session=session, status="active"
        )
        resp = client.post(
            "/api/v1/auth/login",
            data=json.dumps({"email": "test@example.com", "password": "testpassword"}),
            content_type="application/json",
        )
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert data["status"] == "active"
        assert "access_token" in data

    @patch("apps.accounts.views.login_with_imap_credentials")
    def test_login_pending_user(self, mock_login, client, pending_user):
        from apps.accounts.services import LoginOutcome
        session = UserSession.objects.create(
            user=pending_user,
            email=pending_user.email_address,
            imap_password_encrypted=encrypt("p"),
            expires_at=timezone.now() + timezone.timedelta(hours=24),
        )
        mock_login.return_value = LoginOutcome(
            user=pending_user, session=session, status="pending",
            activation_token="raw-token-123",
        )
        resp = client.post(
            "/api/v1/auth/login",
            data=json.dumps({"email": "pending@example.com", "password": "pw"}),
            content_type="application/json",
        )
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert data["status"] == "pending"
        assert data["activation_token"] == "raw-token-123"

    def test_login_missing_email(self, client):
        resp = client.post(
            "/api/v1/auth/login",
            data=json.dumps({"password": "pw"}),
            content_type="application/json",
        )
        assert resp.status_code == 400

    def test_login_missing_password(self, client):
        resp = client.post(
            "/api/v1/auth/login",
            data=json.dumps({"email": "a@b.c"}),
            content_type="application/json",
        )
        assert resp.status_code == 400

    def test_login_invalid_email_format(self, client):
        resp = client.post(
            "/api/v1/auth/login",
            data=json.dumps({"email": "no-at-sign", "password": "x"}),
            content_type="application/json",
        )
        assert resp.status_code == 400

    def test_login_invalid_json(self, client):
        resp = client.post(
            "/api/v1/auth/login",
            data="not json",
            content_type="application/json",
        )
        assert resp.status_code == 400

    @patch("apps.accounts.views.login_with_imap_credentials")
    def test_login_invalid_credentials(self, mock_login, client):
        from apps.accounts.services import InvalidCredentials
        mock_login.side_effect = InvalidCredentials("authentication_failed", "wrong")
        resp = client.post(
            "/api/v1/auth/login",
            data=json.dumps({"email": "u@e.c", "password": "wrong"}),
            content_type="application/json",
        )
        assert resp.status_code == 401

    @patch("apps.accounts.views.login_with_imap_credentials")
    def test_login_disabled_account(self, mock_login, client):
        from apps.accounts.services import AccountDisabled
        mock_login.side_effect = AccountDisabled("account_disabled", "disabled")
        resp = client.post(
            "/api/v1/auth/login",
            data=json.dumps({"email": "u@e.c", "password": "x"}),
            content_type="application/json",
        )
        assert resp.status_code == 403


# ========================================================================================
# POST /api/v1/auth/activate
# ========================================================================================


class TestActivateView:

    def test_activate_with_valid_token(self, client, pending_user, activation_token):
        resp = client.post(
            "/api/v1/auth/activate",
            data=json.dumps({
                "activation_token": activation_token,
                "new_password": "strong_pass_123",
            }),
            content_type="application/json",
        )
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert data["status"] == "active"
        assert "access_token" in data

    def test_activate_missing_token(self, client):
        resp = client.post(
            "/api/v1/auth/activate",
            data=json.dumps({"new_password": "strong_pass_123"}),
            content_type="application/json",
        )
        assert resp.status_code == 400

    def test_activate_missing_password(self, client, activation_token):
        resp = client.post(
            "/api/v1/auth/activate",
            data=json.dumps({"activation_token": activation_token}),
            content_type="application/json",
        )
        assert resp.status_code == 400

    def test_activate_weak_password(self, client, pending_user, activation_token):
        resp = client.post(
            "/api/v1/auth/activate",
            data=json.dumps({
                "activation_token": activation_token,
                "new_password": "1234567",
            }),
            content_type="application/json",
        )
        assert resp.status_code == 400

    def test_activate_invalid_token(self, client):
        resp = client.post(
            "/api/v1/auth/activate",
            data=json.dumps({
                "activation_token": "bogus-token",
                "new_password": "strong_pass_123",
            }),
            content_type="application/json",
        )
        assert resp.status_code == 401

    def test_activate_invalid_json(self, client):
        resp = client.post(
            "/api/v1/auth/activate",
            data="not json",
            content_type="application/json",
        )
        assert resp.status_code == 400


# ========================================================================================
# POST /api/v1/auth/logout
# ========================================================================================


class TestLogoutView:

    def test_logout_success(self, client, user_session):
        resp = client.post(
            "/api/v1/auth/logout",
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {user_session.id}",
        )
        assert resp.status_code == 200

    def test_logout_no_token(self, client):
        resp = client.post("/api/v1/auth/logout", content_type="application/json")
        assert resp.status_code == 401

    def test_logout_wrong_prefix(self, client):
        resp = client.post(
            "/api/v1/auth/logout",
            content_type="application/json",
            HTTP_AUTHORIZATION="Basic sometoken",
        )
        assert resp.status_code == 401


# ========================================================================================
# GET /api/v1/auth/me
# ========================================================================================


class TestMeView:

    def test_me_success(self, client, test_user, user_session):
        resp = client.get(
            "/api/v1/auth/me",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert data["email"] == test_user.email_address
        assert data["status"] == test_user.status

    def test_me_unauthorized(self, client):
        resp = client.get("/api/v1/auth/me")
        assert resp.status_code == 401

    def test_me_expired_session(self, client, expired_session):
        resp = client.get(
            "/api/v1/auth/me",
            HTTP_AUTHORIZATION=f"Bearer {expired_session.id}",
        )
        assert resp.status_code == 401


# ========================================================================================
# GET / PUT /api/v1/auth/profile
# ========================================================================================


class TestProfileView:

    def test_get_profile(self, client, test_user, user_session):
        resp = client.get("/api/v1/auth/profile", **_auth(user_session))
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert data["email"] == test_user.email_address

    def test_get_profile_unauthorized(self, client):
        resp = client.get("/api/v1/auth/profile")
        assert resp.status_code == 401

    def test_update_nickname(self, client, test_user, user_session):
        resp = client.put(
            "/api/v1/auth/profile",
            data=json.dumps({"nickname": "星夜"}),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert data["nickname"] == "星夜"

    def test_update_nickname_too_long(self, client, test_user, user_session):
        resp = client.put(
            "/api/v1/auth/profile",
            data=json.dumps({"nickname": "A" * 65}),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 400

    def test_update_profile_unauthorized(self, client):
        resp = client.put(
            "/api/v1/auth/profile",
            data=json.dumps({"nickname": "x"}),
            content_type="application/json",
        )
        assert resp.status_code == 401

    def test_update_profile_invalid_json(self, client, test_user, user_session):
        resp = client.put(
            "/api/v1/auth/profile",
            data="bad json",
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 400


# ========================================================================================
# POST /api/v1/auth/password
# ========================================================================================


class TestPasswordView:

    def test_change_password_success(self, client, test_user, user_session):
        resp = client.post(
            "/api/v1/auth/password",
            data=json.dumps({
                "old_password": "testpassword",
                "new_password": "newpassword123",
            }),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        test_user.refresh_from_db()
        assert check_password("newpassword123", test_user.webmail_password_hash)

    def test_change_password_wrong_old(self, client, test_user, user_session):
        resp = client.post(
            "/api/v1/auth/password",
            data=json.dumps({
                "old_password": "wrong_old",
                "new_password": "newpassword123",
            }),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 400

    def test_change_password_missing_fields(self, client, test_user, user_session):
        resp = client.post(
            "/api/v1/auth/password",
            data=json.dumps({"old_password": "testpassword"}),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 400

    def test_change_password_too_short(self, client, test_user, user_session):
        resp = client.post(
            "/api/v1/auth/password",
            data=json.dumps({
                "old_password": "testpassword",
                "new_password": "1234567",
            }),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 400

    def test_change_password_no_existing_password(self, client, pending_user):
        s = UserSession.objects.create(
            user=pending_user,
            email=pending_user.email_address,
            imap_password_encrypted=encrypt("p"),
            expires_at=timezone.now() + timezone.timedelta(hours=24),
        )
        resp = client.post(
            "/api/v1/auth/password",
            data=json.dumps({
                "old_password": "whatever",
                "new_password": "newpassword123",
            }),
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {s.id}",
        )
        assert resp.status_code == 400

    def test_change_password_unauthorized(self, client):
        resp = client.post(
            "/api/v1/auth/password",
            data=json.dumps({"old_password": "a", "new_password": "b"}),
            content_type="application/json",
        )
        assert resp.status_code == 401

