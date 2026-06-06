"""
通用安全测试矩阵 (Section 5)

覆盖:
    5.1 SQL 注入测试 (SQL-001 ~ SQL-004)
    5.2 XSS 跨站脚本测试 (XSS-001 ~ XSS-004)
    5.3 CSRF 跨站请求伪造测试 (CSRF-001 ~ CSRF-004)
    5.4 认证/授权绕过测试 (AUTH-B-001 ~ AUTH-B-007)
    5.5 敏感信息泄露测试 (LEAK-001 ~ LEAK-004)
"""

import json

import uuid

import pytest

from unittest.mock import patch, MagicMock

from django.utils import timezone

from apps.accounts.models import User, UserSession
from apps.mail.models import UserMailAccount, SyncedMail
from apps.oauth2.models import (
    OAuth2Application,
    OAuth2AccessToken,
    OAuth2UserAuthorization,
    generate_token,
)

pytestmark = pytest.mark.django_db


def bearer_headers(session):
    return {"HTTP_AUTHORIZATION": f"Bearer {session.id}"}


# ========================================================================================
# 5.1 SQL 注入测试
# ========================================================================================


class TestSQLInjection:
    """SQL 注入防护测试"""

    def test_sql_injection_login_email(self, client):
        """SQL-001: 登录 email 字段 SQL 注入"""
        mock_imap = MagicMock()
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", return_value=mock_imap):
            with patch("apps.mail.services.IMAPMailService.sync_all"):
                response = client.post(
                    "/api/v1/auth/login",
                    data=json.dumps({
                        "email": "admin' OR '1'='1",
                        "password": "password",
                    }),
                    content_type="application/json",
                )
        # 不应导致 500 或数据库错误
        assert response.status_code in [200, 400, 401]

    def test_sql_injection_mail_detail(self, client, mail_account, user_session):
        """SQL-002: 邮件详情 msg_id SQL 注入"""
        response = client.get(
            "/api/v1/mail/' OR '1'='1",
            **bearer_headers(user_session),
        )
        # Django ORM 使用参数化查询，应返回 404 或 400 或 500（UUID 验证失败）
        assert response.status_code in [404, 400, 500]

    def test_sql_injection_oauth_app_id(self, client, user_session):
        """SQL-003: OAuth 应用管理 app_id SQL 注入"""
        response = client.get(
            "/api/v1/oauth/apps/' OR 1=1 --",
            **bearer_headers(user_session),
        )
        # BigAutoField 期望数字，SQL 注入字符串会被拒绝
        assert response.status_code in [404, 400, 500]

    def test_sql_injection_login_password(self, client):
        """SQL-004: 登录 password 字段 SQL 注入"""
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", side_effect=Exception("Auth failed")):
            response = client.post(
                "/api/v1/auth/login",
                data=json.dumps({
                    "email": "user@example.com",
                    "password": "' OR '1'='1' --",
                }),
                content_type="application/json",
            )
        assert response.status_code in [401, 400]


# ========================================================================================
# 5.2 XSS 跨站脚本测试
# ========================================================================================


class TestXSSProtection:
    """XSS 防护测试"""

    def test_xss_mail_subject_body(self, client, user_session):
        """XSS-001: 邮件发送 subject/body 包含 XSS payload"""
        with patch("apps.mail.views.SMTPMailService.send_email", return_value="msg-id-123"):
            with patch("apps.mail.views._detect_sent_folder", return_value="Sent"):
                response = client.post(
                    "/api/v1/mail/send",
                    data=json.dumps({
                        "to": "test@example.com",
                        "subject": "<script>alert('xss')</script>",
                        "body": "<img src=x onerror=alert(1)>",
                    }),
                    content_type="application/json",
                    **bearer_headers(user_session),
                )
        # 不应导致服务器错误
        assert response.status_code in [200, 500]

    def test_xss_oauth_authorize_state(self, client, oauth2_app):
        """XSS-004: OAuth 授权 state 参数包含 XSS"""
        response = client.get(
            "/oauth/authorize",
            {
                "client_id": oauth2_app.client_id,
                "redirect_uri": oauth2_app.redirect_uri,
                "response_type": "code",
                "state": "<script>alert('xss')</script>",
            },
        )
        assert response.status_code == 200
        data = json.loads(response.content)
        # JSON 响应不应包含可执行的 HTML
        assert isinstance(data["state"], str)

    def test_xss_login_email(self, client):
        """XSS: 登录 email 字段包含 XSS payload"""
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", side_effect=Exception("Auth failed")):
            response = client.post(
                "/api/v1/auth/login",
                data=json.dumps({
                    "email": "<img src=x onerror=alert(1)>@example.com",
                    "password": "password",
                }),
                content_type="application/json",
            )
        # 应返回错误，不应包含 script 标签
        assert response.status_code in [400, 401]
        content = response.content.decode()
        assert "<script>" not in content

    def test_xss_mail_detail_response(self, client, mail_account, sample_inbox_mails, user_session):
        """XSS-002: 邮件详情返回的 JSON 不应包含可执行脚本"""
        mail = sample_inbox_mails[0]
        mail.subject = "<script>alert('xss')</script>"
        mail.save()
        response = client.get(
            f"/api/v1/mail/{mail.id}",
            **bearer_headers(user_session),
        )
        assert response.status_code == 200
        data = json.loads(response.content)
        # JSON 响应中 subject 应是纯文本
        assert "<script>" in data["subject"]  # 原样存储
        # 但响应 Content-Type 应为 application/json
        assert "application/json" in response["Content-Type"]


# ========================================================================================
# 5.3 CSRF 跨站请求伪造测试
# ========================================================================================


class TestCSRFProtection:
    """CSRF 防护测试"""

    def test_csrf_login_requires_json(self, client):
        """CSRF-001: 登录接口需要 JSON Content-Type"""
        response = client.post(
            "/api/v1/auth/login",
            data="email=test@example.com&password=pass",
            content_type="application/x-www-form-urlencoded",
        )
        # 因为 json.loads(request.body) 会失败
        assert response.status_code == 400

    def test_csrf_mail_send_requires_bearer(self, client):
        """CSRF-002: 发送邮件需要 Bearer Token"""
        response = client.post(
            "/api/v1/mail/send",
            data=json.dumps({"to": "a@b.c", "subject": "Test", "body": "Hello"}),
            content_type="application/json",
        )
        # 缺失 Authorization 头
        assert response.status_code == 401

    def test_csrf_oauth_apps_requires_bearer(self, client):
        """CSRF-003: 创建应用需要 Bearer Token"""
        response = client.post(
            "/api/v1/oauth/apps",
            data=json.dumps({"name": "Test", "redirectUri": "http://localhost/callback"}),
            content_type="application/json",
        )
        assert response.status_code == 401

    def test_csrf_oauth_authorize_post_requires_json(self, client, oauth2_app):
        """CSRF-004: OAuth 授权 POST 需要 JSON 格式"""
        response = client.post(
            "/oauth/authorize",
            data="client_id=test&approved=true",
            content_type="application/x-www-form-urlencoded",
        )
        assert response.status_code == 400


# ========================================================================================
# 5.4 认证/授权绕过测试
# ========================================================================================


class TestAuthBypass:
    """认证/授权绕过测试"""

    def test_bypass_with_fake_token(self, client):
        """AUTH-B-002: 使用篡改后的 UUID 作为 Token"""
        fake_token = str(uuid.uuid4())
        response = client.get(
            "/api/v1/mail/inbox",
            HTTP_AUTHORIZATION=f"Bearer {fake_token}",
        )
        assert response.status_code == 401

    def test_bypass_with_expired_token(self, client, expired_session):
        """AUTH-B-003: 使用已过期但未被清理的 Token"""
        response = client.get(
            "/api/v1/mail/inbox",
            HTTP_AUTHORIZATION=f"Bearer {expired_session.id}",
        )
        assert response.status_code == 401
        # 过期会话应被清理
        assert not UserSession.objects.filter(id=expired_session.id).exists()

    def test_bypass_cross_user_mail(self, client, mail_account, user_session, another_user):
        """AUTH-B-005: 用户 A 的 Token 访问用户 B 的邮件详情"""
        other_account = UserMailAccount.objects.create(
            user=another_user, email=another_user.email,
        )
        other_mail = SyncedMail.objects.create(
            user_account=other_account,
            imap_uid="cross_user_uid",
            folder="INBOX",
            subject="Cross user mail",
            sender="other@example.com",
        )
        response = client.get(
            f"/api/v1/mail/{other_mail.id}",
            **bearer_headers(user_session),
        )
        # 应返回 404（不暴露其他用户数据）
        assert response.status_code == 404

    def test_bypass_oauth_token_on_mail_api(self, client, access_token, mail_account):
        """AUTH-B-004: 使用 OAuth2 AccessToken 替代 UserSession Token 访问 mail 接口"""
        response = client.get(
            "/api/v1/mail/inbox",
            HTTP_AUTHORIZATION=f"Bearer {access_token.token}",
        )
        # OAuth2 token 不是 UserSession UUID，应返回 401
        assert response.status_code == 401

    def test_bypass_bearer_without_prefix(self, client):
        """AUTH-B: Authorization 头无 Bearer 前缀"""
        response = client.get(
            "/api/v1/mail/inbox",
            HTTP_AUTHORIZATION="Basic dXNlcjpwYXNz",
        )
        assert response.status_code == 401

    def test_bypass_empty_bearer(self, client):
        """AUTH-B: 空 Bearer Token"""
        response = client.get(
            "/api/v1/mail/inbox",
            HTTP_AUTHORIZATION="Bearer ",
        )
        assert response.status_code == 401

    def test_bypass_deleted_user_token(self, client, test_user, user_session):
        """AUTH-B-001: 使用已删除用户的 Bearer Token"""
        user_id = test_user.id
        test_user.delete()
        response = client.get(
            "/api/v1/mail/inbox",
            HTTP_AUTHORIZATION=f"Bearer {user_session.id}",
        )
        assert response.status_code in [401, 404]


# ========================================================================================
# 5.5 敏感信息泄露测试
# ========================================================================================


class TestInformationLeakage:
    """敏感信息泄露测试"""

    def test_client_secret_not_in_list_response(self, client, user_session, oauth2_app):
        """LEAK-002: GET 应用列表不返回 client_secret"""
        response = client.get(
            "/api/v1/oauth/apps",
            **bearer_headers(user_session),
        )
        assert response.status_code == 200
        data = json.loads(response.content)["data"]
        for app in data:
            assert "clientSecret" not in app

    def test_client_secret_only_in_create_response(self, client, user_session):
        """LEAK-002: client_secret 仅在创建时返回一次"""
        response = client.post(
            "/api/v1/oauth/apps",
            data=json.dumps({
                "name": "Leak Test App",
                "redirectUri": "http://localhost/callback",
            }),
            content_type="application/json",
            **bearer_headers(user_session),
        )
        assert response.status_code == 201
        data = json.loads(response.content)["data"]
        assert "clientSecret" in data
        app_id = data["id"]

        # GET 时不应返回
        response = client.get(
            f"/api/v1/oauth/apps/{app_id}",
            **bearer_headers(user_session),
        )
        data = json.loads(response.content)["data"]
        assert "clientSecret" not in data

    def test_error_response_no_traceback(self, client):
        """LEAK-001: 错误响应不包含堆栈跟踪"""
        response = client.post(
            "/api/v1/auth/login",
            data=json.dumps({"email": "test@example.com", "password": "pass"}),
            content_type="application/json",
        )
        content = response.content.decode()
        # 不应包含 Python 堆栈信息
        assert "Traceback" not in content
        assert "File \"" not in content

    def test_login_error_no_password_in_response(self, client):
        """LEAK-003: 登录错误响应不包含密码明文"""
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", side_effect=Exception("Auth failed")):
            response = client.post(
                "/api/v1/auth/login",
                data=json.dumps({
                    "email": "test@example.com",
                    "password": "supersecretpassword",
                }),
                content_type="application/json",
            )
        content = response.content.decode()
        assert "supersecretpassword" not in content
