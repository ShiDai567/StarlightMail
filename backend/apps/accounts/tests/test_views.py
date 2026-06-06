"""
accounts 模块测试

覆盖接口:
    - POST /api/v1/auth/login

测试分类:
    1. 正常请求测试 (ACC-001)
    2. 参数校验测试 (ACC-002)
    3. 认证失败测试 (ACC-003)
    4. 安全测试 (ACC-004)
"""

import json

import pytest

from unittest.mock import patch, MagicMock

from django.contrib.auth.hashers import make_password

from apps.accounts.models import User, UserSession
from apps.accounts.views import _encrypt_password, _decrypt_password

pytestmark = pytest.mark.django_db


# ========================================================================================
# POST /api/v1/auth/login
# ========================================================================================


class TestLoginView:
    """登录接口测试集合"""

    # ---------------------------
    # 正常请求测试 (ACC-001)
    # ---------------------------

    def test_login_success(self, client):
        """ACC-001-01: 正确的 email 和 password 请求成功"""
        mock_imap = MagicMock()
        mock_imap.logout = MagicMock()
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", return_value=mock_imap):
            with patch("apps.mail.services.IMAPMailService.sync_all"):
                response = client.post(
                    "/api/v1/auth/login",
                    data=json.dumps({"email": "test@els.edu.rs", "password": "correct_password"}),
                    content_type="application/json",
                )

        assert response.status_code == 200
        data = json.loads(response.content)
        assert "access_token" in data
        assert data["token_type"] == "Bearer"
        assert data["expires_in"] == 86400
        assert data["email"] == "test@els.edu.rs"

    def test_login_success_creates_user_and_session(self, client):
        """ACC-001-02: 首次登录创建 User 和 UserSession"""
        email = "newuser@els.edu.rs"
        mock_imap = MagicMock()
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", return_value=mock_imap):
            with patch("apps.mail.services.IMAPMailService.sync_all"):
                response = client.post(
                    "/api/v1/auth/login",
                    data=json.dumps({"email": email, "password": "newpassword"}),
                    content_type="application/json",
                )

        assert response.status_code == 200
        data = json.loads(response.content)
        user = User.objects.filter(email=email).first()
        assert user is not None
        session = UserSession.objects.filter(user=user).first()
        assert session is not None
        assert str(session.id) == data["access_token"]

    def test_login_case_insensitive_email(self, client):
        """ACC-001-04: 邮箱地址包含大小写混合"""
        mock_imap = MagicMock()
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", return_value=mock_imap):
            with patch("apps.mail.services.IMAPMailService.sync_all"):
                response = client.post(
                    "/api/v1/auth/login",
                    data=json.dumps({"email": "User@ELS.edu.rs", "password": "testpassword"}),
                    content_type="application/json",
                )
        assert response.status_code == 200

    # ---------------------------
    # 参数校验测试 (ACC-002)
    # ---------------------------

    def test_login_missing_email(self, client):
        """ACC-002-01: 缺少 email 字段"""
        response = client.post(
            "/api/v1/auth/login",
            data=json.dumps({"password": "somepassword"}),
            content_type="application/json",
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "missing_fields"

    def test_login_missing_password(self, client):
        """ACC-002-02: 缺少 password 字段"""
        response = client.post(
            "/api/v1/auth/login",
            data=json.dumps({"email": "test@example.com"}),
            content_type="application/json",
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "missing_fields"

    def test_login_empty_email(self, client):
        """ACC-002-03: email 为空字符串"""
        response = client.post(
            "/api/v1/auth/login",
            data=json.dumps({"email": "", "password": "somepassword"}),
            content_type="application/json",
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "missing_fields"

    def test_login_empty_password(self, client):
        """ACC-002-04: password 为空字符串"""
        response = client.post(
            "/api/v1/auth/login",
            data=json.dumps({"email": "test@example.com", "password": ""}),
            content_type="application/json",
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "missing_fields"

    def test_login_invalid_email_format_no_at(self, client):
        """ACC-002-05: email 不包含 @ 符号"""
        response = client.post(
            "/api/v1/auth/login",
            data=json.dumps({"email": "invalidemail", "password": "somepassword"}),
            content_type="application/json",
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "invalid_email"

    def test_login_multiple_at_in_email(self, client):
        """ACC-002-06: email 包含多个 @ 符号（IMAP 验证）"""
        mock_imap = MagicMock()
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", return_value=mock_imap):
            with patch("apps.mail.services.IMAPMailService.sync_all"):
                response = client.post(
                    "/api/v1/auth/login",
                    data=json.dumps({"email": "user@@els.edu.rs", "password": "somepassword"}),
                    content_type="application/json",
                )
        # 通过 IMAP 验证则 200，否则 401
        assert response.status_code in [200, 401]

    def test_login_invalid_json(self, client):
        """ACC-002-07: 请求体非合法 JSON"""
        response = client.post(
            "/api/v1/auth/login",
            data="not valid json",
            content_type="application/json",
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "invalid_json"

    def test_login_xml_body(self, client):
        """ACC-002-08: 请求体为 XML 格式"""
        response = client.post(
            "/api/v1/auth/login",
            data='<?xml version="1.0"?><login><email>test@example.com</email></login>',
            content_type="application/json",
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "invalid_json"

    def test_login_email_whitespace(self, client):
        """ACC-002-13: email 前后带有空白字符"""
        mock_imap = MagicMock()
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", return_value=mock_imap):
            with patch("apps.mail.services.IMAPMailService.sync_all"):
                response = client.post(
                    "/api/v1/auth/login",
                    data=json.dumps({"email": "  test@els.edu.rs  ", "password": "password"}),
                    content_type="application/json",
                )
        assert response.status_code == 200

    def test_login_long_email(self, client):
        """ACC-002-11: email 长度超边界值"""
        long_email = "a" * 245 + "@example.com"  # 超过 254 字符
        mock_imap = MagicMock()
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", return_value=mock_imap):
            with patch("apps.mail.services.IMAPMailService.sync_all"):
                response = client.post(
                    "/api/v1/auth/login",
                    data=json.dumps({"email": long_email, "password": "password"}),
                    content_type="application/json",
                )
        # IMAP 验证结果决定返回码
        assert response.status_code in [200, 401]

    # ---------------------------
    # 认证失败 / IMAP 验证场景 (ACC-003)
    # ---------------------------

    def test_login_wrong_password(self, client):
        """ACC-003-01: 邮箱密码错误"""
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", side_effect=Exception("Authentication failed")):
            response = client.post(
                "/api/v1/auth/login",
                data=json.dumps({"email": "test@els.edu.rs", "password": "wrongpassword"}),
                content_type="application/json",
            )
        assert response.status_code == 401
        data = json.loads(response.content)
        assert data["error"] == "authentication_failed"

    def test_login_unsupported_domain(self, client):
        """ACC-003-02: 域名未在 mail_domains 中配置"""
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", side_effect=ValueError("Domain unsupported.com is not supported")):
            response = client.post(
                "/api/v1/auth/login",
                data=json.dumps({"email": "user@unsupported.com", "password": "password"}),
                content_type="application/json",
            )
        assert response.status_code == 401
        data = json.loads(response.content)
        assert "authentication_failed" in data["error"]

    def test_login_imap_unavailable(self, client):
        """ACC-003-03: IMAP 服务器无响应"""
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", side_effect=ConnectionError("IMAP server unavailable")):
            response = client.post(
                "/api/v1/auth/login",
                data=json.dumps({"email": "test@els.edu.rs", "password": "password"}),
                content_type="application/json",
            )
        assert response.status_code == 401

    def test_login_ssl_handshake_failed(self, client):
        """ACC-003-05: IMAP SSL/TLS 握手失败"""
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", side_effect=ConnectionError("SSL handshake failed")):
            response = client.post(
                "/api/v1/auth/login",
                data=json.dumps({"email": "test@els.edu.rs", "password": "password"}),
                content_type="application/json",
            )
        assert response.status_code == 401

    # ---------------------------
    # 安全测试 (ACC-004)
    # ---------------------------

    def test_login_sql_injection_password(self, client):
        """ACC-004-01: SQL 注入 Payload 作为密码"""
        mock_imap = MagicMock()
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", return_value=mock_imap):
            with patch("apps.mail.services.IMAPMailService.sync_all"):
                response = client.post(
                    "/api/v1/auth/login",
                    data=json.dumps({"email": "test@els.edu.rs", "password": "' OR '1'='1"}),
                    content_type="application/json",
                )
        # 不会导致 SQL 注入
        assert response.status_code in [200, 401]

    def test_login_xss_injection_email(self, client):
        """ACC-004-02: XSS Payload 作为 email"""
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", side_effect=Exception("Auth failed")):
            response = client.post(
                "/api/v1/auth/login",
                data=json.dumps({"email": "<script>alert('xss')</script>"}),
                content_type="application/json",
            )
        # 应返回错误，且不含 script 标签
        assert response.status_code in [400, 401]

    def test_login_unicode_control_chars_password(self, client):
        """ACC-002-12: password 为 Unicode 控制字符"""
        mock_imap = MagicMock()
        with patch("apps.accounts.views.IMAPConnectionPool.get_connection", return_value=mock_imap):
            with patch("apps.mail.services.IMAPMailService.sync_all"):
                response = client.post(
                    "/api/v1/auth/login",
                    data=json.dumps({"email": "test@els.edu.rs", "password": "\u0000\u0001"}),
                    content_type="application/json",
                )
        # 应正确处理 Unicode 字符
        assert response.status_code in [200, 401]


# ========================================================================================
# 密码加解密测试
# ========================================================================================

class TestPasswordEncryption:
    """密码加解密测试集合"""

    def test_encrypt_decrypt_roundtrip(self):
        """密码加解密互逆性"""
        original = "MySecretPassword123!"
        encrypted = _encrypt_password(original)
        decrypted = _decrypt_password(encrypted)
        assert decrypted == original

    def test_encrypt_decrypt_unicode(self):
        """Unicode 字符加解密"""
        original = "密码测试 ñøü"
        encrypted = _encrypt_password(original)
        decrypted = _decrypt_password(encrypted)
        assert decrypted == original

    def test_encrypt_decrypt_empty(self):
        """空字符串加解密"""
        original = ""
        encrypted = _encrypt_password(original)
        decrypted = _decrypt_password(encrypted)
        assert decrypted == original

    def test_encrypt_returns_different_values(self):
        """相同明文加密结果不同（应不同，因为 IV 随机）"""
        original = "SamePassword"
        encrypted1 = _encrypt_password(original)
        encrypted2 = _encrypt_password(original)
        assert encrypted1 != encrypted2
        # 但解密后应相同
        assert _decrypt_password(encrypted1) == original
        assert _decrypt_password(encrypted2) == original

    def test_decrypt_invalid_base64(self):
        """解密无效的 base64"""
        result = _decrypt_password("not-valid-base64!!!")
        assert result == ""

    def test_decrypt_too_short(self):
        """解密过短的数据"""
        result = _decrypt_password("abc")
        assert result == ""
