"""
Pytest 全局配置与公共 fixtures（按 doc/pro.md 新模型适配）
"""

import os
import datetime
import uuid
from unittest.mock import patch, MagicMock

import django
import pytest
from django.conf import settings
from django.utils import timezone

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "core.settings")
django.setup()

from django.contrib.auth.hashers import make_password  # noqa: E402

from apps.accounts.models import ActivationToken, User, UserSession  # noqa: E402
from apps.admin.models import AdminUser, AdminSession  # noqa: E402
from apps.mail.models import (  # noqa: E402
    Attachment,
    Email,
    EmailContent,
    MailFolder,
)
from apps.accounts.crypto import encrypt  # noqa: E402
from apps.oauth2.models import (  # noqa: E402
    OAuth2AccessToken,
    OAuth2Application,
    OAuth2AuthorizationCode,
    OAuth2RefreshToken,
    OAuth2UserAuthorization,
    generate_client_id,
    generate_token,
)


# ---------------------------------------------------------------------------
# HTTP / IMAP
# ---------------------------------------------------------------------------

@pytest.fixture
def client():
    from django.test import Client
    return Client()


@pytest.fixture
def api_client():
    from rest_framework.test import APIClient
    return APIClient()


@pytest.fixture
def mock_imap(monkeypatch):
    mock = MagicMock()
    mock.login.return_value = ("OK", [b"logged in"])
    mock.list.return_value = (
        "OK",
        [
            b'(\\HasChildren) "/" "INBOX"',
            b'(\\HasNoChildren \\Sent) "/" "Sent"',
            b'(\\HasNoChildren \\Drafts) "/" "Drafts"',
            b'(\\HasNoChildren \\Junk) "/" "Junk"',
        ],
    )
    mock.select.return_value = ("OK", [b"1"])
    mock.search.return_value = ("OK", [b"1 2 3"])
    mock.fetch.return_value = ("OK", [(b"1", {b"BODY[TEXT]": b"Test body"})])
    mock.status.return_value = ("OK", [b'("INBOX" (UIDVALIDITY 1) (UIDNEXT 100))'])
    return mock


# ---------------------------------------------------------------------------
# 用户 / 会话 / 激活
# ---------------------------------------------------------------------------

@pytest.fixture
def test_user():
    user, _ = User.objects.get_or_create(
        email_address="test@example.com",
        defaults={
            "imap_password_encrypted": encrypt("imap-test-password"),
            "webmail_password_hash": make_password("testpassword"),
            "status": User.STATUS_ACTIVE,
            "is_active": True,
        },
    )
    return user


@pytest.fixture
def another_user():
    user, _ = User.objects.get_or_create(
        email_address="another@example.com",
        defaults={
            "imap_password_encrypted": encrypt("imap-another-password"),
            "webmail_password_hash": make_password("anotherpassword"),
            "status": User.STATUS_ACTIVE,
            "is_active": True,
        },
    )
    return user


@pytest.fixture
def pending_user():
    """首次登录后还未设置 webmail 密码的用户。"""
    user, _ = User.objects.get_or_create(
        email_address="pending@example.com",
        defaults={
            "imap_password_encrypted": encrypt("imap-pending-password"),
            "webmail_password_hash": None,
            "status": User.STATUS_PENDING,
            "is_active": True,
        },
    )
    return user


@pytest.fixture
def user_session(test_user):
    return UserSession.objects.create(
        user=test_user,
        email=test_user.email_address,
        imap_password_encrypted=encrypt("imap-test-password"),
        expires_at=timezone.now() + datetime.timedelta(hours=24),
        ip_address="127.0.0.1",
    )


@pytest.fixture
def expired_session(test_user):
    return UserSession.objects.create(
        user=test_user,
        email=test_user.email_address,
        imap_password_encrypted=encrypt("imap-test-password"),
        expires_at=timezone.now() - datetime.timedelta(hours=1),
        ip_address="127.0.0.1",
    )


@pytest.fixture
def activation_token(pending_user):
    raw, _ = ActivationToken.issue(pending_user, ttl_seconds=600)
    return raw


@pytest.fixture
def auth_headers(user_session):
    return {"HTTP_AUTHORIZATION": f"Bearer {user_session.id}"}


# ---------------------------------------------------------------------------
# 邮件 fixtures
# ---------------------------------------------------------------------------

@pytest.fixture
def inbox_folder(test_user):
    folder, _ = MailFolder.objects.get_or_create(
        user=test_user, path="INBOX",
        defaults={
            "name": "收件箱",
            "kind": MailFolder.KIND_INBOX,
            "uid_validity": 1,
            "uid_next": 1,
        },
    )
    return folder


@pytest.fixture
def sent_folder(test_user):
    folder, _ = MailFolder.objects.get_or_create(
        user=test_user, path="Sent",
        defaults={
            "name": "已发送",
            "kind": MailFolder.KIND_SENT,
            "uid_validity": 1,
            "uid_next": 1,
        },
    )
    return folder


@pytest.fixture
def sample_inbox_mails(test_user, inbox_folder):
    mails = []
    for i in range(5):
        email_obj = Email.objects.create(
            user=test_user,
            folder=inbox_folder,
            msg_uid=100 + i,
            subject=f"Test Subject {i}",
            from_address=f"sender{i}@example.com",
            from_name=f"Sender {i}",
            to_addresses=test_user.email_address,
            mail_date=timezone.now() - datetime.timedelta(hours=i),
            is_read=(i % 2 == 0),
            size=1024,
        )
        EmailContent.objects.create(
            email=email_obj,
            body_text=f"Body text {i}" * 20,
            body_html=f"<p>Body text {i}</p>",
        )
        mails.append(email_obj)
    return mails


@pytest.fixture
def sample_sent_mails(test_user, sent_folder):
    mails = []
    for i in range(3):
        email_obj = Email.objects.create(
            user=test_user,
            folder=sent_folder,
            msg_uid=200 + i,
            subject=f"Sent Subject {i}",
            from_address=test_user.email_address,
            to_addresses=f"recipient{i}@example.com",
            mail_date=timezone.now() - datetime.timedelta(hours=i),
            is_read=True,
            size=512,
        )
        EmailContent.objects.create(
            email=email_obj,
            body_text=f"Sent body {i}",
        )
        mails.append(email_obj)
    return mails


# ---------------------------------------------------------------------------
# OAuth2 fixtures（保持兼容，oauth2 部分不动）
# ---------------------------------------------------------------------------

@pytest.fixture
def oauth2_app(test_user):
    from django.contrib.auth.hashers import make_password
    app = OAuth2Application.objects.create(
        name="Test OAuth2 Application",
        client_id=generate_client_id(),
        client_secret=make_password("test_client_secret"),
        redirect_uri="http://localhost:3000/callback",
        allowed_scopes=["profile", "email", "mail:read"],
        owner=test_user,
        is_active=True,
    )
    return app


@pytest.fixture
def oauth2_another_app(another_user):
    from django.contrib.auth.hashers import make_password
    app = OAuth2Application.objects.create(
        name="Another OAuth2 Application",
        client_id=generate_client_id(),
        client_secret=make_password("another_client_secret"),
        redirect_uri="http://localhost:3001/callback",
        allowed_scopes=["profile"],
        owner=another_user,
        is_active=True,
    )
    return app


@pytest.fixture
def auth_code(oauth2_app, test_user):
    return OAuth2AuthorizationCode.objects.create(
        code=generate_token()[:32],
        application=oauth2_app,
        user=test_user,
        redirect_uri="http://localhost:3000/callback",
        scope="profile email",
        expires_at=timezone.now() + datetime.timedelta(minutes=10),
    )


@pytest.fixture
def expired_auth_code(oauth2_app, test_user):
    return OAuth2AuthorizationCode.objects.create(
        code=generate_token()[:32],
        application=oauth2_app,
        user=test_user,
        redirect_uri="http://localhost:3000/callback",
        scope="profile email",
        expires_at=timezone.now() - datetime.timedelta(minutes=1),
    )


@pytest.fixture
def access_token(oauth2_app, test_user):
    return OAuth2AccessToken.objects.create(
        token=generate_token(),
        application=oauth2_app,
        user=test_user,
        scope="profile email",
        expires_at=timezone.now() + datetime.timedelta(hours=1),
    )


@pytest.fixture
def expired_access_token(oauth2_app, test_user):
    return OAuth2AccessToken.objects.create(
        token=generate_token(),
        application=oauth2_app,
        user=test_user,
        scope="profile email",
        expires_at=timezone.now() - datetime.timedelta(hours=1),
    )


@pytest.fixture
def revoked_access_token(oauth2_app, test_user):
    return OAuth2AccessToken.objects.create(
        token=generate_token(),
        application=oauth2_app,
        user=test_user,
        scope="profile email",
        expires_at=timezone.now() + datetime.timedelta(hours=1),
        revoked_at=timezone.now(),
    )


@pytest.fixture
def refresh_token(oauth2_app, test_user):
    return OAuth2RefreshToken.objects.create(
        token=generate_token(),
        application=oauth2_app,
        user=test_user,
        scope="profile email",
        expires_at=timezone.now() + datetime.timedelta(days=7),
    )


# ---------------------------------------------------------------------------
# 管理员账号 fixtures（独立于邮箱用户体系）
# ---------------------------------------------------------------------------

@pytest.fixture
def admin_user():
    admin = AdminUser.objects.create(
        username="test_admin",
        nickname="测试管理员",
        is_active=True,
    )
    admin.set_password("admin_test_password")
    admin.save()
    return admin


@pytest.fixture
def disabled_admin_user():
    admin = AdminUser.objects.create(
        username="disabled_admin",
        nickname="已禁用管理员",
        is_active=False,
    )
    admin.set_password("disabled_admin_password")
    admin.save()
    return admin


@pytest.fixture
def admin_session(admin_user):
    return AdminSession.objects.create(
        admin_user=admin_user,
        username=admin_user.username,
        expires_at=timezone.now() + datetime.timedelta(hours=24),
        ip_address="127.0.0.1",
    )


@pytest.fixture
def expired_admin_session(admin_user):
    return AdminSession.objects.create(
        admin_user=admin_user,
        username=admin_user.username,
        expires_at=timezone.now() - datetime.timedelta(hours=1),
        ip_address="127.0.0.1",
    )


@pytest.fixture
def admin_auth_headers(admin_session):
    return {"HTTP_AUTHORIZATION": f"Bearer {admin_session.id}"}
