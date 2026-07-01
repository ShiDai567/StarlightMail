"""
admin 模块 — signals 管理员同步测试
"""

import pytest
from unittest.mock import patch, MagicMock

from apps.admin.models import AdminUser
from apps.admin.signals import sync_admin_users

pytestmark = pytest.mark.django_db


class TestSyncAdminUsers:

    @patch("apps.admin.signals.config")
    def test_creates_new_admin_from_yaml(self, mock_config):
        mock_config.get.return_value = [
            {"username": "newadmin", "password": "admin123", "nickname": "新管理员"},
        ]
        stats = sync_admin_users(force_password=True)
        assert stats["created"] == 1
        assert AdminUser.objects.filter(username="newadmin").exists()

    @patch("apps.admin.signals.config")
    def test_skips_existing_admin(self, mock_config, admin_user):
        mock_config.get.return_value = [
            {"username": admin_user.username, "password": "admin_test_password", "nickname": "测试管理员"},
        ]
        stats = sync_admin_users(force_password=True)
        assert stats["skipped"] == 1

    @patch("apps.admin.signals.config")
    def test_detects_orphaned_admins(self, mock_config, admin_user):
        admin_users_cfg = [
            {"username": "other_admin", "password": "pw123", "nickname": "其他"},
        ]
        mock_config.get.return_value = admin_users_cfg
        AdminUser.objects.create(username="other_admin", nickname="其他", is_active=True)
        other = AdminUser.objects.get(username="other_admin")
        other.set_password("pw123")
        other.save()
        stats = sync_admin_users(force_password=False)
        assert stats["orphaned"] >= 1

    @patch("apps.admin.signals.config")
    def test_syncs_password_when_changed(self, mock_config, admin_user):
        mock_config.get.return_value = [
            {"username": admin_user.username, "password": "completely_new_password", "nickname": "测试管理员"},
        ]
        stats = sync_admin_users(force_password=True)
        assert stats["password_synced"] == 1
        admin_user.refresh_from_db()
        assert admin_user.check_password("completely_new_password")

    @patch("apps.admin.signals.config")
    def test_no_sync_password_when_force_false(self, mock_config, admin_user):
        mock_config.get.return_value = [
            {"username": admin_user.username, "password": "different_password", "nickname": "测试管理员"},
        ]
        stats = sync_admin_users(force_password=False)
        assert stats["password_synced"] == 0

    @patch("apps.admin.signals.config")
    def test_empty_config_returns_zeroes(self, mock_config):
        mock_config.get.return_value = []
        stats = sync_admin_users(force_password=True)
        assert stats["created"] == 0

    @patch("apps.admin.signals.config")
    def test_invalid_entry_skipped(self, mock_config):
        mock_config.get.return_value = [
            {"username": "", "password": "", "nickname": ""},
        ]
        stats = sync_admin_users(force_password=True)
        assert stats["created"] == 0
