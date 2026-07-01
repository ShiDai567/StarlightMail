"""
accounts 模块 — 模型层单元测试
"""

import pytest
from django.contrib.auth.hashers import make_password

from apps.accounts.crypto import encrypt
from apps.accounts.models import User, UserSession, ActivationToken

pytestmark = pytest.mark.django_db


class TestUserModel:
    """User 模型业务方法与属性测试"""

    def test_str_representation(self):
        u = User.objects.create(
            email_address="hello@example.com",
            imap_password_encrypted=encrypt("p"),
            status=User.STATUS_PENDING,
        )
        assert str(u) == "hello@example.com"

    def test_email_property_compat(self):
        u = User.objects.create(
            email_address="compat@example.com",
            imap_password_encrypted=encrypt("p"),
        )
        assert u.email == "compat@example.com"
        u.email = "new@example.com"
        assert u.email_address == "new@example.com"

    def test_username_property(self):
        u = User.objects.create(
            email_address="local@domain.com",
            imap_password_encrypted=encrypt("p"),
        )
        assert u.username == "local"

    def test_display_name_with_nickname(self):
        u = User(email_address="a@b.c", nickname="星夜")
        assert u.display_name == "星夜"

    def test_display_name_without_nickname(self):
        u = User(email_address="a@b.c", nickname="")
        assert u.display_name == "a@b.c"

    def test_avatar_url_empty_when_no_avatar(self):
        u = User(email_address="a@b.c")
        assert u.avatar_url == ""

    def test_is_anonymous_is_false(self):
        u = User(email_address="a@b.c")
        assert u.is_anonymous is False

    def test_is_authenticated_is_true(self):
        u = User(email_address="a@b.c")
        assert u.is_authenticated is True

    def test_is_pending_property(self):
        u = User(email_address="a@b.c", status=User.STATUS_PENDING)
        assert u.is_pending is True

    def test_is_pending_false_when_active(self):
        u = User(email_address="a@b.c", status=User.STATUS_ACTIVE)
        assert u.is_pending is False

    def test_is_activated_true(self):
        u = User(
            email_address="a@b.c",
            status=User.STATUS_ACTIVE,
            webmail_password_hash=make_password("pwd"),
        )
        assert u.is_activated is True

    def test_is_activated_false_when_pending(self):
        u = User(email_address="a@b.c", status=User.STATUS_PENDING)
        assert u.is_activated is False

    def test_is_activated_false_when_no_password(self):
        u = User(email_address="a@b.c", status=User.STATUS_ACTIVE, webmail_password_hash=None)
        assert u.is_activated is False

    def test_mark_active(self):
        u = User.objects.create(
            email_address="mark@test.com",
            imap_password_encrypted=encrypt("p"),
            status=User.STATUS_PENDING,
        )
        u.mark_active(make_password("new_pwd"))
        u.refresh_from_db()
        assert u.status == User.STATUS_ACTIVE
        assert u.webmail_password_hash is not None

    def test_natural_key(self):
        u = User(email_address="nk@test.com")
        assert u.natural_key() == ("nk@test.com",)


class TestUserSessionModel:

    def test_str_representation(self, test_user):
        s = UserSession.objects.create(
            user=test_user,
            email=test_user.email_address,
            imap_password_encrypted=encrypt("p"),
            expires_at=test_user.created_at,
            ip_address="127.0.0.1",
        )
        assert test_user.email_address in str(s)

    def test_is_expired_false(self, test_user):
        import datetime
        from django.utils import timezone
        s = UserSession.objects.create(
            user=test_user,
            email=test_user.email_address,
            imap_password_encrypted=encrypt("p"),
            expires_at=timezone.now() + datetime.timedelta(hours=1),
        )
        assert s.is_expired is False

    def test_is_expired_true(self, expired_session):
        assert expired_session.is_expired is True

    def test_password_encrypted_compat_kwarg(self, test_user):
        import datetime
        from django.utils import timezone
        enc_val = encrypt("compat-pwd")
        s = UserSession(
            user=test_user,
            email=test_user.email_address,
            password_encrypted=enc_val,
            expires_at=timezone.now() + datetime.timedelta(hours=1),
        )
        assert s.imap_password_encrypted == enc_val


class TestActivationTokenModel:

    def test_issue_returns_raw_and_record(self, pending_user):
        raw, record = ActivationToken.issue(pending_user, ttl_seconds=600)
        assert raw
        assert record.pk is not None
        assert record.user_id == pending_user.id

    def test_consume_valid_token(self, pending_user):
        raw, _ = ActivationToken.issue(pending_user, ttl_seconds=600)
        record = ActivationToken.consume(raw)
        assert record is not None
        assert record.used_at is not None

    def test_consume_twice_fails(self, pending_user):
        raw, _ = ActivationToken.issue(pending_user, ttl_seconds=600)
        ActivationToken.consume(raw)
        assert ActivationToken.consume(raw) is None

    def test_consume_expired_token(self, pending_user):
        raw, _ = ActivationToken.issue(pending_user, ttl_seconds=-1)
        assert ActivationToken.consume(raw) is None

    def test_consume_nonexistent_token(self):
        assert ActivationToken.consume("nonexistent-token-value") is None

    def test_consume_empty_string(self):
        assert ActivationToken.consume("") is None

    def test_consume_wrong_status(self, test_user):
        raw, _ = ActivationToken.issue(test_user, ttl_seconds=600)
        assert ActivationToken.consume(raw) is None

    def test_hash_value(self):
        h = ActivationToken.hash_value("hello")
        assert len(h) == 64

    def test_constant_time_eq(self):
        assert ActivationToken.constant_time_eq("a", "a") is True
        assert ActivationToken.constant_time_eq("a", "b") is False
