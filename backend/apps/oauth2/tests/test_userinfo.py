"""
/oauth/userinfo 端点回归测试。

背景：默认字段映射曾写成 "display_name" / "email"，而 accounts.User 的真实
字段是 nickname / email_address，getattr 静默返回 None，导致第三方应用
拿到空的用户信息（"获取用户信息为空"）。
"""

from datetime import timedelta

from django.test import Client
from django.utils import timezone

import pytest

from apps.accounts.models import User
from apps.oauth2.models import OAuth2AccessToken, OAuth2Application

pytestmark = pytest.mark.django_db


def _make_user(**kwargs) -> User:
    defaults = dict(
        email_address="shidai@els.edu.rs",
        nickname="时序",
        imap_password_encrypted="x",
        status=User.STATUS_ACTIVE,
    )
    defaults.update(kwargs)
    return User.objects.create(**defaults)


def _make_token(user: User, scope: str = "openid profile email",
                field_mapping: dict | None = None) -> OAuth2AccessToken:
    app = OAuth2Application.objects.create(
        name="AI2API",
        field_mapping=field_mapping or {},
        allowed_scopes=["openid", "profile", "email"],
    )
    return OAuth2AccessToken.objects.create(
        application=app,
        user=user,
        scope=scope,
        expires_at=timezone.now() + timedelta(hours=1),
    )


class TestUserInfoView:

    def test_default_mapping_returns_real_fields(self):
        """默认映射必须返回真实的昵称与邮箱（旧版本返回全空）。"""
        user = _make_user()
        tok = _make_token(user)

        resp = Client().get(
            "/oauth/userinfo",
            HTTP_AUTHORIZATION=f"Bearer {tok.token}",
        )
        assert resp.status_code == 200
        data = resp.json()
        # NewAPI 契约：sub 与 email 必须同时非空
        assert data["sub"] == str(user.id)
        assert data["name"] == "时序"
        assert data["email"] == "shidai@els.edu.rs"
        assert data["email_verified"] is True
        # NewAPI 用 preferred_username 作为候选登录名
        assert data["preferred_username"] == "shidai"
        assert data["scope"] == "openid profile email"

    def test_nickname_empty_preferred_username_falls_back(self):
        """昵称为空时 preferred_username/name 回退，绝不为空。"""
        user = _make_user(nickname="")
        tok = _make_token(user)

        data = Client().get(
            "/oauth/userinfo",
            HTTP_AUTHORIZATION=f"Bearer {tok.token}",
        ).json()
        assert data["name"]
        assert data["preferred_username"]
        assert data["email"]

    def test_legacy_wrong_mapping_still_falls_back(self):
        """即使应用配置里存了旧的字符串映射（display_name/email），也要兜底非空。"""
        user = _make_user(nickname="")
        tok = _make_token(user, field_mapping={
            "sub": "id", "name": "display_name", "email": "email",
        })

        resp = Client().get(
            "/oauth/userinfo",
            HTTP_AUTHORIZATION=f"Bearer {tok.token}",
        )
        data = resp.json()
        # display_name 属性：昵称为空时回退邮箱；email 兼容属性指向 email_address
        assert data["name"] == "shidai@els.edu.rs"
        assert data["email"] == "shidai@els.edu.rs"

    def test_object_style_mapping_no_500(self):
        """对象格式映射（{scope, field}）曾被旧实现当属性名传给 getattr 导致 500。"""
        user = _make_user()
        tok = _make_token(user, field_mapping={
            "sub": "id",
            "name": {"scope": "profile", "field": "nickname"},
            "email": {"scope": "email", "field": "email_address"},
        })

        resp = Client().get(
            "/oauth/userinfo",
            HTTP_AUTHORIZATION=f"Bearer {tok.token}",
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["name"] == "时序"
        assert data["email"] == "shidai@els.edu.rs"

    def test_object_style_mapping_scope_mismatch_falls_back(self):
        """对象格式映射声明的 scope 未被授权时：不泄露该字段（OIDC 语义）。"""
        user = _make_user()
        tok = _make_token(user, scope="openid email", field_mapping={
            "name": {"scope": "profile", "field": "nickname"},  # profile 未授权
        })

        data = Client().get(
            "/oauth/userinfo",
            HTTP_AUTHORIZATION=f"Bearer {tok.token}",
        ).json()
        assert "name" not in data
        assert data["sub"] == str(user.id)

    def test_scope_limits_fields(self):
        user = _make_user()
        tok = _make_token(user, scope="openid")

        data = Client().get(
            "/oauth/userinfo",
            HTTP_AUTHORIZATION=f"Bearer {tok.token}",
        ).json()
        assert "name" not in data
        assert "email" not in data
        assert data["sub"] == str(user.id)

    def test_invalid_token_401(self):
        resp = Client().get(
            "/oauth/userinfo",
            HTTP_AUTHORIZATION="Bearer nonexistent-token",
        )
        assert resp.status_code == 401

    def test_missing_header_401(self):
        assert Client().get("/oauth/userinfo").status_code == 401
