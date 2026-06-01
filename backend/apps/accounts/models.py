"""
用户体系与会话模型

- User: 系统用户（替代 Django 内置 auth_user 的裸用）
- UserSession: 登录会话（替代内存 MAIL_SESSIONS）
"""

import uuid
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.utils import timezone


# ---------------------------------------------------------------------------
# 自定义 UserManager
# ---------------------------------------------------------------------------

class UserManager(BaseUserManager):
    """支持邮箱登录的自定义用户管理器"""

    def create_user(self, email, username, password=None, **extra_fields):
        if not email:
            raise ValueError("邮箱地址不能为空")
        if not username:
            raise ValueError("用户名不能为空")

        email = self.normalize_email(email)
        user = self.model(email=email, username=username, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, username, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)

        if extra_fields.get("is_staff") is not True:
            raise ValueError("超级管理员必须设置 is_staff=True")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("超级管理员必须设置 is_superuser=True")

        return self.create_user(email, username, password, **extra_fields)


# ---------------------------------------------------------------------------
# User — 系统用户
# ---------------------------------------------------------------------------

class User(AbstractBaseUser, PermissionsMixin):
    """
    自定义用户模型。
    支持邮箱 + 密码登录，同时兼容 Django Admin。
    """

    id = models.BigAutoField(primary_key=True)
    email = models.EmailField(
        unique=True, db_index=True, verbose_name="登录邮箱"
    )
    username = models.CharField(
        max_length=64, unique=True, db_index=True, verbose_name="用户名"
    )
    display_name = models.CharField(
        max_length=128, blank=True, default="", verbose_name="显示名称"
    )
    avatar_url = models.URLField(
        max_length=512, blank=True, default="", verbose_name="头像地址"
    )

    is_active = models.BooleanField(default=True, verbose_name="是否激活")
    is_staff = models.BooleanField(default=False, verbose_name="是否管理员")
    is_superuser = models.BooleanField(
        default=False, verbose_name="超级管理员"
    )

    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="更新时间")

    # 解决 PermissionsMixin 与 Django 内置 auth.User 的 related_name 冲突
    groups = models.ManyToManyField(
        "auth.Group",
        verbose_name="用户组",
        blank=True,
        related_name="accounts_user_set",
        related_query_name="accounts_user",
    )
    user_permissions = models.ManyToManyField(
        "auth.Permission",
        verbose_name="用户权限",
        blank=True,
        related_name="accounts_user_set",
        related_query_name="accounts_user",
    )

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["username"]

    class Meta:
        db_table = "users"
        verbose_name = "用户"
        verbose_name_plural = "用户"

    def __str__(self):
        return self.display_name or self.email


# ---------------------------------------------------------------------------
# UserSession — 登录会话
# ---------------------------------------------------------------------------

class UserSession(models.Model):
    """
    登录会话表。
    替代 accounts/views.py 中的内存字典 MAIL_SESSIONS。
    每个 session 保存了用户的邮箱和加密后的密码（用于 IMAP/SMTP 实时操作）。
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
    email = models.EmailField(verbose_name="登录邮箱")
    password_encrypted = models.CharField(
        max_length=256, verbose_name="加密密码",
        help_text="AES 加密后的邮箱密码，用于 IMAP/SMTP 操作",
    )
    expires_at = models.DateTimeField(verbose_name="过期时间")
    ip_address = models.GenericIPAddressField(
        null=True, blank=True, verbose_name="登录 IP"
    )
    user_agent = models.CharField(
        max_length=512, blank=True, default="", verbose_name="客户端标识"
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")

    class Meta:
        db_table = "user_sessions"
        verbose_name = "登录会话"
        verbose_name_plural = "登录会话"
        indexes = [
            models.Index(fields=["user", "expires_at"]),
        ]

    def __str__(self):
        return f"{self.email} @ {self.created_at}"

    @property
    def is_expired(self):
        return timezone.now() > self.expires_at
