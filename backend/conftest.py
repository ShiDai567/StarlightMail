"""
Pytest 全局配置与公共 fixtures
"""

import pytest
import os
import datetime
from unittest.mock import patch, MagicMock
import uuid

import django
from django.conf import settings

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "core.settings")

# ---------------------------------------------------------------------------
# Django 启动
# ---------------------------------------------------------------------------

django.setup()

from django.utils import timezone
from django.contrib.auth.hashers import make_password

from apps.accounts.models import User, UserSession
from apps.oauth2.models import (
    OAuth2Application,
    OAuth2AuthorizationCode,
    OAuth2AccessToken,
    OAuth2RefreshToken,
    OAuth2UserAuthorization,
    generate_client_id,
    generate_token,
)
from apps.mail.models import UserMailAccount, SyncedMail, MailContact


# ---------------------------------------------------------------------------
# 公共 Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture
def client():
    """Django TestClient"""
    from django.test import Client
    return Client()


@pytest.fixture
def api_client():
    """Django REST framework APIClient"""
    from rest_framework.test import APIClient
    return APIClient()


@pytest.fixture
def mock_imap(monkeypatch):
    """Mock IMAP 连接"""
    from unittest.mock import MagicMock
    mock = MagicMock()
    mock.login.return_value = ("OK", [b"logged in"])
    mock.list.return_value = ("OK", [b'(\\HasChildren) "/" "INBOX"',
        b'(\\HasNoChildren \\Sent) "/" "Sent"',
        b'(\\HasNoChildren \\Drafts) "/" "Drafts"',
        b'(\\HasNoChildren \\Junk) "/" "Junk"'])
    mock.select.return_value = ("OK", [b"1"])
    mock.search.return_value = ("OK", [b"1 2 3"])
    # 模拟 fetch 返回的邮件数据
    mock.fetch.return_value = ("OK", [(b"1", {b"BODY[TEXT]": b"Test email body"})])
    return mock


# ---------------------------------------------------------------------------
# 用户 Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture
def test_user():
    """创建一个测试用户"""
    user, _ = User.objects.get_or_create(
        email="test@example.com",
        defaults={
            "username": "testuser",
            "display_name": "Test User",
            "password": make_password("testpassword"),
        }
    )
    return user


@pytest.fixture
def another_user():
    """创建另一个测试用户（用于越权测试）"""
    user, _ = User.objects.get_or_create(
        email="another@example.com",
        defaults={
            "username": "anotheruser",
            "display_name": "Another User",
            "password": make_password("anotherpassword"),
        }
    )
    return user


@pytest.fixture
def user_session(test_user):
    """创建测试用户的登录会话"""
    session = UserSession.objects.create(
        user=test_user,
        email=test_user.email,
        password_encrypted="encrypted_test_password",
        expires_at=timezone.now() + datetime.timedelta(hours=24),
        ip_address="127.0.0.1",
    )
    return session


@pytest.fixture
def expired_session(test_user):
    """创建已过期的会话"""
    session = UserSession.objects.create(
        user=test_user,
        email=test_user.email,
        password_encrypted="encrypted_test_password",
        expires_at=timezone.now() - datetime.timedelta(hours=1),
        ip_address="127.0.0.1",
    )
    return session


@pytest.fixture
def auth_headers(user_session):
    """返回认证请求头"""
    return {
        "HTTP_AUTHORIZATION": f"Bearer {user_session.id}",
    }


# ---------------------------------------------------------------------------
# 邮件 Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture
def mail_account(test_user):
    """创建用户邮箱账号"""
    account, _ = UserMailAccount.objects.get_or_create(
        email=test_user.email,
        user=test_user,
        defaults={
            "is_primary": True,
            "is_first_synced": True,
        }
    )
    return account


@pytest.fixture
def sample_inbox_mails(mail_account):
    """创建收件箱测试数据"""
    mails = []
    for i in range(5):
        mail = SyncedMail.objects.create(
            user_account=mail_account,
            imap_uid=f"uid_{i}",
            folder="INBOX",
            subject=f"Test Subject {i}",
            sender=f"sender{i}@example.com",
            recipients=mail_account.email,
            body_preview=f"Preview text {i}" * 10,
            body_text=f"Body text {i}" * 20,
            is_read=(i % 2 == 0),
            is_deleted=False,
        )
        mails.append(mail)
    return mails


@pytest.fixture
def sample_sent_mails(mail_account):
    """创建已发送邮件测试数据"""
    mails = []
    for i in range(3):
        mail = SyncedMail.objects.create(
            user_account=mail_account,
            imap_uid=f"sent_uid_{i}",
            folder="Sent",
            subject=f"Sent Subject {i}",
            sender=mail_account.email,
            recipients=f"recipient{i}@example.com",
            body_preview=f"Sent preview {i}" * 10,
            is_read=True,
        )
        mails.append(mail)
    return mails


@pytest.fixture
def sample_draft_mails(mail_account):
    """创建草稿箱测试数据"""
    mails = []
    for i in range(3):
        mail = SyncedMail.objects.create(
            user_account=mail_account,
            imap_uid=f"draft_uid_{i}",
            folder="Drafts",
            subject=f"Draft Subject {i}",
            sender=mail_account.email,
            recipients=f"draft_to{i}@example.com",
            body_preview=f"Draft preview {i}" * 10,
            is_read=True,
        )
        mails.append(mail)
    return mails


@pytest.fixture
def sample_junk_mails(mail_account):
    """创建垃圾邮件测试数据"""
    mails = []
    for i in range(3):
        mail = SyncedMail.objects.create(
            user_account=mail_account,
            imap_uid=f"junk_uid_{i}",
            folder="Junk",
            subject=f"Junk Subject {i}",
            sender=f"spammer{i}@spam.com",
            recipients=mail_account.email,
            body_preview=f"Spam preview {i}" * 10,
            is_read=False,
        )
        mails.append(mail)
    return mails


# ---------------------------------------------------------------------------
# OAuth2 Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture
def oauth2_app(test_user):
    """创建 OAuth2 测试应用"""
    from django.contrib.auth.hashers import make_password
    app = OAuth2Application.objects.create(
        name="Test OAuth2 Application",
        client_secret=make_password("test_client_secret"),
        redirect_uri="http://localhost:3000/callback",
        allowed_scopes=["profile", "email", "mail:read"],
        owner=test_user,
        is_active=True,
    )
    return app


@pytest.fixture
def oauth2_another_app(another_user):
    """创建另一个 OAuth2 测试应用（用于越权测试）"""
    from django.contrib.auth.hashers import make_password
    app = OAuth2Application.objects.create(
        name="Another OAuth2 Application",
        client_secret=make_password("another_client_secret"),
        redirect_uri="http://localhost:3001/callback",
        allowed_scopes=["profile"],
        owner=another_user,
        is_active=True,
    )
    return app


@pytest.fixture
def auth_code(oauth2_app, test_user):
    """创建 OAuth2 授权码"""
    code = OAuth2AuthorizationCode.objects.create(
        code=generate_token()[:32],
        application=oauth2_app,
        user=test_user,
        redirect_uri="http://localhost:3000/callback",
        scope="profile email",
        expires_at=timezone.now() + datetime.timedelta(minutes=10),
    )
    return code


@pytest.fixture
def expired_auth_code(oauth2_app, test_user):
    """创建已过期的 OAuth2 授权码"""
    code = OAuth2AuthorizationCode.objects.create(
        code=generate_token()[:32],
        application=oauth2_app,
        user=test_user,
        redirect_uri="http://localhost:3000/callback",
        scope="profile email",
        expires_at=timezone.now() - datetime.timedelta(minutes=1),
    )
    return code


@pytest.fixture
def access_token(oauth2_app, test_user):
    """创建 OAuth2 访问令牌"""
    token = OAuth2AccessToken.objects.create(
        token=generate_token(),
        application=oauth2_app,
        user=test_user,
        scope="profile email",
        expires_at=timezone.now() + datetime.timedelta(hours=1),
    )
    return token


@pytest.fixture
def expired_access_token(oauth2_app, test_user):
    """创建已过期的 OAuth2 访问令牌"""
    token = OAuth2AccessToken.objects.create(
        token=generate_token(),
        application=oauth2_app,
        user=test_user,
        scope="profile email",
        expires_at=timezone.now() - datetime.timedelta(hours=1),
    )
    return token


@pytest.fixture
def revoked_access_token(oauth2_app, test_user):
    """创建已撤销的 OAuth2 访问令牌"""
    token = OAuth2AccessToken.objects.create(
        token=generate_token(),
        application=oauth2_app,
        user=test_user,
        scope="profile email",
        expires_at=timezone.now() + datetime.timedelta(hours=1),
        revoked_at=timezone.now(),
    )
    return token


@pytest.fixture
def refresh_token(oauth2_app, test_user):
    """创建 OAuth2 刷新令牌"""
    from apps.oauth2.models import OAuth2RefreshToken
    token = OAuth2RefreshToken.objects.create(
        token=generate_token(),
        application=oauth2_app,
        user=test_user,
        scope="profile email",
        expires_at=timezone.now() + datetime.timedelta(days=7),
    )
    return token
