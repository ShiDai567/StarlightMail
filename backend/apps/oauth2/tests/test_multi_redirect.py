"""
多回调地址（redirect_uris）支持测试。

背景：AI2API 的 ServerAddress 变更后（域名/端口变化），注册表里单一
redirect_uri 严格匹配就会报 redirect_uri mismatch。现支持
redirect_uri（主）+ redirect_uris（列表）合并校验，仍保持 RFC 6749 的
严格字符串相等语义。
"""

import json

from django.test import Client

import pytest

from apps.oauth2.models import (
    OAuth2Application,
    generate_client_id,
    normalize_redirect_uri,
)
from apps.oauth2.views import AuthorizeView  # noqa: F401  (确保视图可导入)

pytestmark = pytest.mark.django_db


class TestNormalizeRedirectUri:
    """无害差异归一化：尾斜杠 / 大小写 / 默认端口 / 多余斜杠。"""

    def test_trailing_slash_equivalent(self):
        assert normalize_redirect_uri("https://a.com/cb/") == normalize_redirect_uri("https://a.com/cb")

    def test_double_slash_in_path(self):
        # NewAPI ServerAddress 带尾斜杠时会拼出 //oauth/...
        assert normalize_redirect_uri("https://a.com//oauth/cb") == normalize_redirect_uri("https://a.com/oauth/cb")

    def test_host_case_insensitive(self):
        assert normalize_redirect_uri("https://AIAPI.Example.com/cb") == normalize_redirect_uri("https://aiapi.example.com/cb")

    def test_default_port_stripped(self):
        assert normalize_redirect_uri("https://a.com:443/cb") == normalize_redirect_uri("https://a.com/cb")
        assert normalize_redirect_uri("http://a.com:80/cb") == normalize_redirect_uri("http://a.com/cb")

    def test_different_host_not_equivalent(self):
        assert normalize_redirect_uri("https://aiapi.els.edu.rs/cb") != normalize_redirect_uri(
            "https://aiapi.elsworld.cn:8443/cb"
        )

    def test_different_path_not_equivalent(self):
        assert normalize_redirect_uri("https://a.com/cb") != normalize_redirect_uri("https://a.com/other")


class TestModelHelperMultiValue:
    def _make_app(self, **kwargs) -> OAuth2Application:
        from django.contrib.auth.hashers import make_password

        defaults = dict(
            name="Norm App",
            client_id=generate_client_id(),
            client_secret=make_password("secret"),
            redirect_uri="https://aiapi.elsworld.cn:8443/oauth/starlightmail",
            redirect_uris=["https://aiapi.els.edu.rs/oauth/starlightmail"],
            allowed_scopes=["openid", "profile", "email"],
            is_active=True,
        )
        defaults.update(kwargs)
        return OAuth2Application.objects.create(**defaults)

    def test_normalized_variant_of_extra_allowed(self):
        app = _make_app()
        # ServerAddress 尾斜杠导致的双斜杠变体也应放行
        assert app.is_allowed_redirect_uri("https://aiapi.elsworld.cn:8443//oauth/starlightmail")

    def test_unknown_host_still_rejected_after_normalization(self):
        app = _make_app()
        assert not app.is_allowed_redirect_uri("https://evil.example.com/oauth/starlightmail")


BASE = "http://localhost:3000/callback"
EXTRA_A = "https://aiapi.elsworld.cn:8443/oauth/starlightmail"
EXTRA_B = "https://mirror.example.com/cb"


def _make_app(**kwargs) -> OAuth2Application:
    from django.contrib.auth.hashers import make_password

    defaults = dict(
        name="Multi-Redirect App",
        client_id=generate_client_id(),
        client_secret=make_password("secret"),
        redirect_uri=BASE,
        redirect_uris=[EXTRA_A, EXTRA_B],
        allowed_scopes=["profile", "email"],
        is_active=True,
    )
    defaults.update(kwargs)
    return OAuth2Application.objects.create(**defaults)


def _authorize_params(app: OAuth2Application, redirect_uri: str) -> dict:
    return {
        "client_id": app.client_id,
        "redirect_uri": redirect_uri,
        "scope": "profile email",
        "state": "xyz",
        "response_type": "code",
    }


class TestModelHelper:

    def test_primary_uri_allowed(self):
        app = _make_app()
        assert app.is_allowed_redirect_uri(BASE)

    def test_extra_uri_allowed(self):
        app = _make_app()
        assert app.is_allowed_redirect_uri(EXTRA_A)
        assert app.is_allowed_redirect_uri(EXTRA_B)

    def test_unknown_uri_rejected(self):
        app = _make_app()
        assert not app.is_allowed_redirect_uri("https://evil.example.com/cb")

    def test_prefix_match_is_not_enough(self):
        """路径扩展仍拒绝；尾斜杠属无害差异，归一化后放行。"""
        app = _make_app()
        assert not app.is_allowed_redirect_uri(BASE + "/extra")
        assert not app.is_allowed_redirect_uri("https://aiapi.elsworld.cn:8443/oauth/starlightmail2")
        assert app.is_allowed_redirect_uri(EXTRA_A + "/")

    def test_empty_rejected(self):
        app = _make_app()
        assert not app.is_allowed_redirect_uri("")
        assert not app.is_allowed_redirect_uri(None)

    def test_whitespace_in_config_tolerated(self):
        app = _make_app(redirect_uris=["  " + EXTRA_A + "  ", ""])
        assert app.is_allowed_redirect_uri(EXTRA_A)


class TestAuthorizeEndpointMultiRedirect:

    def test_get_info_accepts_extra_redirect(self, client):
        app = _make_app()
        resp = client.get("/oauth/authorize", _authorize_params(app, EXTRA_A))
        assert resp.status_code == 200
        data = resp.json()
        assert data["redirect_uri"] == EXTRA_A

    def test_get_info_still_rejects_unknown(self, client):
        app = _make_app()
        resp = client.get(
            "/oauth/authorize",
            _authorize_params(app, "https://evil.example.com/cb"),
        )
        assert resp.status_code == 400
        assert resp.json()["error_description"] == "redirect_uri mismatch"

    def test_post_decision_accepts_extra_redirect(self, client, test_user, user_session):
        from django.test import Client as _C

        app = _make_app()
        # 模拟已登录用户：直接构造带会话的请求头
        auth_header = {"HTTP_AUTHORIZATION": f"Bearer {user_session.id}"} \
            if False else {}

        # 走 get_authenticated_user 的路径需要 mail 会话；这里用 patch 注入用户
        from unittest.mock import patch
        with patch(
            "apps.oauth2.user_views.get_authenticated_user", return_value=test_user
        ):
            resp = Client(enforce_csrf_checks=False).post(
                "/oauth/authorize",
                data=json.dumps({
                    "client_id": app.client_id,
                    "redirect_uri": EXTRA_B,
                    "scope": "profile email",
                    "state": "xyz",
                    "approved": True,
                }),
                content_type="application/json",
                **auth_header,
            )
        assert resp.status_code == 200, resp.content
        body = resp.json()
        assert body["redirect_url"].startswith(EXTRA_B + "?code=")
