"""
管理员账号模型

独立的 AdminUser 模型，与邮箱账号（accounts.User）完全隔离：
- 独立数据表 admin_users，不与 users 表耦合
- 管理员账号通过 config.yaml 初始化，不走邮箱注册流程
- 管理员session与邮箱session分离，互不干扰
"""

import uuid
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.db import models
from django.utils import timezone


class AdminUser(models.Model):
    """
    后台管理员账号。

    - 与邮箱用户（accounts.User）完全独立
    - 密码使用 Django 标准 make_password/check_password（BCrypt/Argon2）
    - 初始化时从 config.yaml 的 admin_users 节读取账户密码
    """

    id = models.BigAutoField(primary_key=True)
    username = models.CharField(
        max_length=150,
        unique=True,
        db_index=True,
        verbose_name="管理员用户名",
        help_text="管理员登录账号，与邮箱账号体系独立",
    )
    password_hash = models.CharField(
        max_length=255,
        verbose_name="密码哈希",
        help_text="Django make_password 生成的哈希",
    )
    nickname = models.CharField(
        max_length=64,
        blank=True,
        default="",
        verbose_name="昵称",
    )
    is_active = models.BooleanField(
        default=True,
        verbose_name="是否启用",
    )
    last_login_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="上次登录时间",
    )
    created_at = models.DateTimeField(
        auto_now_add=True,
        verbose_name="创建时间",
    )
    updated_at = models.DateTimeField(
        auto_now=True,
        verbose_name="更新时间",
    )

    class Meta:
        db_table = "admin_users"
        verbose_name = "管理员账号"
        verbose_name_plural = "管理员账号"

    def __str__(self) -> str:
        return self.username

    def set_password(self, raw_password: str) -> None:
        self.password_hash = make_password(raw_password)

    def check_password(self, raw_password: str) -> bool:
        return check_password(raw_password, self.password_hash)

    @property
    def is_authenticated(self) -> bool:
        return True

    @property
    def is_anonymous(self) -> bool:
        return False


class AdminSession(models.Model):
    """
    管理员登录会话。

    - id 为 UUID，即 access_token
    - 与邮箱 UserSession 完全独立，不共享 token 空间
    """

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )
    admin_user = models.ForeignKey(
        AdminUser,
        on_delete=models.CASCADE,
        related_name="sessions",
        db_index=True,
        verbose_name="所属管理员",
    )
    username = models.CharField(
        max_length=150,
        verbose_name="登录用户名",
    )
    expires_at = models.DateTimeField(
        verbose_name="过期时间",
    )
    ip_address = models.GenericIPAddressField(
        null=True,
        blank=True,
        verbose_name="登录 IP",
    )
    user_agent = models.CharField(
        max_length=512,
        blank=True,
        default="",
        verbose_name="客户端标识",
    )
    created_at = models.DateTimeField(
        auto_now_add=True,
        verbose_name="创建时间",
    )
    last_used_at = models.DateTimeField(
        auto_now=True,
        verbose_name="最后使用时间",
    )

    class Meta:
        db_table = "admin_sessions"
        verbose_name = "管理员会话"
        verbose_name_plural = "管理员会话"
        indexes = [
            models.Index(
                fields=["admin_user", "expires_at"],
                name="admin_sess_user_exp_idx",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.username} @ {self.created_at:%Y-%m-%d %H:%M}"

    @property
    def is_expired(self) -> bool:
        return timezone.now() > self.expires_at

    def touch(self) -> None:
        """滑动续期。"""
        self.expires_at = timezone.now() + timedelta(
            seconds=getattr(settings, "ADMIN_SESSION_TTL_SECONDS", 24 * 60 * 60)
        )
        self.save(update_fields=["expires_at", "last_used_at"])
