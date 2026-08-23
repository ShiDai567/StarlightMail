"""
mail 模块 — views HTTP 视图测试
"""

import json
import pytest
from unittest.mock import patch, MagicMock

from django.utils import timezone

from apps.accounts.crypto import encrypt
from apps.accounts.models import User, UserSession
from apps.mail.models import Email, EmailContent, MailFolder, Attachment
from apps.mail.services import IMAPMailService

pytestmark = pytest.mark.django_db


def _auth(user_session):
    return {"HTTP_AUTHORIZATION": f"Bearer {user_session.id}"}


# ========================================================================================
# GET /api/v1/mail/folders
# ========================================================================================


class TestFolderListView:

    def test_list_folders(self, client, test_user, user_session, inbox_folder):
        resp = client.get("/api/v1/mail/folders", **_auth(user_session))
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert "folders" in data
        assert len(data["folders"]) >= 1

    def test_list_folders_unauthorized(self, client):
        resp = client.get("/api/v1/mail/folders")
        assert resp.status_code == 401


# ========================================================================================
# GET /api/v1/mail/folders/<id>/emails
# ========================================================================================


class TestFolderEmailListView:

    @patch.object(IMAPMailService, "list_mails")
    def test_list_emails(self, mock_list, client, test_user, user_session, inbox_folder, sample_inbox_mails):
        mock_list.return_value = (sample_inbox_mails, len(sample_inbox_mails), False)
        resp = client.get(
            f"/api/v1/mail/folders/{inbox_folder.id}/emails",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert "emails" in data
        assert "total" in data

    @patch.object(IMAPMailService, "list_mails")
    def test_list_emails_with_pagination(self, mock_list, client, user_session, inbox_folder, sample_inbox_mails):
        mock_list.return_value = (sample_inbox_mails[:2], len(sample_inbox_mails), True)
        resp = client.get(
            f"/api/v1/mail/folders/{inbox_folder.id}/emails?page=1&page_size=2",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert data["has_more"] is True

    def test_list_emails_invalid_page(self, client, user_session, inbox_folder):
        resp = client.get(
            f"/api/v1/mail/folders/{inbox_folder.id}/emails?page=abc",
            **_auth(user_session),
        )
        assert resp.status_code == 400

    def test_list_emails_unauthorized(self, client, inbox_folder):
        resp = client.get(f"/api/v1/mail/folders/{inbox_folder.id}/emails")
        assert resp.status_code == 401


# ========================================================================================
# GET /api/v1/mail/emails/<id>
# ========================================================================================


class TestEmailDetailView:

    @patch.object(IMAPMailService, "get_message_with_attachments")
    def test_email_detail(self, mock_get, client, test_user, user_session, sample_inbox_mails):
        email_obj = sample_inbox_mails[0]
        content = email_obj.content
        mock_get.return_value = (email_obj, content, [])
        resp = client.get(
            f"/api/v1/mail/emails/{email_obj.id}",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert data["id"] == email_obj.id

    @patch.object(IMAPMailService, "get_message_with_attachments")
    def test_email_not_found(self, mock_get, client, user_session):
        mock_get.return_value = (None, None, [])
        resp = client.get(
            "/api/v1/mail/emails/99999",
            **_auth(user_session),
        )
        assert resp.status_code == 404

    def test_email_detail_unauthorized(self, client, sample_inbox_mails):
        resp = client.get(f"/api/v1/mail/emails/{sample_inbox_mails[0].id}")
        assert resp.status_code == 401


# ========================================================================================
# GET /api/v1/mail/emails/<id>/content
# ========================================================================================


class TestEmailContentView:

    def test_email_content(self, client, test_user, user_session, sample_inbox_mails):
        email_obj = sample_inbox_mails[0]
        resp = client.get(
            f"/api/v1/mail/emails/{email_obj.id}/content",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert "body_html" in data or "body_text" in data

    def test_email_content_not_found(self, client, user_session):
        resp = client.get(
            "/api/v1/mail/emails/99999/content",
            **_auth(user_session),
        )
        assert resp.status_code == 404

    def test_email_content_unauthorized(self, client, sample_inbox_mails):
        resp = client.get(f"/api/v1/mail/emails/{sample_inbox_mails[0].id}/content")
        assert resp.status_code == 401


# ========================================================================================
# GET /api/v1/mail/emails/<id>/attachments/<aid>
# ========================================================================================


class TestAttachmentDownloadView:

    def test_attachment_download(self, client, test_user, user_session, sample_inbox_mails, settings, tmp_path):
        # 磁盘命中路径：MEDIA_ROOT 指向临时目录并写入真实文件
        settings.MEDIA_ROOT = str(tmp_path)
        target = tmp_path / "mail" / "1"
        target.mkdir(parents=True)
        (target / "test.pdf").write_bytes(b"%PDF-1.4 test-bytes")

        email_obj = sample_inbox_mails[0]
        att = Attachment.objects.create(
            email=email_obj,
            filename="test.pdf",
            content_type="application/pdf",
            file_size=1024,
            storage_path="mail/1/test.pdf",
        )
        resp = client.get(
            f"/api/v1/mail/emails/{email_obj.id}/attachments/{att.id}",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        # 磁盘命中走 FileResponse（流式）
        assert b"".join(resp.streaming_content) == b"%PDF-1.4 test-bytes"
        assert "attachment" in resp["Content-Disposition"]
        assert "test.pdf" in resp["Content-Disposition"]

    def test_attachment_imap_fallback(self, client, test_user, user_session, sample_inbox_mails, settings, tmp_path):
        # 磁盘未命中 → 回源 IMAP 兜底（mock 掉真实 IMAP 调用）
        settings.MEDIA_ROOT = str(tmp_path)
        email_obj = sample_inbox_mails[0]
        att = Attachment.objects.create(
            email=email_obj,
            filename="remote.zip",
            content_type="application/zip",
            file_size=8,
            storage_path=f"mail/{email_obj.user_id}/{email_obj.id}/fake-remote.zip",
        )
        with patch.object(
            IMAPMailService, "fetch_attachment", return_value=b"IMAPDATA"
        ) as mocked:
            resp = client.get(
                f"/api/v1/mail/emails/{email_obj.id}/attachments/{att.id}",
                **_auth(user_session),
            )
        assert mocked.called
        assert resp.status_code == 200
        assert resp.content == b"IMAPDATA"

    def test_attachment_not_found(self, client, user_session):
        resp = client.get(
            "/api/v1/mail/emails/99999/attachments/99999",
            **_auth(user_session),
        )
        assert resp.status_code == 404

    def test_attachment_unauthorized(self, client):
        resp = client.get("/api/v1/mail/emails/1/attachments/1")
        assert resp.status_code == 401


# ========================================================================================
# POST /api/v1/mail/send
# ========================================================================================


class TestSendMailView:

    @patch.object(IMAPMailService, "_append_to_sent", return_value=True)
    @patch("apps.mail.views.SMTPMailService.send_email")
    def test_send_success(self, mock_send, mock_append, client, user_session):
        mock_send.return_value = "<msg123@test>"
        resp = client.post(
            "/api/v1/mail/send",
            data=json.dumps({
                "to": "recipient@example.com",
                "subject": "Test Subject",
                "body": "<p>Hello</p>",
            }),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert data["ok"] is True

    def test_send_missing_to(self, client, user_session):
        resp = client.post(
            "/api/v1/mail/send",
            data=json.dumps({"subject": "s", "body": "b"}),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 400

    def test_send_missing_subject(self, client, user_session):
        resp = client.post(
            "/api/v1/mail/send",
            data=json.dumps({"to": "a@b.c", "body": "b"}),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 400

    def test_send_missing_body(self, client, user_session):
        resp = client.post(
            "/api/v1/mail/send",
            data=json.dumps({"to": "a@b.c", "subject": "s"}),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 400

    def test_send_invalid_json(self, client, user_session):
        resp = client.post(
            "/api/v1/mail/send",
            data="not json",
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 400

    def test_send_unauthorized(self, client):
        resp = client.post(
            "/api/v1/mail/send",
            data=json.dumps({"to": "a@b.c", "subject": "s", "body": "b"}),
            content_type="application/json",
        )
        assert resp.status_code == 401

    @patch("apps.mail.views.SMTPMailService.send_email")
    def test_send_smtp_failure(self, mock_send, client, user_session):
        mock_send.side_effect = Exception("SMTP error")
        resp = client.post(
            "/api/v1/mail/send",
            data=json.dumps({
                "to": "recipient@example.com",
                "subject": "Test",
                "body": "Body",
            }),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 500


# ========================================================================================
# POST /api/v1/mail/sync
# ========================================================================================


class TestSyncMailView:

    @patch.object(IMAPMailService, "sync_user")
    def test_sync_success(self, mock_sync, client, user_session):
        mock_sync.return_value = {"INBOX": 5, "Sent": 2}
        resp = client.post(
            "/api/v1/mail/sync",
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        data = json.loads(resp.content)
        assert data["ok"] is True
        assert data["synced_count"] == 7

    @patch.object(IMAPMailService, "sync_user")
    def test_sync_failure(self, mock_sync, client, user_session):
        mock_sync.side_effect = Exception("IMAP error")
        resp = client.post(
            "/api/v1/mail/sync",
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 500

    def test_sync_unauthorized(self, client):
        resp = client.post("/api/v1/mail/sync", content_type="application/json")
        assert resp.status_code == 401


# ========================================================================================
# POST /api/v1/mail/emails/<id>/read
# ========================================================================================


class TestEmailReadView:

    def test_mark_as_read(self, client, test_user, user_session, sample_inbox_mails):
        email_obj = sample_inbox_mails[1]
        assert email_obj.is_read is False
        resp = client.post(
            f"/api/v1/mail/emails/{email_obj.id}/read",
            data=json.dumps({"is_read": True}),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        email_obj.refresh_from_db()
        assert email_obj.is_read is True

    def test_mark_as_unread(self, client, test_user, user_session, sample_inbox_mails):
        email_obj = sample_inbox_mails[0]
        assert email_obj.is_read is True
        resp = client.post(
            f"/api/v1/mail/emails/{email_obj.id}/read",
            data=json.dumps({"is_read": False}),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        email_obj.refresh_from_db()
        assert email_obj.is_read is False

    def test_mark_read_default_true(self, client, test_user, user_session, sample_inbox_mails):
        email_obj = sample_inbox_mails[1]
        resp = client.post(
            f"/api/v1/mail/emails/{email_obj.id}/read",
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        email_obj.refresh_from_db()
        assert email_obj.is_read is True

    def test_mark_read_not_found(self, client, user_session):
        resp = client.post(
            "/api/v1/mail/emails/99999/read",
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 404

    def test_mark_read_unauthorized(self, client, sample_inbox_mails):
        resp = client.post(
            f"/api/v1/mail/emails/{sample_inbox_mails[0].id}/read",
            content_type="application/json",
        )
        assert resp.status_code == 401


# ========================================================================================
# POST /api/v1/mail/emails/<id>/flag
# ========================================================================================


class TestEmailFlagView:

    def test_flag_email(self, client, test_user, user_session, sample_inbox_mails):
        email_obj = sample_inbox_mails[0]
        assert email_obj.is_flagged is False
        resp = client.post(
            f"/api/v1/mail/emails/{email_obj.id}/flag",
            data=json.dumps({"flagged": True}),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        email_obj.refresh_from_db()
        assert email_obj.is_flagged is True

    def test_unflag_email(self, client, test_user, user_session, sample_inbox_mails):
        email_obj = sample_inbox_mails[0]
        email_obj.is_flagged = True
        email_obj.save(update_fields=["is_flagged"])
        resp = client.post(
            f"/api/v1/mail/emails/{email_obj.id}/flag",
            data=json.dumps({"flagged": False}),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        email_obj.refresh_from_db()
        assert email_obj.is_flagged is False

    def test_flag_not_found(self, client, user_session):
        resp = client.post(
            "/api/v1/mail/emails/99999/flag",
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 404

    def test_flag_unauthorized(self, client, sample_inbox_mails):
        resp = client.post(
            f"/api/v1/mail/emails/{sample_inbox_mails[0].id}/flag",
            content_type="application/json",
        )
        assert resp.status_code == 401


# ========================================================================================
# POST /api/v1/mail/emails/<id>/move
# ========================================================================================


class TestEmailMoveView:

    @patch.object(IMAPMailService, "move_email", return_value=True)
    def test_move_to_trash(self, mock_move, client, test_user, user_session, sample_inbox_mails):
        trash_folder = MailFolder.objects.create(
            user=test_user, path="Trash", name="已删除", kind=MailFolder.KIND_TRASH,
        )
        email_obj = sample_inbox_mails[0]
        resp = client.post(
            f"/api/v1/mail/emails/{email_obj.id}/move",
            data=json.dumps({"kind": "trash"}),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 200
        email_obj.refresh_from_db()
        assert email_obj.folder_id == trash_folder.id

    @patch.object(IMAPMailService, "move_email", return_value=False)
    def test_move_imap_failure(self, mock_move, client, test_user, user_session, sample_inbox_mails):
        MailFolder.objects.create(
            user=test_user, path="Trash", name="已删除", kind=MailFolder.KIND_TRASH,
        )
        email_obj = sample_inbox_mails[0]
        resp = client.post(
            f"/api/v1/mail/emails/{email_obj.id}/move",
            data=json.dumps({"kind": "trash"}),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 502

    def test_move_invalid_kind(self, client, user_session, sample_inbox_mails):
        email_obj = sample_inbox_mails[0]
        resp = client.post(
            f"/api/v1/mail/emails/{email_obj.id}/move",
            data=json.dumps({"kind": "invalid_kind"}),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 400

    def test_move_folder_not_found(self, client, test_user, user_session, sample_inbox_mails):
        email_obj = sample_inbox_mails[0]
        resp = client.post(
            f"/api/v1/mail/emails/{email_obj.id}/move",
            data=json.dumps({"kind": "archive"}),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 404

    def test_move_email_not_found(self, client, user_session):
        resp = client.post(
            "/api/v1/mail/emails/99999/move",
            data=json.dumps({"kind": "trash"}),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 404

    def test_move_invalid_json(self, client, user_session, sample_inbox_mails):
        email_obj = sample_inbox_mails[0]
        resp = client.post(
            f"/api/v1/mail/emails/{email_obj.id}/move",
            data="bad json",
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 400

    def test_move_unauthorized(self, client, sample_inbox_mails):
        resp = client.post(
            f"/api/v1/mail/emails/{sample_inbox_mails[0].id}/move",
            data=json.dumps({"kind": "trash"}),
            content_type="application/json",
        )
        assert resp.status_code == 401


# ========================================================================================
# POST /api/v1/mail/drafts
# ========================================================================================


class TestSaveDraftView:

    @patch.object(IMAPMailService, "save_draft", return_value=True)
    def test_save_draft_success(self, mock_draft, client, user_session):
        resp = client.post(
            "/api/v1/mail/drafts",
            data=json.dumps({
                "to": "a@b.c",
                "subject": "Draft",
                "body": "Draft body",
            }),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 200

    @patch.object(IMAPMailService, "save_draft", return_value=False)
    def test_save_draft_failure(self, mock_draft, client, user_session):
        resp = client.post(
            "/api/v1/mail/drafts",
            data=json.dumps({
                "to": "a@b.c",
                "subject": "Draft",
                "body": "Draft body",
            }),
            content_type="application/json",
            **_auth(user_session),
        )
        assert resp.status_code == 500

    def test_save_draft_unauthorized(self, client):
        resp = client.post(
            "/api/v1/mail/drafts",
            data=json.dumps({"to": "a@b.c", "subject": "Draft", "body": "Body"}),
            content_type="application/json",
        )
        assert resp.status_code == 401
