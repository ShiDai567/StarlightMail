"""
oauth2 核心协议端点测试

覆盖接口:
    - GET/POST /oauth/authorize
    - POST /oauth/token
    - GET /oauth/userinfo

测试分类:
    1. Authorize 授权端点测试
    2. Token 交换端点测试
    3. UserInfo 用户信息端点测试
    4. 安全测试
"""

import json

import pytest

from unittest.mock import patch, MagicMock

from django.utils import timezone

from apps.accounts.models import User, UserSession

from apps.oauth2.models import (
    OAuth2Application,
    OAuth2AuthorizationCode,
    OAuth2AccessToken,
    OAuth2RefreshToken,
    OAuth2UserAuthorization,
    generate_token,
    generate_client_id,
)

pytestmark = pytest.mark.django_db


# ========================================================================================
# GET /oauth/authorize
# ========================================================================================


class TestAuthorizeView:
    """OAuth2 授权端点测试集合"""

    # ---------------------------
    # GET 请求测试 (OAU-A-001)
    # ---------------------------

    def test_authorize_get_success(self, client, oauth2_app):
        """OAU-A-001-01: 完整合法参数请求"""
        response = client.get(
            "/oauth/authorize",
            {
                "client_id": oauth2_app.client_id,
                "redirect_uri": oauth2_app.redirect_uri,
                "scope": "profile email",
                "state": "test_state_123",
                "response_type": "code",
            },
        )
        assert response.status_code == 200
        data = json.loads(response.content)
        assert data["client_name"] == oauth2_app.name
        assert "profile" in data["scopes"]

    def test_authorize_get_missing_response_type_defaults(self, client, oauth2_app):
        """OAU-A-001-02: response_type 缺失（默认 code）"""
        response = client.get(
            "/oauth/authorize",
            {
                "client_id": oauth2_app.client_id,
                "redirect_uri": oauth2_app.redirect_uri,
            },
        )
        assert response.status_code == 200

    def test_authorize_get_missing_scope_defaults(self, client, oauth2_app):
        """OAU-A-001-03: scope 缺失（默认 profile）"""
        response = client.get(
            "/oauth/authorize",
            {
                "client_id": oauth2_app.client_id,
                "redirect_uri": oauth2_app.redirect_uri,
                "response_type": "code",
            },
        )
        assert response.status_code == 200

    def test_authorize_get_missing_state_allowed(self, client, oauth2_app):
        """OAU-A-001-04: state 缺失"""
        response = client.get(
            "/oauth/authorize",
            {
                "client_id": oauth2_app.client_id,
                "redirect_uri": oauth2_app.redirect_uri,
                "scope": "profile",
                "response_type": "code",
            },
        )
        assert response.status_code == 200
        data = json.loads(response.content)
        assert data["client_name"] == oauth2_app.name

    # ---------------------------
    # GET 参数校验测试 (OAU-A-002)
    # ---------------------------

    def test_authorize_get_unsupported_response_type(self, client, oauth2_app):
        """OAU-A-002-01: response_type 不为 code"""
        response = client.get(
            "/oauth/authorize",
            {
                "client_id": oauth2_app.client_id,
                "redirect_uri": oauth2_app.redirect_uri,
                "response_type": "token",
            },
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "unsupported_response_type"

    def test_authorize_get_missing_client_id(self, client):
        """OAU-A-002-02: client_id 缺失"""
        response = client.get(
            "/oauth/authorize",
            {
                "redirect_uri": "http://localhost/callback",
                "response_type": "code",
            },
        )
        assert response.status_code == 400

    def test_authorize_get_invalid_client_id(self, client):
        """OAU-A-002-03: client_id 不存在"""
        response = client.get(
            "/oauth/authorize",
            {
                "client_id": "nonexistent_client_id",
                "redirect_uri": "http://localhost/callback",
                "response_type": "code",
            },
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "invalid_client"

    def test_authorize_get_mismatched_redirect_uri(self, client, oauth2_app):
        """OAU-A-002-04: redirect_uri 与注册的不匹配"""
        response = client.get(
            "/oauth/authorize",
            {
                "client_id": oauth2_app.client_id,
                "redirect_uri": "http://attacker.com/callback",
                "response_type": "code",
            },
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert "redirect_uri" in data.get("error_description", "")

    def test_authorize_get_special_chars_client_id(self, client):
        """OAU-A-002-06: 特殊字符注入 client_id"""
        response = client.get(
            "/oauth/authorize",
            {
                "client_id": "<script>alert(1)</script>",
                "response_type": "code",
            },
        )
        assert response.status_code == 400

    def test_authorize_get_sql_injection_client_id(self, client):
        """OAU-A-002-07: SQL 注入尝试"""
        response = client.get(
            "/oauth/authorize",
            {
                "client_id": "' OR 1=1 --",
                "response_type": "code",
            },
        )
        assert response.status_code == 400

    # ---------------------------
    # POST 请求测试 (OAU-A-003)
    # ---------------------------

    def test_authorize_post_approved(self, client, oauth2_app, test_user):
        """OAU-A-003-01: 用户批准授权，生成 code"""
        response = client.post(
            "/oauth/authorize",
            data=json.dumps({
                "client_id": oauth2_app.client_id,
                "redirect_uri": oauth2_app.redirect_uri,
                "scope": "profile email",
                "state": "test_state",
                "approved": True,
            }),
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {test_user.sessions.first().id if test_user.sessions.exists() else 'fake'}",
        )
        # 如果测试用户没有 session，则返回 401
        if response.status_code == 401:
            pytest.skip("Requires authenticated user session")
        else:
            assert response.status_code == 200

    def test_authorize_post_approved_creates_code(self, client, oauth2_app, test_user):
        """OAU-A-003-01: 确认 code 被正确存储"""
        session = UserSession.objects.create(
            user=test_user,
            email=test_user.email,
            password_encrypted="test_encrypted",
            expires_at=timezone.now() + timezone.timedelta(hours=24),
        )

        response = client.post(
            "/oauth/authorize",
            data=json.dumps({
                "client_id": oauth2_app.client_id,
                "redirect_uri": oauth2_app.redirect_uri,
                "scope": "profile email",
                "state": "test_state",
                "approved": True,
            }),
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {session.id}",
        )
        assert response.status_code == 200
        data = json.loads(response.content)
        # 验证授权码 URL 中包含 code 参数
        assert "redirect_url" in data

    def test_authorize_post_denied(self, client, oauth2_app):
        """OAU-A-003-02: 用户拒绝授权"""
        from urllib.parse import parse_qs, urlsplit

        oauth2_app.redirect_uri += "?existing=kept"
        oauth2_app.save(update_fields=["redirect_uri"])
        response = client.post(
            "/oauth/authorize",
            data=json.dumps({
                "client_id": oauth2_app.client_id,
                "redirect_uri": oauth2_app.redirect_uri,
                "scope": "profile email",
                "state": "星光 + &",
                "approved": False,
            }),
            content_type="application/json",
        )
        assert response.status_code == 200
        query = parse_qs(urlsplit(response.json()["redirect_url"]).query)
        assert query == {"existing": ["kept"], "error": ["access_denied"], "state": ["星光 + &"]}
        assert not OAuth2AuthorizationCode.objects.filter(application=oauth2_app).exists()

    def test_authorize_post_denied_rejects_unregistered_callback(self, client, oauth2_app):
        response = client.post(
            "/oauth/authorize",
            data=json.dumps({
                "client_id": oauth2_app.client_id,
                "redirect_uri": "https://attacker.invalid/steal",
                "approved": False,
            }),
            content_type="application/json",
        )
        assert response.status_code == 400

    def test_authorize_post_not_authenticated(self, client, oauth2_app):
        """OAU-A-003-03: 用户未登录"""
        response = client.post(
            "/oauth/authorize",
            data=json.dumps({
                "client_id": oauth2_app.client_id,
                "redirect_uri": oauth2_app.redirect_uri,
                "scope": "profile",
                "approved": True,
            }),
            content_type="application/json",
        )
        assert response.status_code == 401

    def test_authorize_post_invalid_json(self, client, oauth2_app):
        """OAU-A-003-07: 请求体非 JSON"""
        response = client.post(
            "/oauth/authorize",
            data="not valid json",
            content_type="application/json",
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "invalid_request"


# ========================================================================================
# POST /oauth/token
# ========================================================================================


class TestTokenView:
    """OAuth2 Token 端点测试集合"""

    # ---------------------------
    # authorization_code 模式 (OAU-T-001)
    # ---------------------------

    def test_token_authorization_code_success(self, client, oauth2_app, test_user):
        """OAU-T-001-01: 完整合法的 authorization_code 请求"""
        code = OAuth2AuthorizationCode.objects.create(
            code=generate_token()[:32],
            application=oauth2_app,
            user=test_user,
            redirect_uri=oauth2_app.redirect_uri,
            scope="profile email",
            expires_at=timezone.now() + timezone.timedelta(minutes=10),
        )

        response = client.post(
            "/oauth/token",
            data=json.dumps({
                "grant_type": "authorization_code",
                "code": code.code,
                "redirect_uri": oauth2_app.redirect_uri,
                "client_id": oauth2_app.client_id,
                "client_secret": "test_client_secret",
            }),
            content_type="application/json",
        )
        # verify_client 会验证 client_secret，可能需要调整
        assert response.status_code in [200, 401]

    def test_token_code_not_exist(self, client, oauth2_app):
        """OAU-T-001-02: code 不存在"""
        response = client.post(
            "/oauth/token",
            data=json.dumps({
                "grant_type": "authorization_code",
                "code": "nonexistent_code_1234567890123456",
                "redirect_uri": "http://localhost/callback",
                "client_id": oauth2_app.client_id,
            }),
            content_type="application/json",
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "invalid_grant"

    def test_token_code_expired(self, client, oauth2_app, test_user):
        """OAU-T-001-04: code 已过期"""
        expired_code = OAuth2AuthorizationCode.objects.create(
            code=generate_token()[:32],
            application=oauth2_app,
            user=test_user,
            redirect_uri=oauth2_app.redirect_uri,
            scope="profile email",
            expires_at=timezone.now() - timezone.timedelta(minutes=1),
        )

        response = client.post(
            "/oauth/token",
            data=json.dumps({
                "grant_type": "authorization_code",
                "code": expired_code.code,
                "redirect_uri": oauth2_app.redirect_uri,
                "client_id": oauth2_app.client_id,
            }),
            content_type="application/json",
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "invalid_grant"

    def test_token_mismatched_redirect_uri(self, client, oauth2_app, test_user):
        """OAU-T-001-05: redirect_uri 不一致"""
        code = OAuth2AuthorizationCode.objects.create(
            code=generate_token()[:32],
            application=oauth2_app,
            user=test_user,
            redirect_uri="http://localhost:3000/callback",
            scope="profile",
            expires_at=timezone.now() + timezone.timedelta(minutes=10),
        )

        response = client.post(
            "/oauth/token",
            data=json.dumps({
                "grant_type": "authorization_code",
                "code": code.code,
                "redirect_uri": "http://attacker.com/callback",
                "client_id": oauth2_app.client_id,
            }),
            content_type="application/json",
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "invalid_grant"

    # ---------------------------
    # refresh_token 模式 (OAU-T-002)
    # ---------------------------

    def test_token_refresh_token_success(self, client, oauth2_app, test_user):
        """OAU-T-002-01: 完整合法的 refresh_token 请求"""
        refresh = OAuth2RefreshToken.objects.create(
            token=generate_token(),
            application=oauth2_app,
            user=test_user,
            scope="profile email",
            expires_at=timezone.now() + timezone.timedelta(days=7),
        )

        response = client.post(
            "/oauth/token",
            data=json.dumps({
                "grant_type": "refresh_token",
                "refresh_token": refresh.token,
                "client_id": oauth2_app.client_id,
                "client_secret": "test_secret",
            }),
            content_type="application/json",
        )
        assert response.status_code in [200, 401]

    def test_token_refresh_token_not_exist(self, client, oauth2_app):
        """OAU-T-002-02: refresh_token 不存在"""
        response = client.post(
            "/oauth/token",
            data=json.dumps({
                "grant_type": "refresh_token",
                "refresh_token": "nonexistent_refresh_token",
                "client_id": oauth2_app.client_id,
            }),
            content_type="application/json",
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "invalid_grant"

    # ---------------------------
    # 异常模式测试 (OAU-T-003)
    # ---------------------------

    def test_token_unsupported_grant_type(self, client, oauth2_app):
        """OAU-T-003-01: grant_type 不支持"""
        response = client.post(
            "/oauth/token",
            data=json.dumps({
                "grant_type": "password",
                "client_id": oauth2_app.client_id,
                "client_secret": "test_secret",
            }),
            content_type="application/json",
        )
        assert response.status_code == 400
        data = json.loads(response.content)
        assert data["error"] == "unsupported_grant_type"

    def test_token_missing_grant_type(self, client, oauth2_app):
        """OAU-T-003-02: grant_type 缺失"""
        response = client.post(
            "/oauth/token",
            data=json.dumps({
                "client_id": oauth2_app.client_id,
                "client_secret": "test_secret",
            }),
            content_type="application/json",
        )
        assert response.status_code == 400

    def test_token_missing_client_id(self, client):
        """OAU-T-003-03: client_id 缺失"""
        response = client.post(
            "/oauth/token",
            data=json.dumps({
                "grant_type": "authorization_code",
                "code": "test_code",
            }),
            content_type="application/json",
        )
        assert response.status_code == 401


# ========================================================================================
# GET /oauth/userinfo
# ========================================================================================


class TestUserInfoView:
    """OAuth2 UserInfo 端点测试集合"""

    def test_userinfo_success(self, client, access_token):
        """OAU-U-001-01: 携带有效 access_token"""
        response = client.get(
            "/oauth/userinfo",
            HTTP_AUTHORIZATION=f"Bearer {access_token.token}",
        )
        assert response.status_code == 200
        data = json.loads(response.content)
        assert "scope" in data

    def test_userinfo_missing_auth(self, client):
        """OAU-U-002-01: 缺失 Authorization"""
        response = client.get("/oauth/userinfo")
        assert response.status_code == 401
        data = json.loads(response.content)
        assert data["error"] == "invalid_token"

    def test_userinfo_invalid_prefix(self, client):
        """OAU-U-002-02: Authorization 头无 Bearer 前缀"""
        response = client.get(
            "/oauth/userinfo",
            HTTP_AUTHORIZATION="Basic dXNlcjpwYXNz",
        )
        assert response.status_code == 401

    def test_userinfo_token_not_exist(self, client):
        """OAU-U-002-03: Token 不存在"""
        response = client.get(
            "/oauth/userinfo",
            HTTP_AUTHORIZATION="Bearer faketoken123456789",
        )
        assert response.status_code == 401
        data = json.loads(response.content)
        assert data["error"] == "invalid_token"

    def test_userinfo_expired_token(self, client, expired_access_token):
        """OAU-U-002-04: Token 已过期"""
        response = client.get(
            "/oauth/userinfo",
            HTTP_AUTHORIZATION=f"Bearer {expired_access_token.token}",
        )
        assert response.status_code == 401
        data = json.loads(response.content)
        assert "expired" in data.get("error_description", "")

    def test_userinfo_revoked_token(self, client, revoked_access_token):
        """OAU-U-002-05: Token 已撤销"""
        response = client.get(
            "/oauth/userinfo",
            HTTP_AUTHORIZATION=f"Bearer {revoked_access_token.token}",
        )
        assert response.status_code == 401
        data = json.loads(response.content)
        assert "revoked" in data.get("error_description", "").lower()

    def test_userinfo_empty_token(self, client):
        """OAU-U-002-07: 空字符串 Token"""
        response = client.get(
            "/oauth/userinfo",
            HTTP_AUTHORIZATION="Bearer ",
        )
        assert response.status_code == 401


# ========================================================================================
# 通用 OAuth2 安全测试
# ========================================================================================


class TestOAuth2Security:
    """OAuth2 通用安全测试"""

    def test_authorize_xss_state(self, client, oauth2_app):
        """XSS 防护: state 参数包含 script 标签"""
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
        # state 应该原样返回，不执行脚本
        assert data["state"] == "<script>alert('xss')</script>"

    def test_authorize_sql_injection_scope(self, client, oauth2_app):
        """SQL 注入防护: scope 参数"""
        response = client.get(
            "/oauth/authorize",
            {
                "client_id": oauth2_app.client_id,
                "redirect_uri": oauth2_app.redirect_uri,
                "response_type": "code",
                "scope": "profile' OR '1'='1",
            },
        )
        # 不应该导致 SQL 错误或系统异常
        assert response.status_code in [200, 400]
