"""
accounts 模块 — services 业务层测试
"""

import datetime
import json

import pytest
from unittest.mock import patch, MagicMock
from django.contrib.auth.hashers import make_password, check_password
from django.utils import timezone

from apps.accounts.crypto import encrypt, decrypt
from apps.accounts.models import User, UserSession, ActivationToken
from apps.accounts.services import (
    InvalidCredentials,
    AccountDisabled,
    InvalidActivationToken,
    WeakPassword,
    activate_user,
    login_with_imap_credentials,
    logout_session,
    resolve_bearer_token,
    ResolvedSession,
)

pytestmark = pytest.mark.django_db


class TestLoginWithIMAPCredentials:
    """login_with_imap_credentials 主流程测试"""

    @patch("apps.accounts.services.IMAPConnectionPool.get_connection")
    @patch("apps.accounts.services.IMAPConnectionPool.close_connection")
    @patch("apps.accounts.services.IMAPMailService.bootstrap_for_user")
    def test_first_time_login_creates_pending_user(self, mock_bootstrap, mock_close, mock_get_conn):
        mock_conn = MagicMock()
        mock_get_conn.return_value = mock_conn
        mock_conn.logout.return_value = None

        outcome = login_with_imap_credentials("newuser@els.edu.rs", "password123")
        assert outcome.status == "pending"
        assert outcome.user.status == User.STATUS_PENDING
        assert outcome.activation_token is not None
        assert User.objects.filter(email_address="newuser@els.edu.rs").exists()

    @patch("apps.accounts.services.IMAPConnectionPool.get_connection")
    @patch("apps.accounts.services.IMAPConnectionPool.close_connection")
    @patch("apps.accounts.services.IMAPMailService.bootstrap_for_user")
    def test_active_user_login_returns_session(self, mock_bootstrap, mock_close, mock_get_conn):
        mock_conn = MagicMock()
        mock_get_conn.return_value = mock_conn
        mock_conn.logout.return_value = None

        user = User.objects.create(
            email_address="active@els.edu.rs",
            imap_password_encrypted=encrypt("password123"),
            webmail_password_hash=make_password("different-web-password"),
            status=User.STATUS_ACTIVE,
            is_active=True,
        )

        outcome = login_with_imap_credentials("active@els.edu.rs", "different-web-password")
        assert outcome.status == "active"
        assert outcome.session is not None
        assert outcome.activation_token is None
        mock_get_conn.assert_not_called()
        assert outcome.session.imap_password_encrypted == user.imap_password_encrypted

    @patch("apps.accounts.services.IMAPConnectionPool.get_connection")
    def test_disabled_user_login_raises(self, mock_get_conn):
        mock_conn = MagicMock()
        mock_get_conn.return_value = mock_conn
        mock_conn.logout.return_value = None

        User.objects.create(
            email_address="disabled@els.edu.rs",
            imap_password_encrypted=encrypt("pwd"),
            webmail_password_hash=make_password("pwd"),
            status=User.STATUS_DISABLED,
            is_active=True,
        )
        with pytest.raises(AccountDisabled):
            login_with_imap_credentials("disabled@els.edu.rs", "pwd")

    @patch("apps.accounts.services.IMAPConnectionPool.get_connection")
    def test_imap_failure_raises_invalid_credentials(self, mock_get_conn):
        mock_get_conn.side_effect = Exception("Connection refused")
        with pytest.raises(InvalidCredentials):
            login_with_imap_credentials("user@els.edu.rs", "wrong")

    def test_invalid_email_raises(self):
        with pytest.raises(InvalidCredentials):
            login_with_imap_credentials("no-at-sign", "pwd")

    def test_empty_email_raises(self):
        with pytest.raises(InvalidCredentials):
            login_with_imap_credentials("", "pwd")

    @patch("apps.accounts.services.IMAPConnectionPool.get_connection")
    @patch("apps.accounts.services.IMAPConnectionPool.close_connection")
    @patch("apps.accounts.services.IMAPMailService.bootstrap_for_user")
    def test_inactive_user_raises_account_disabled(self, mock_bootstrap, mock_close, mock_get_conn):
        mock_conn = MagicMock()
        mock_get_conn.return_value = mock_conn
        mock_conn.logout.return_value = None

        User.objects.create(
            email_address="inactive@els.edu.rs",
            imap_password_encrypted=encrypt("pwd"),
            status=User.STATUS_ACTIVE,
            is_active=False,
        )
        with pytest.raises(AccountDisabled):
            login_with_imap_credentials("inactive@els.edu.rs", "pwd")

    @patch("apps.accounts.services.IMAPConnectionPool.get_connection")
    @patch("apps.accounts.services.IMAPConnectionPool.close_connection")
    @patch("apps.accounts.services.IMAPMailService.bootstrap_for_user")
    def test_session_created_on_login(self, mock_bootstrap, mock_close, mock_get_conn):
        mock_conn = MagicMock()
        mock_get_conn.return_value = mock_conn
        mock_conn.logout.return_value = None

        outcome = login_with_imap_credentials("sess@els.edu.rs", "pw")
        assert UserSession.objects.filter(user=outcome.user).exists()

    @patch("apps.accounts.services.IMAPConnectionPool.get_connection")
    @patch("apps.accounts.services.IMAPConnectionPool.close_connection")
    @patch("apps.accounts.services.IMAPMailService.bootstrap_for_user")
    def test_email_normalized_to_lowercase(self, mock_bootstrap, mock_close, mock_get_conn):
        mock_conn = MagicMock()
        mock_get_conn.return_value = mock_conn
        mock_conn.logout.return_value = None

        outcome = login_with_imap_credentials("UPPER@ELS.EDU.RS", "pw")
        assert outcome.user.email_address == "upper@els.edu.rs"


class TestActivateUser:
    """activate_user 激活流程测试"""

    def test_activate_with_valid_token(self, pending_user):
        raw, _ = ActivationToken.issue(pending_user, ttl_seconds=600)
        user, session = activate_user(raw, "new_password_123")
        user.refresh_from_db()
        assert user.status == User.STATUS_ACTIVE
        assert user.webmail_password_hash is not None
        assert session is not None
        assert check_password("new_password_123", user.webmail_password_hash)

    def test_activate_with_weak_password(self, pending_user):
        raw, _ = ActivationToken.issue(pending_user, ttl_seconds=600)
        with pytest.raises(WeakPassword):
            activate_user(raw, "1234567")

    def test_activate_with_empty_password(self, pending_user):
        raw, _ = ActivationToken.issue(pending_user, ttl_seconds=600)
        with pytest.raises(WeakPassword):
            activate_user(raw, "")

    def test_activate_with_invalid_token(self, pending_user):
        with pytest.raises(InvalidActivationToken):
            activate_user("nonexistent-token", "valid_password_8")

    def test_activate_with_expired_token(self, pending_user):
        raw, _ = ActivationToken.issue(pending_user, ttl_seconds=-1)
        with pytest.raises(InvalidActivationToken):
            activate_user(raw, "valid_password_8")

    def test_activate_twice_with_same_token(self, pending_user):
        raw, _ = ActivationToken.issue(pending_user, ttl_seconds=600)
        activate_user(raw, "valid_password_8")
        with pytest.raises(InvalidActivationToken):
            activate_user(raw, "another_password_8")

    def test_activate_already_active_user(self, test_user):
        raw, _ = ActivationToken.issue(test_user, ttl_seconds=600)
        with pytest.raises(InvalidActivationToken):
            activate_user(raw, "another_password_8")


class TestResolveBearerToken:
    """resolve_bearer_token 会话解析测试"""

    def test_resolve_valid_session(self, user_session):
        result = resolve_bearer_token(f"Bearer {user_session.id}")
        assert result is not None
        assert result.user.email_address == user_session.email

    def test_resolve_missing_header(self):
        assert resolve_bearer_token("") is None

    def test_resolve_wrong_prefix(self):
        assert resolve_bearer_token("Basic abc") is None

    def test_resolve_invalid_token(self):
        assert resolve_bearer_token("Bearer 00000000-0000-0000-0000-000000000000") is None

    def test_resolve_expired_session(self, expired_session):
        assert resolve_bearer_token(f"Bearer {expired_session.id}") is None

    def test_resolve_disabled_user_session(self, test_user):
        test_user.status = User.STATUS_DISABLED
        test_user.save(update_fields=["status"])
        s = UserSession.objects.create(
            user=test_user,
            email=test_user.email_address,
            imap_password_encrypted=encrypt("p"),
            expires_at=timezone.now() + datetime.timedelta(hours=24),
        )
        assert resolve_bearer_token(f"Bearer {s.id}") is None

    def test_resolve_inactive_user_session(self, test_user):
        test_user.is_active = False
        test_user.save(update_fields=["is_active"])
        s = UserSession.objects.create(
            user=test_user,
            email=test_user.email_address,
            imap_password_encrypted=encrypt("p"),
            expires_at=timezone.now() + datetime.timedelta(hours=24),
        )
        assert resolve_bearer_token(f"Bearer {s.id}") is None

    def test_resolve_returns_imap_password(self, user_session):
        result = resolve_bearer_token(f"Bearer {user_session.id}")
        assert result.imap_password is not None


class TestLogoutSession:
    """logout_session 撤销会话测试"""

    def test_logout_valid_session(self, user_session):
        assert logout_session(str(user_session.id)) is True
        assert not UserSession.objects.filter(id=user_session.id).exists()

    def test_logout_invalid_token(self):
        assert logout_session("00000000-0000-0000-0000-000000000000") is False

    def test_logout_empty_token(self):
        assert logout_session("") is False
