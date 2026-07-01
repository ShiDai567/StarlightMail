"""
账号业务服务层

承载：
- 登录主流程（IMAP 验证 → 状态机判定 → 创建/激活 User → 颁发 Session）
- 激活流程（使用 activation_token 设置 webmail 密码）
- 当前会话解析（Bearer Token → User/UserSession/IMAP password）

视图层只做参数解析 + 响应序列化。
"""

from __future__ import annotations

import datetime
import logging
import threading
from dataclasses import dataclass
from typing import Optional, Tuple

from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.utils import timezone

from apps.accounts.crypto import decrypt, encrypt
from apps.accounts.models import ActivationToken, User, UserSession
from apps.mail.services import IMAPConnectionPool, IMAPMailService

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# 错误类型（视图层映射为 HTTP 状态码）
# ---------------------------------------------------------------------------

class AuthError(Exception):
    """所有账号域可恢复错误的基类。"""

    code: str = "auth_error"

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


class InvalidCredentials(AuthError):
    code = "authentication_failed"


class AccountDisabled(AuthError):
    code = "account_disabled"


class InvalidActivationToken(AuthError):
    code = "invalid_activation_token"


class WeakPassword(AuthError):
    code = "weak_password"


# ---------------------------------------------------------------------------
# 数据对象
# ---------------------------------------------------------------------------

@dataclass
class LoginOutcome:
    """登录结果。"""
    user: User
    session: UserSession
    status: str  # 'active' | 'pending'
    activation_token: Optional[str] = None  # 仅 pending 时有值


# ---------------------------------------------------------------------------
# 登录主流程（doc/pro.md §6.A）
# ---------------------------------------------------------------------------

def login_with_imap_credentials(email: str, password: str) -> LoginOutcome:
    """
    完整登录流程：

    1. 拿 (email, password) 试连 IMAP
       - 失败 → InvalidCredentials
    2. 查询本地 user
       - 不存在 / status='pending'：
           加密 password 写入 imap_password_encrypted，
           创建 User(status='pending')，
           返回 activation_token（前端跳设置密码页）
       - status='active'：
           校验 webmail_password_hash
           - 通过 → 颁发 session
           - 失败 → InvalidCredentials
       - status='disabled'：
           → AccountDisabled
    3. 颁发 session，更新 last_login_at

    返回值 LoginOutcome，视图层根据 status 字段决定响应形态。
    """
    email_normalized = (email or "").strip().lower()
    if not email_normalized or "@" not in email_normalized:
        raise InvalidCredentials("invalid_email", "邮箱格式不正确")

    # ---- 1. IMAP 验证 ---------------------------------------------------
    try:
        conn = IMAPConnectionPool.get_connection(email_normalized, password)
        try:
            conn.logout()
        except Exception:
            pass
        IMAPConnectionPool.close_connection(email_normalized)
    except Exception as e:
        logger.info("IMAP auth failed for %s: %s", email_normalized, e)
        raise InvalidCredentials(
            "authentication_failed",
            "邮箱或授权码错误",
        ) from e

    # ---- 2. 状态机 -------------------------------------------------------
    with transaction.atomic():
        user = (
            User.objects.select_for_update()
            .filter(email_address=email_normalized)
            .first()
        )

        encrypted_imap_pwd = encrypt(password)

        if user is None:
            user = User.objects.create(
                email_address=email_normalized,
                imap_password_encrypted=encrypted_imap_pwd,
                status=User.STATUS_PENDING,
                is_active=True,
            )
            logger.info("Created pending user %s", email_normalized)

            try:
                from apps.mail.services import IMAPMailService
                IMAPMailService._ensure_default_folders(user)
            except Exception as e:
                logger.warning("Failed to pre-create default folders: %s", e)
        elif user.status == User.STATUS_ACTIVE:
            if user.webmail_password_hash:
                if not check_password(password, user.webmail_password_hash):
                    raise InvalidCredentials(
                        "authentication_failed",
                        "邮箱或授权码错误",
                    )
            user.imap_password_encrypted = encrypted_imap_pwd
            user.save(update_fields=["imap_password_encrypted"])
        elif user.status == User.STATUS_PENDING:
            user.imap_password_encrypted = encrypted_imap_pwd
            user.save(update_fields=["imap_password_encrypted"])
        elif user.status == User.STATUS_DISABLED or not user.is_active:
            raise AccountDisabled("account_disabled", "账号已被禁用")

        # ---- 3. 颁发 session --------------------------------------------
        session = UserSession.objects.create(
            user=user,
            email=user.email_address,
            imap_password_encrypted=encrypted_imap_pwd,
            expires_at=timezone.now()
            + datetime.timedelta(seconds=__session_ttl()),
            ip_address=None,
            user_agent="",
        )
        user.last_login_at = timezone.now()
        user.save(update_fields=["last_login_at"])

    # ---- 4. 后台首次全量同步（不阻塞登录） -----------------------------
    def _bg_bootstrap():
        try:
            IMAPMailService.bootstrap_for_user(user=user, password=password)
        except Exception as e:
            logger.warning("Initial sync failed for %s: %s", email_normalized, e)

    t = threading.Thread(target=_bg_bootstrap, daemon=True)
    t.start()

    # ---- 5. pending → 颁发 activation_token ----------------------------
    if user.status == User.STATUS_PENDING:
        raw, _ = ActivationToken.issue(user)
        return LoginOutcome(
            user=user,
            session=session,
            status=User.STATUS_PENDING,
            activation_token=raw,
        )

    return LoginOutcome(user=user, session=session, status=User.STATUS_ACTIVE)


# ---------------------------------------------------------------------------
# 激活流程（设置 webmail 密码）
# ---------------------------------------------------------------------------

def activate_user(activation_token: str, new_password: str) -> Tuple[User, UserSession]:
    """
    校验 activation_token → 写入 webmail_password_hash → 切到 active。
    同时下发一个新的 access_token 供前端继续使用。
    """
    if not new_password or len(new_password) < 8:
        raise WeakPassword("weak_password", "密码长度至少 8 位")

    with transaction.atomic():
        record = ActivationToken.consume(activation_token)
        if record is None:
            raise InvalidActivationToken(
                "invalid_activation_token",
                "激活链接无效或已过期，请重新登录",
            )
        user = (
            User.objects.select_for_update()
            .get(pk=record.user_id)
        )
        if user.status != User.STATUS_PENDING:
            raise InvalidActivationToken(
                "invalid_activation_token",
                "账号已激活，无需重复设置",
            )

        user.mark_active(make_password(new_password))

        # 复用 session 时长，下发新 session
        imap_pwd_plain = decrypt(user.imap_password_encrypted)
        new_session = UserSession.objects.create(
            user=user,
            email=user.email_address,
            imap_password_encrypted=user.imap_password_encrypted,
            expires_at=timezone.now()
            + datetime.timedelta(seconds=__session_ttl()),
        )

    logger.info("User %s activated", user.email_address)
    return user, new_session


# ---------------------------------------------------------------------------
# 当前会话解析（供 mail.views 复用）
# ---------------------------------------------------------------------------

@dataclass
class ResolvedSession:
    user: User
    email: str
    imap_password: str
    session: UserSession


def resolve_bearer_token(auth_header: str) -> Optional[ResolvedSession]:
    """
    从 Authorization 头解析 Bearer Token，返回 (user, email, imap_password) 或 None。
    """
    if not auth_header or not auth_header.startswith("Bearer "):
        return None
    token = auth_header.split(" ", 1)[1].strip()
    if not token:
        return None
    try:
        session = (
            UserSession.objects.select_related("user")
            .get(id=token)
        )
    except (UserSession.DoesNotExist, Exception):
        return None
    if session.is_expired:
        return None
    if not session.user.is_active or session.user.status == User.STATUS_DISABLED:
        return None

    # 滑动续期（节流：只在剩余时间不足一半时才更新）
    half = __session_ttl() // 2
    remaining = (session.expires_at - timezone.now()).total_seconds()
    if remaining < half:
        session.touch()

    return ResolvedSession(
        user=session.user,
        email=session.email,
        imap_password=decrypt(session.imap_password_encrypted),
        session=session,
    )


def logout_session(token: str) -> bool:
    """撤销会话。返回是否成功找到并删除。"""
    if not token:
        return False
    deleted, _ = UserSession.objects.filter(id=token).delete()
    return deleted > 0


# ---------------------------------------------------------------------------
# 工具
# ---------------------------------------------------------------------------

def __session_ttl() -> int:
    from django.conf import settings
    return settings.SESSION_DEFAULT_TTL_SECONDS
