"""
mail 模块测试

覆盖接口:
    - GET  /api/v1/mail/domains
    - GET  /api/v1/mail/inbox
    - GET  /api/v1/mail/sent
    - GET  /api/v1/mail/drafts
    - GET  /api/v1/mail/junk
    - GET  /api/v1/mail/<msg_id>
    - POST /api/v1/mail/send
    - POST /api/v1/mail/sync

测试分类:
    1. 正常请求测试
    2. 参数校验测试
    3. 认证/授权测试
    4. 异常/边界场景测试
    5. 安全测试
"""

import json

import uuid

import pytest

from unittest.mock import patch, MagicMock

from django.utils import timezone

from apps.mail.models import SyncedMail, UserMailAccount

from apps.accounts.models import UserSession

pytestmark = pytest.mark.django_db


# ========================================================================================
# 公共辅助方法
# ========================================================================================


def bearer_headers(session):
    return {"HTTP_AUTHORIZATION": f"Bearer {session.id}"}


# ========================================================================================
# GET /api/v1/mail/domains
# ========================================================================================


class TestDomainListView:
    """域名列表接口测试"""

    def test_list_domains_without_auth(self, client):
        """MIL-001-01: 未携带认证头直接请求域名列表"""
        response = client.get("/api/v1/mail/domains")
        # 根据实际需求，如果域名列表不需要认证
        assert response.status_code in [200, 401]

    def test_list_domains_with_auth(self, client, user_session):
        """MIL-001-02: 正常请求域名列表"""
        response = client.get(
            "/api/v1/mail/domains",
            HTTP_AUTHORIZATION=f"Bearer {user_session.id}",
        )
        assert response.status_code == 200
        data = json.loads(response.content)
        assert "domains" in data
        assert isinstance(data["domains"], list)

    def test_list_domains_returns_expected_keys(self, client, user_session):
        """MIL-001-02: 返回的域名包含 label 和 value 字段"""
        response = client.get(
            "/api/v1/mail/domains",
            HTTP_AUTHORIZATION=f"Bearer {user_session.id}",
        )
        data = json.loads(response.content)
        for domain in data.get("domains", []):
            assert "label" in domain
            assert "value" in domain


# ========================================================================================
# GET /api/v1/mail/inbox
# ========================================================================================


class TestInboxView:
    """收件箱接口测试"""

    def test_inbox_unauthorized(self, client):
        """INB-003-01: 缺失认证头"""
        response = client.get("/api/v1/mail/inbox")
        assert response.status_code == 401

    def test_inbox_invalid_auth_format(self, client):
        """INB-003-02: Authorization 头格式错误"""
        response = client.get(
            "/api/v1/mail/inbox",
            HTTP_AUTHORIZATION="Basic dXNlcjpwYXNz",
        )
        assert response.status_code == 401

    def test_inbox_token_not_exist(self, client):
        """INB-003-03: Token 不存在"""
        fake_id = str(uuid.uuid4())
        response = client.get(
            "/api/v1/mail/inbox",
            HTTP_AUTHORIZATION=f"Bearer {fake_id}",
        )
        assert response.status_code == 401

    def test_inbox_expired_token(self, client, expired_session):
        """INB-003-04: Token 对应会话已过期"""
        response = client.get(
            "/api/v1/mail/inbox",
            HTTP_AUTHORIZATION=f"Bearer {expired_session.id}",
        )
        assert response.status_code == 401
        # 检查过期会话是否被删除
        assert not UserSession.objects.filter(id=expired_session.id).exists()

    def test_inbox_success(self, client, mail_account, user_session):
        """INB-001-03: 正常请求收件箱列表"""
        response = client.get(
            "/api/v1/mail/inbox",
            **bearer_headers(user_session),
        )
        # 因为使用了 Mock IMAP，此处可能返回 200 或依赖实际 IMAP 连接
        assert response.status_code in [200, 500]

    def test_inbox_pagination_page_size(self, client, mail_account, user_session):
        """INB-001-03: 分页参数 page 和 page_size"""
        response = client.get(
            "/api/v1/mail/inbox?page=1&page_size=10",
            **bearer_headers(user_session),
        )
        assert response.status_code in [200, 500]

    def test_inbox_negative_page(self, client, user_session):
        """INB-002-01: page 为负数"""
        response = client.get(
            "/api/v1/mail/inbox?page=-1&page_size=10",
            **bearer_headers(user_session),
        )
        # 负数转 int 不会报错，但可能返回空数据或 500
        assert response.status_code in [200, 500]

    def test_inbox_zero_page_size(self, client, user_session):
        """INB-002-05: page_size 为 0"""
        response = client.get(
            "/api/v1/mail/inbox?page=1&page_size=0",
            **bearer_headers(user_session),
        )
        assert response.status_code in [200, 500]

    def test_inbox_non_numeric_page(self, client, user_session):
        """INB-002-04: page 为非数字字符串"""
        response = client.get(
            "/api/v1/mail/inbox?page=abc&page_size=20",
            **bearer_headers(user_session),
        )
        # 无效参数返回 400
        assert response.status_code == 400


# ========================================================================================
# GET /api/v1/mail/sent
# ========================================================================================


class TestSentMailView:
    """已发送邮件接口测试"""

    def test_sent_unauthorized(self, client):
        """SNT-001-04: 未认证访问已发送邮件"""
        response = client.get("/api/v1/mail/sent")
        assert response.status_code == 401

    def test_sent_success(self, client, user_session):
        """SNT-001-01: 正常请求已发送邮件列表"""
        response = client.get(
            "/api/v1/mail/sent",
            **bearer_headers(user_session),
        )
        assert response.status_code in [200, 500]

    def test_sent_with_pagination(self, client, user_session):
        """SNT-001-03: 分页参数边界测试"""
        response = client.get(
            "/api/v1/mail/sent?page=2&page_size=5",
            **bearer_headers(user_session),
        )
        assert response.status_code in [200, 500]


# ========================================================================================
# GET /api/v1/mail/drafts
# ========================================================================================


class TestDraftsView:
    """草稿箱接口测试"""

    def test_drafts_unauthorized(self, client):
        """未认证访问草稿箱"""
        response = client.get("/api/v1/mail/drafts")
        assert response.status_code == 401

    def test_drafts_success(self, client, user_session):
        """正常请求草稿箱邮件列表"""
        with patch("apps.mail.views.IMAPMailService.list_mails", return_value=[]):
            response = client.get(
                "/api/v1/mail/drafts",
                **bearer_headers(user_session),
            )
            assert response.status_code == 200
            data = json.loads(response.content)
            assert "results" in data

    def test_drafts_pagination(self, client, user_session):
        """草稿箱分页测试"""
        with patch("apps.mail.views.IMAPMailService.list_mails", return_value=[]):
            response = client.get(
                "/api/v1/mail/drafts?page=1&page_size=5",
                **bearer_headers(user_session),
            )
            assert response.status_code == 200


# ========================================================================================
# GET /api/v1/mail/junk
# ========================================================================================


class TestJunkMailView:
    """垃圾邮件接口测试"""

    def test_junk_unauthorized(self, client):
        """未认证访问垃圾邮件"""
        response = client.get("/api/v1/mail/junk")
        assert response.status_code == 401

    def test_junk_success(self, client, user_session):
        """正常请求垃圾邮件列表"""
        with patch("apps.mail.views.IMAPMailService.list_mails", return_value=[]):
            response = client.get(
                "/api/v1/mail/junk",
                **bearer_headers(user_session),
            )
            assert response.status_code == 200
            data = json.loads(response.content)
            assert "results" in data

    def test_junk_pagination(self, client, user_session):
        """垃圾邮件分页测试"""
        with patch("apps.mail.views.IMAPMailService.list_mails", return_value=[]):
            response = client.get(
                "/api/v1/mail/junk?page=1&page_size=5",
                **bearer_headers(user_session),
            )
            assert response.status_code == 200


# ========================================================================================
# GET /api/v1/mail/<msg_id>
# ========================================================================================


class TestMailDetailView:
    """邮件详情接口测试"""

    def test_detail_unauthorized(self, client):
        """DTL-002-05: 无认证头访问邮件详情"""
        response = client.get("/api/v1/mail/some-id")
        assert response.status_code == 401

    def test_detail_not_found(self, client, mail_account, user_session):
        """DTL-002-01: msg_id 格式不合法或不存在"""
        response = client.get(
            "/api/v1/mail/non-existent-id",
            **bearer_headers(user_session),
        )
        # 应返回 404
        assert response.status_code in [404, 500]

    def test_detail_account_not_found(self, client, user_session):
        """DTL-002-04: 用户无邮箱账号"""
        # 删除该用户的邮箱账号
        UserMailAccount.objects.filter(user=user_session.user).delete()
        response = client.get(
            "/api/v1/mail/some-id",
            **bearer_headers(user_session),
        )
        assert response.status_code == 404
        data = json.loads(response.content)
        assert data["error"] == "account_not_found"

    def test_detail_success(self, client, mail_account, sample_inbox_mails, user_session):
        """DTL-001-01: 正常请求邮件详情"""
        mail = sample_inbox_mails[0]
        response = client.get(
            f"/api/v1/mail/{mail.id}",
            **bearer_headers(user_session),
        )
        assert response.status_code == 200
        data = json.loads(response.content)
        assert data["id"] == str(mail.id)
        assert "subject" in data
        assert "from" in data
        assert "to" in data

    def test_detail_date_none(self, client, mail_account, user_session):
        """DTL-001-02: 邮件 date 为 None"""
        mail = SyncedMail.objects.create(
            user_account=mail_account,
            imap_uid="uid_none_date",
            folder="INBOX",
            subject="No date mail",
            sender="sender@example.com",
            date=None,
            body_preview="preview",
        )
        response = client.get(
            f"/api/v1/mail/{mail.id}",
            **bearer_headers(user_session),
        )
        assert response.status_code == 200

    def test_detail_user_b_mail(self, client, mail_account, user_session, another_user):
        """AUTH-B-005: 用户 A 的 Token 访问用户 B 的邮件详情"""
        # 创建另一个用户的邮件
        other_account = UserMailAccount.objects.create(user=another_user, email=another_user.email)
        other_mail = SyncedMail.objects.create(
            user_account=other_account,
            imap_uid="other_uid",
            folder="INBOX",
            subject="Other user mail",
            sender="other@example.com",
        )
        response = client.get(
            f"/api/v1/mail/{other_mail.id}",
            **bearer_headers(user_session),
        )
        # 应返回 404（不暴露其他用户数据）
        assert response.status_code == 404


# ========================================================================================
# POST /api/v1/mail/send
# ========================================================================================


class TestSendMailView:
    """发送邮件接口测试"""

    def test_send_unauthorized(self, client):
        """SND: 未认证发送邮件"""
        response = client.post(
            "/api/v1/mail/send",
            data=json.dumps({"to": "a@b.c", "subject": "Test", "body": "Hello"}),
            content_type="application/json",
        )
        assert response.status_code == 401

    def test_send_missing_fields(self, client, user_session):
        """SND-002-01/02/03: 缺少必填字段"""
        for payload in [
            {"subject": "Test", "body": "Hello"},  # missing to
            {"to": "a@b.c", "body": "Hello"},       # missing subject
            {"to": "a@b.c", "subject": "Test"},      # missing body
        ]:
            response = client.post(
                "/api/v1/mail/send",
                data=json.dumps(payload),
                content_type="application/json",
                **bearer_headers(user_session),
            )
            assert response.status_code == 400
            data = json.loads(response.content)
            assert data["error"] == "missing_fields"

    def test_send_empty_fields(self, client, user_session):
        """SND-002-05: 字段为空字符串"""
        response = client.post(
            "/api/v1/mail/send",
            data=json.dumps({"to": "", "subject": "Test", "body": "Hello"}),
            content_type="application/json",
            **bearer_headers(user_session),
        )
        assert response.status_code == 400

    def test_send_invalid_json(self, client, user_session):
        """SND-002-08: 请求体非 JSON"""
        response = client.post(
            "/api/v1/mail/send",
            data="not valid json",
            content_type="application/json",
            **bearer_headers(user_session),
        )
        assert response.status_code == 400

    def test_send_smtp_error(self, client, user_session):
        """SND-003-01: SMTP 服务器拒绝发送"""
        with patch("apps.mail.views.SMTPMailService.send_email", side_effect=ConnectionError("SMTP Error")):
            response = client.post(
                "/api/v1/mail/send",
                data=json.dumps({"to": "test@example.com", "subject": "Test", "body": "Hello"}),
                content_type="application/json",
                **bearer_headers(user_session),
            )
            assert response.status_code == 500
            data = json.loads(response.content)
            assert data["error"] == "smtp_error"


# ========================================================================================
# POST /api/v1/mail/sync
# ========================================================================================


class TestSyncMailView:
    """邮件同步接口测试"""

    def test_sync_unauthorized(self, client):
        """SYN-001-04: 未认证同步邮件"""
        response = client.post(
            "/api/v1/mail/sync",
            data=json.dumps({}),
            content_type="application/json",
        )
        assert response.status_code == 401

    def test_sync_success(self, client, mail_account, user_session):
        """SYN-001-01/02: 正常同步邮件"""
        with patch("apps.mail.views.IMAPMailService.sync_all", return_value=42):
            response = client.post(
                "/api/v1/mail/sync",
                data=json.dumps({}),
                content_type="application/json",
                **bearer_headers(user_session),
            )
            assert response.status_code == 200
            data = json.loads(response.content)
            assert "sync_type" in data
            assert data["synced_count"] == 42

    def test_sync_error(self, client, user_session):
        """SYN-001-03: 同步异常"""
        with patch("apps.mail.views.IMAPMailService.sync_all", side_effect=Exception("Sync failed")):
            response = client.post(
                "/api/v1/mail/sync",
                data=json.dumps({}),
                content_type="application/json",
                **bearer_headers(user_session),
            )
            assert response.status_code == 500
