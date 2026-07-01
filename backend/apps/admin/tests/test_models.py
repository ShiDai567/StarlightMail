"""
admin 模块 — 模型层单元测试
"""

import pytest
from django.contrib.auth.hashers import make_password

from apps.admin.models import AdminUser, AdminSession

pytestmark = pytest.mark.django_db


class TestAdminUserModel:

    def test_str(self):
        a = AdminUser(username="root")
        assert str(a) == "root"

    def test_set_and_check_password(self):
        a = AdminUser(username="root")
        a.set_password("secret123")
        assert a.check_password("secret123") is True
        assert a.check_password("wrong") is False

    def test_is_authenticated(self):
        a = AdminUser(username="root")
        assert a.is_authenticated is True

    def test_is_anonymous(self):
        a = AdminUser(username="root")
        assert a.is_anonymous is False

    def test_default_is_active(self):
        a = AdminUser(username="root")
        assert a.is_active is True


class TestAdminSessionModel:

    def test_str(self, admin_user):
        s = AdminSession.objects.create(
            admin_user=admin_user,
            username=admin_user.username,
            expires_at=admin_user.created_at,
        )
        assert admin_user.username in str(s)

    def test_is_expired_false(self, admin_user):
        import datetime
        from django.utils import timezone
        s = AdminSession.objects.create(
            admin_user=admin_user,
            username=admin_user.username,
            expires_at=timezone.now() + datetime.timedelta(hours=1),
        )
        assert s.is_expired is False

    def test_is_expired_true(self, expired_admin_session):
        assert expired_admin_session.is_expired is True

    def test_touch_extends_expiry(self, admin_session):
        original_expiry = admin_session.expires_at
        admin_session.touch()
        admin_session.refresh_from_db()
        assert admin_session.expires_at > original_expiry
