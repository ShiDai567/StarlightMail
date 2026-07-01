"""
oauth2 模块 — 模型层单元测试
"""

import json
import pytest
import datetime

from django.contrib.auth.hashers import make_password, check_password
from django.utils import timezone

from apps.accounts.crypto import encrypt
from apps.accounts.models import User
from apps.oauth2.models import (
    OAuth2Application,
    OAuth2AuthorizationCode,
    OAuth2AccessToken,
    OAuth2RefreshToken,
    OAuth2UserAuthorization,
    generate_token,
    generate_client_id,
    resolve_nested_path,
    apply_field_mapping,
)

pytestmark = pytest.mark.django_db


class TestHelperFunctions:

    def test_generate_token_length(self):
        token = generate_token()
        assert len(token) == 64

    def test_generate_token_unique(self):
        assert generate_token() != generate_token()

    def test_generate_client_id_length(self):
        cid = generate_client_id()
        assert len(cid) == 32

    def test_resolve_nested_path_basic(self):
        data = {"a": {"b": {"c": 42}}}
        assert resolve_nested_path(data, "a.b.c") == 42

    def test_resolve_nested_path_missing(self):
        data = {"a": 1}
        assert resolve_nested_path(data, "x.y", "default") == "default"

    def test_resolve_nested_path_list(self):
        data = {"items": [10, 20, 30]}
        assert resolve_nested_path(data, "items.1") == 20

    def test_resolve_nested_path_empty_path(self):
        assert resolve_nested_path({"a": 1}, "") == {"a": 1}

    def test_apply_field_mapping_simple(self, test_user):
        result = apply_field_mapping(
            user_info={},
            user=test_user,
            field_mapping={"sub": "id", "email": "email"},
        )
        assert result["sub"] == str(test_user.id)
        assert result["email"] == test_user.email

    def test_apply_field_mapping_display_name(self, test_user):
        test_user.nickname = "星夜"
        test_user.save(update_fields=["nickname"])
        result = apply_field_mapping(
            user_info={},
            user=test_user,
            field_mapping={"name": "display_name"},
        )
        assert result["name"] == "星夜"

    def test_apply_field_mapping_unknown_field(self, test_user):
        result = apply_field_mapping(
            user_info={"remote_id": 999},
            user=test_user,
            field_mapping={"rid": "remote_id"},
        )
        assert result["rid"] == 999


class TestOAuth2ApplicationModel:

    def test_str(self, oauth2_app):
        assert oauth2_app.name in str(oauth2_app)

    def test_check_secret(self, oauth2_app):
        assert oauth2_app.check_secret("test_client_secret") is True
        assert oauth2_app.check_secret("wrong_secret") is False


class TestOAuth2UserAuthorizationModel:

    def test_is_valid(self, oauth2_app, test_user):
        auth = OAuth2UserAuthorization.objects.create(
            user=test_user,
            application=oauth2_app,
            granted_scopes=["profile"],
            is_active=True,
        )
        assert auth.is_valid is True

    def test_is_valid_false_when_revoked(self, oauth2_app, test_user):
        auth = OAuth2UserAuthorization.objects.create(
            user=test_user,
            application=oauth2_app,
            granted_scopes=["profile"],
            is_active=True,
            revoked_at=timezone.now(),
        )
        assert auth.is_valid is False

    def test_revoke(self, oauth2_app, test_user):
        auth = OAuth2UserAuthorization.objects.create(
            user=test_user,
            application=oauth2_app,
            granted_scopes=["profile"],
            is_active=True,
        )
        auth.revoke()
        auth.refresh_from_db()
        assert auth.is_active is False
        assert auth.revoked_at is not None


class TestOAuth2AuthorizationCodeModel:

    def test_is_expired_false(self, auth_code):
        assert auth_code.is_expired is False

    def test_is_expired_true(self, expired_auth_code):
        assert expired_auth_code.is_expired is True


class TestOAuth2AccessTokenModel:

    def test_is_valid(self, access_token):
        assert access_token.is_valid is True

    def test_is_expired(self, expired_access_token):
        assert expired_access_token.is_expired is True

    def test_is_valid_false_when_revoked(self, revoked_access_token):
        assert revoked_access_token.is_valid is False

    def test_revoke(self, access_token):
        access_token.revoke()
        access_token.refresh_from_db()
        assert access_token.revoked_at is not None
        assert access_token.is_valid is False


class TestOAuth2RefreshTokenModel:

    def test_is_valid(self, refresh_token):
        assert refresh_token.is_valid is True

    def test_revoke(self, refresh_token):
        refresh_token.revoke()
        refresh_token.refresh_from_db()
        assert refresh_token.revoked_at is not None
        assert refresh_token.is_valid is False
