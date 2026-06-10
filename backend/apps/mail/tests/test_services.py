"""
mail 模块的单元测试 — 覆盖核心工具函数
"""

import pytest
from unittest.mock import MagicMock

from apps.accounts.crypto import encrypt
from apps.accounts.models import User
from apps.mail.models import MailFolder
from apps.mail.services import IMAPMailService

pytestmark = pytest.mark.django_db


# ---------------------------------------------------------------------------
# _ensure_default_folders
# ---------------------------------------------------------------------------

class TestEnsureDefaultFolders:
    """登录后必须预创建 5 个标准文件夹占位。"""

    def test_creates_five_default_folders(self):
        user = User.objects.create(
            email_address="u1@els.edu.rs",
            imap_password_encrypted=encrypt("pwd"),
            status=User.STATUS_PENDING,
        )
        IMAPMailService._ensure_default_folders(user)
        folders = list(
            MailFolder.objects.filter(user=user).order_by("kind")
        )
        assert len(folders) == 5
        kinds = {f.kind for f in folders}
        assert kinds == {
            MailFolder.KIND_INBOX,
            MailFolder.KIND_SENT,
            MailFolder.KIND_DRAFTS,
            MailFolder.KIND_JUNK,
            MailFolder.KIND_TRASH,
        }

    def test_is_idempotent(self):
        user = User.objects.create(
            email_address="u2@els.edu.rs",
            imap_password_encrypted=encrypt("pwd"),
        )
        IMAPMailService._ensure_default_folders(user)
        IMAPMailService._ensure_default_folders(user)
        assert MailFolder.objects.filter(user=user).count() == 5

    def test_default_folders_have_path_placeholder(self):
        user = User.objects.create(
            email_address="u3@els.edu.rs",
            imap_password_encrypted=encrypt("pwd"),
        )
        IMAPMailService._ensure_default_folders(user)
        inbox = MailFolder.objects.get(user=user, kind=MailFolder.KIND_INBOX)
        assert inbox.path == "INBOX"
        assert inbox.name == "收件箱"
        # 占位态：uid_validity=0，uid_next=1（等待 IMAP 探测回填）
        assert inbox.uid_validity == 0
        assert inbox.uid_next == 1


# ---------------------------------------------------------------------------
# _extract_uid_state
# ---------------------------------------------------------------------------

class TestExtractUidState:
    """imaplib untagged_responses 解析。"""

    def test_parses_from_ok_response(self):
        conn = MagicMock()
        conn.untagged_responses = {
            b"OK": [
                b"[UIDVALIDITY 12345] UIDs valid",
                b"[UIDNEXT 100] Predicted next UID",
            ],
        }
        uv, un = IMAPMailService._extract_uid_state(conn)
        assert uv == 12345
        assert un == 100

    def test_parses_from_top_level_keys(self):
        conn = MagicMock()
        conn.untagged_responses = {
            b"UIDVALIDITY": [b"54321"],
            b"UIDNEXT": [b"200"],
        }
        uv, un = IMAPMailService._extract_uid_state(conn)
        assert uv == 54321
        assert un == 200

    def test_returns_zero_one_when_missing(self):
        conn = MagicMock()
        conn.untagged_responses = {}
        uv, un = IMAPMailService._extract_uid_state(conn)
        assert uv == 0
        assert un == 1

    def test_handles_string_keys(self):
        conn = MagicMock()
        conn.untagged_responses = {
            "OK": ["[UIDVALIDITY 99999] foo", "[UIDNEXT 500] bar"],
        }
        uv, un = IMAPMailService._extract_uid_state(conn)
        assert uv == 99999
        assert un == 500
