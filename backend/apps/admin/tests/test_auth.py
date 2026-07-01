"""
admin 模块 — auth 鉴权辅助测试
"""

import pytest
import datetime

from django.utils import timezone

from apps.admin.auth import _resolve_admin_session, require_staff
from apps.admin.models import AdminUser, AdminSession

pytestmark = pytest.mark.django_db


class TestResolveAdminSession:

    def test_valid_session(self, admin_user, admin_session):
        result = _resolve_admin_session(f"Bearer {admin_session.id}")
        assert result is not None
        assert result.username == admin_user.username

    def test_missing_header(self):
        assert _resolve_admin_session("") is None

    def test_wrong_prefix(self):
        assert _resolve_admin_session("Basic abc") is None

    def test_invalid_token(self):
        assert _resolve_admin_session("Bearer 00000000-0000-0000-0000-000000000000") is None

    def test_expired_session(self, admin_user):
        s = AdminSession.objects.create(
            admin_user=admin_user,
            username=admin_user.username,
            expires_at=timezone.now() - datetime.timedelta(hours=1),
        )
        assert _resolve_admin_session(f"Bearer {s.id}") is None

    def test_disabled_admin_user(self, disabled_admin_user):
        s = AdminSession.objects.create(
            admin_user=disabled_admin_user,
            username=disabled_admin_user.username,
            expires_at=timezone.now() + datetime.timedelta(hours=24),
        )
        assert _resolve_admin_session(f"Bearer {s.id}") is None


class TestRequireStaff:

    def test_returns_admin_user_on_success(self, admin_session):
        from django.test import RequestFactory
        req = RequestFactory().get("/", HTTP_AUTHORIZATION=f"Bearer {admin_session.id}")
        user, err = require_staff(req)
        assert user is not None
        assert err is None

    def test_returns_error_on_failure(self):
        from django.test import RequestFactory
        from django.http import JsonResponse
        req = RequestFactory().get("/")
        user, err = require_staff(req)
        assert user is None
        assert err is not None
        assert err.status_code == 401
