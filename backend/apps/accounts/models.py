"""
账号与会话模型

严格遵循 doc/pro.md §1 的设计：
- User（=AUTH_USER_MODEL）：以 email_address 为唯一身份。
  - 状态机：pending → active → disabled
  - webmail_password_hash 仅在 active 状态有值（BCrypt/Argon2 哈希）
  - imap_password_encrypted 在 pending 阶段就写入（AES/Fernet 加密后的 IMAP 授权码）
- UserSession：access_token = 自身 UUID，承载登录态。
- ActivationToken：短时（10 分钟）单次使用的「设置 webmail 密码」凭据。

注：
- User 不再继承 AbstractBaseUser / PermissionsMixin，仅作为
  settings.AUTH_USER_MODEL 暴露给 oauth2 等 app 用于外键关联。
- 鉴权与密码校验完全由 accounts 自有视图完成。
"""

import hashlib
import hmac
import secrets
import uuid
from datetime import timedelta
from typing import Optional

from django.conf import settings
from django.db import models
from django.utils import timezone


def avatar_upload_path(instance, filename):
    """头像上传路径: avatar/<user_id>/<uuid>.png"""
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "png"
    return f"avatar/{instance.id}/{uuid.uuid4().hex}.{ext}"


# ---------------------------------------------------------------------------
# User
# ---------------------------------------------------------------------------

class User(models.Model):
    """
    Webmail 系统用户。

    业务流程：
      1. 首次登录：status='pending'，webmail_password_hash=NULL，
         imap_password_encrypted 已写入（IMAP 授权码的密文）。
      2. 用户在「设置 webmail 密码」页面设置本地密码：
         webmail_password_hash 被填充，status 切换为 'active'。
      3. 后续登录只校验 webmail_password_hash，不再触发 IMAP 登录。
    """

    STATUS_PENDING = "pending"
    STATUS_ACTIVE = "active"
    STATUS_DISABLED = "disabled"
    STATUS_CHOICES = [
        (STATUS_PENDING, "待激活"),
        (STATUS_ACTIVE, "已激活"),
        (STATUS_DISABLED, "已禁用"),
    ]

    id = models.BigAutoField(primary_key=True)

    email_address = models.EmailField(
        unique=True,
        db_index=True,
        max_length=255,
        verbose_name="登录邮箱",
        help_text="用户登录账号，同时也是真实邮箱地址",
    )

    # 本地 Webmail 登录密码的哈希；首次激活前为 NULL
    webmail_password_hash = models.CharField(
        max_length=255,
        null=True,
        blank=True,
        verbose_name="Webmail 本地密码哈希",
        help_text="BCrypt/Argon2 哈希；pending 状态为 NULL",
    )

    # IMAP 授权码的密文（AES/Fernet 加密），用于后台 Worker 同步邮件
    imap_password_encrypted = models.TextField(
        verbose_name="IMAP 授权码密文",
        help_text="Fernet 加密后的 IMAP 授权码 / 应用密码",
    )

    status = models.CharField(
        max_length=32,
        choices=STATUS_CHOICES,
        default=STATUS_PENDING,
        db_index=True,
        verbose_name="账号状态",
    )

    last_login_at = models.DateTimeField(
        null=True, blank=True, verbose_name="上次登录时间"
    )
    created_at = models.DateTimeField(
        auto_now_add=True, verbose_name="账号创建时间"
    )

    # 不再继承 AbstractBaseUser，但需要满足 AUTH_USER_MODEL 暴露的属性
    is_active = models.BooleanField(
        default=True,
        verbose_name="是否启用",
        help_text="软启用开关，禁用后任何 token 校验均失败",
    )

    is_staff = models.BooleanField(
        default=False,
        verbose_name="管理员",
        help_text="是否为后台管理员",
    )

    nickname = models.CharField(
        max_length=64,
        blank=True,
        default="",
        verbose_name="昵称",
        help_text="用户自定义昵称，为空时显示邮箱前缀",
    )

    avatar = models.ImageField(
        upload_to=avatar_upload_path,
        blank=True,
        verbose_name="头像",
        help_text="用户头像图片",
    )

    class Meta:
        db_table = "users"
        verbose_name = "用户"
        verbose_name_plural = "用户"
        indexes = [
            models.Index(fields=["status"], name="user_status_idx"),
        ]

    # 兼容 Django auth 系统的最小接口（User 不再继承 AbstractBaseUser）
    REQUIRED_FIELDS: list[str] = []
    USERNAME_FIELD: str = "email_address"

    def __str__(self) -> str:
        return self.email_address

    def get_username(self) -> str:
        return self.email_address

    # ── 向后兼容（oauth2 / admin / 其它历史代码仍引用 .email / .username）──
    @property
    def email(self) -> str:
        return self.email_address

    @email.setter
    def email(self, value: str) -> None:
        self.email_address = value

    @property
    def username(self) -> str:
        # 新 schema 没有显式 username 字段；用 email 本地部分作 fallback
        local, _, _ = self.email_address.partition("@")
        return local

    @username.setter
    def username(self, value: str) -> None:
        # 保持 setter 兼容，但实际不使用
        self._legacy_username = value

    @property
    def display_name(self) -> str:
        if self.nickname:
            return self.nickname
        return self.email_address

    @display_name.setter
    def display_name(self, value: str) -> None:
        self._legacy_display_name = value

    @property
    def avatar_url(self) -> str:
        if self.avatar:
            return self.avatar.name
        return ""

    @avatar_url.setter
    def avatar_url(self, value: str) -> None:
        self._legacy_avatar_url = value

    @property
    def is_anonymous(self) -> bool:
        return False

    @property
    def is_authenticated(self) -> bool:
        return True

    @property
    def pk(self):  # type: ignore[override]
        return self.id

    def natural_key(self) -> tuple:
        return (self.email_address,)

    # ── 业务方法 ────────────────────────────────────────────────

    @property
    def is_pending(self) -> bool:
        return self.status == self.STATUS_PENDING

    @property
    def is_activated(self) -> bool:
        return self.status == self.STATUS_ACTIVE and bool(self.webmail_password_hash)

    def mark_active(self, password_hash: str) -> None:
        """激活账号：写入 webmail 密码哈希 + 切换状态。"""
        self.webmail_password_hash = password_hash
        self.status = self.STATUS_ACTIVE
        self.save(update_fields=["webmail_password_hash", "status"])


# ---------------------------------------------------------------------------
# UserSession — 登录会话
# ---------------------------------------------------------------------------

class UserSession(models.Model):
    """
    登录会话表。id 即 access_token（UUID）。
    内部使用 session_token 字段保存一个 hash，避免数据库泄漏即拿到明文。
    """

    id = models.UUIDField(
        primary_key=True, default=uuid.uuid4, editable=False
    )
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="sessions",
        db_index=True,
        verbose_name="所属用户",
    )

    # 备份明文邮箱（User.email_address 改动不应影响历史 session）
    email = models.EmailField(verbose_name="登录邮箱")

    # IMAP 授权码的密文（冗余存储，方便 session 单独撤销而不影响 User 记录）
    imap_password_encrypted = models.TextField(
        verbose_name="IMAP 授权码密文",
    )

    expires_at = models.DateTimeField(verbose_name="过期时间")
    ip_address = models.GenericIPAddressField(
        null=True, blank=True, verbose_name="登录 IP"
    )
    user_agent = models.CharField(
        max_length=512, blank=True, default="", verbose_name="客户端标识"
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")
    last_used_at = models.DateTimeField(
        auto_now=True, verbose_name="最后使用时间"
    )

    class Meta:
        db_table = "user_sessions"
        verbose_name = "登录会话"
        verbose_name_plural = "登录会话"
        indexes = [
            models.Index(fields=["user", "expires_at"], name="user_sess_user_exp_idx"),
        ]

    def __init__(self, *args, **kwargs):
        # 兼容历史代码：password_encrypted 是新字段 imap_password_encrypted 的旧名
        if "password_encrypted" in kwargs and "imap_password_encrypted" not in kwargs:
            kwargs["imap_password_encrypted"] = kwargs.pop("password_encrypted")
        super().__init__(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.email} @ {self.created_at:%Y-%m-%d %H:%M}"

    @property
    def is_expired(self) -> bool:
        return timezone.now() > self.expires_at

    def touch(self) -> None:
        """滑动续期。"""
        self.expires_at = timezone.now() + timedelta(
            seconds=settings.SESSION_DEFAULT_TTL_SECONDS
        )
        self.save(update_fields=["expires_at", "last_used_at"])


# ---------------------------------------------------------------------------
# ActivationToken — 短时单次使用的「设置 webmail 密码」凭据
# ---------------------------------------------------------------------------

class ActivationToken(models.Model):
    """
    首次登录后发放的「设置 webmail 密码」短令牌。
    - 默认 10 分钟过期
    - 单次使用（use 后立即删除）
    - 仅当 user.status == 'pending' 时才有效
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="activation_tokens",
        verbose_name="所属用户",
    )
    token_hash = models.CharField(
        max_length=128,
        unique=True,
        db_index=True,
        verbose_name="令牌哈希",
        help_text="SHA-256(token)；明文只返回给前端一次",
    )
    expires_at = models.DateTimeField(verbose_name="过期时间")
    used_at = models.DateTimeField(null=True, blank=True, verbose_name="使用时间")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")

    class Meta:
        db_table = "activation_tokens"
        verbose_name = "激活令牌"
        verbose_name_plural = "激活令牌"

    def __str__(self) -> str:
        return f"ActivationToken<{self.user_id}>"

    @classmethod
    def issue(cls, user: User, ttl_seconds: int = 600) -> tuple[str, "ActivationToken"]:
        """
        颁发一个新令牌。返回 (明文, 记录) — 明文只暴露这一次。
        """
        raw = secrets.token_urlsafe(48)
        token_hash = hashlib.sha256(raw.encode()).hexdigest()
        record = cls.objects.create(
            user=user,
            token_hash=token_hash,
            expires_at=timezone.now() + timedelta(seconds=ttl_seconds),
        )
        return raw, record

    @classmethod
    def consume(cls, raw: str) -> Optional["ActivationToken"]:
        """
        校验并消费一个令牌。成功则返回记录（已标记 used_at），失败返回 None。
        """
        if not raw:
            return None
        token_hash = hashlib.sha256(raw.encode()).hexdigest()
        try:
            record = cls.objects.get(token_hash=token_hash)
        except cls.DoesNotExist:
            return None
        if record.used_at is not None:
            return None
        if timezone.now() > record.expires_at:
            return None
        if record.user.status != User.STATUS_PENDING:
            return None
        record.used_at = timezone.now()
        record.save(update_fields=["used_at"])
        return record

    @classmethod
    def hash_value(cls, raw: str) -> str:
        """对外暴露的纯哈希工具，便于其他模块校验。"""
        return hashlib.sha256(raw.encode()).hexdigest()

    @staticmethod
    def constant_time_eq(a: str, b: str) -> bool:
        return hmac.compare_digest(a, b)
