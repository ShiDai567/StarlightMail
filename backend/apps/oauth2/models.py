"""
OAuth2 Provider 数据模型

实现标准 OAuth2 授权码模式所需的完整模型：
- OAuth2Application: 第三方应用注册
- OAuth2AuthorizationCode: 授权码（单次使用）
- OAuth2AccessToken: 访问令牌（可撤销）
- OAuth2RefreshToken: 刷新令牌（可撤销）

所有数据持久化到数据库，替代原来的内存字典存储。
"""

import hashlib
import uuid
from django.db import models
from django.conf import settings
from django.utils import timezone


# ---------------------------------------------------------------------------
# 辅助函数
# ---------------------------------------------------------------------------

def generate_token() -> str:
    """生成 256-bit 随机令牌（hex 编码）"""
    return hashlib.sha256(uuid.uuid4().bytes).hexdigest()


def generate_client_id() -> str:
    """生成 32 字符的客户端 ID"""
    return hashlib.sha256(uuid.uuid4().bytes).hexdigest()[:32]


# ---------------------------------------------------------------------------
# OAuth2Application — 第三方应用
# ---------------------------------------------------------------------------

class OAuth2Application(models.Model):
    """
    已注册的 OAuth2 第三方应用。
    替代 YAML 配置中的 oauth2_clients 节点。
    """

    id = models.BigAutoField(primary_key=True)

    client_id = models.CharField(
        max_length=128,
        unique=True,
        db_index=True,
        default=generate_client_id,
        verbose_name="客户端 ID",
    )
    client_secret = models.CharField(
        max_length=256, verbose_name="客户端密钥",
        help_text="bcrypt 哈希后的密钥",
    )
    name = models.CharField(max_length=255, verbose_name="应用名称")
    description = models.TextField(
        blank=True, default="", verbose_name="应用描述"
    )
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="oauth2_apps",
        verbose_name="所属开发者",
    )

    # OAuth2 配置
    redirect_uris = models.JSONField(
        default=list, verbose_name="回调地址列表",
        help_text='["https://example.com/callback"]',
    )
    allowed_scopes = models.JSONField(
        default=list, verbose_name="允许的 Scope 列表",
        help_text='["profile", "email", "read:mail"]',
    )
    is_confidential = models.BooleanField(
        default=True, verbose_name="是否机密客户端",
        help_text="机密客户端必须通过 client_secret 认证",
    )

    is_active = models.BooleanField(default=True, verbose_name="是否启用")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="更新时间")

    class Meta:
        db_table = "oauth2_applications"
        verbose_name = "OAuth2 应用"
        verbose_name_plural = "OAuth2 应用"

    def __str__(self):
        return f"{self.name} ({self.client_id})"

    def check_secret(self, secret: str) -> bool:
        """校验客户端密钥（明文 vs bcrypt 哈希）"""
        from django.contrib.auth.hashers import check_password
        return check_password(secret, self.client_secret)


# ---------------------------------------------------------------------------
# OAuth2AuthorizationCode — 授权码
# ---------------------------------------------------------------------------

class OAuth2AuthorizationCode(models.Model):
    """
    OAuth2 授权码。
    单次使用，过期后自动失效。
    支持 PKCE 扩展（code_challenge / code_challenge_method）。
    """

    id = models.BigAutoField(primary_key=True)

    code = models.CharField(
        max_length=64,
        unique=True,
        db_index=True,
        default=generate_token,
        verbose_name="授权码",
    )
    application = models.ForeignKey(
        OAuth2Application,
        on_delete=models.CASCADE,
        related_name="authorization_codes",
        db_index=True,
        verbose_name="所属应用",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="oauth2_auth_codes",
        db_index=True,
        verbose_name="授权用户",
    )

    redirect_uri = models.CharField(max_length=512, verbose_name="回调地址")
    scope = models.CharField(
        max_length=512, verbose_name="授权范围",
        help_text="空格分隔的 scope 列表",
    )

    # 过期与使用
    expires_at = models.DateTimeField(verbose_name="过期时间")
    is_used = models.BooleanField(
        default=False, verbose_name="是否已兑换",
        help_text="授权码兑换 access_token 后标记为 True",
    )

    # PKCE 扩展（RFC 7636）
    code_challenge = models.CharField(
        max_length=256, blank=True, null=True, verbose_name="PKCE Challenge"
    )
    code_challenge_method = models.CharField(
        max_length=10, blank=True, null=True, verbose_name="PKCE Method",
        help_text="S256 或 plain",
    )

    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")

    class Meta:
        db_table = "oauth2_authorization_codes"
        verbose_name = "OAuth2 授权码"
        verbose_name_plural = "OAuth2 授权码"
        indexes = [
            models.Index(fields=["application", "expires_at"]),
        ]

    def __str__(self):
        return f"{self.code[:8]}... → {self.user}"

    @property
    def is_expired(self):
        return timezone.now() > self.expires_at


# ---------------------------------------------------------------------------
# OAuth2AccessToken — 访问令牌
# ---------------------------------------------------------------------------

class OAuth2AccessToken(models.Model):
    """
    OAuth2 访问令牌。
    支持撤销（revoked_at 非空即为已撤销）。
    """

    id = models.BigAutoField(primary_key=True)

    token = models.CharField(
        max_length=256,
        unique=True,
        db_index=True,
        default=generate_token,
        verbose_name="令牌值",
    )
    application = models.ForeignKey(
        OAuth2Application,
        on_delete=models.CASCADE,
        related_name="access_tokens",
        db_index=True,
        verbose_name="所属应用",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="oauth2_access_tokens",
        db_index=True,
        verbose_name="授权用户",
    )
    scope = models.CharField(
        max_length=512, verbose_name="授权范围",
        help_text="空格分隔的 scope 列表",
    )

    expires_at = models.DateTimeField(verbose_name="过期时间")
    revoked_at = models.DateTimeField(
        null=True, blank=True, verbose_name="撤销时间",
        help_text="NULL 表示令牌有效",
    )

    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")

    class Meta:
        db_table = "oauth2_access_tokens"
        verbose_name = "OAuth2 访问令牌"
        verbose_name_plural = "OAuth2 访问令牌"
        indexes = [
            models.Index(fields=["application", "user"]),
            models.Index(fields=["expires_at", "revoked_at"]),
        ]

    def __str__(self):
        return f"{self.token[:12]}... ({self.user})"

    @property
    def is_valid(self):
        """令牌是否仍然有效（未过期 & 未撤销）"""
        return not self.is_expired and self.revoked_at is None

    @property
    def is_expired(self):
        return timezone.now() > self.expires_at

    def revoke(self):
        """撤销令牌"""
        self.revoked_at = timezone.now()
        self.save(update_fields=["revoked_at"])


# ---------------------------------------------------------------------------
# OAuth2RefreshToken — 刷新令牌
# ---------------------------------------------------------------------------

class OAuth2RefreshToken(models.Model):
    """
    OAuth2 刷新令牌。
    用于在 access_token 过期后获取新的 access_token。
    """

    id = models.BigAutoField(primary_key=True)

    token = models.CharField(
        max_length=256,
        unique=True,
        db_index=True,
        default=generate_token,
        verbose_name="令牌值",
    )
    application = models.ForeignKey(
        OAuth2Application,
        on_delete=models.CASCADE,
        related_name="refresh_tokens",
        db_index=True,
        verbose_name="所属应用",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="oauth2_refresh_tokens",
        db_index=True,
        verbose_name="授权用户",
    )
    access_token = models.OneToOneField(
        OAuth2AccessToken,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="refresh_token",
        verbose_name="关联的 access_token",
    )
    scope = models.CharField(
        max_length=512, verbose_name="授权范围",
        help_text="空格分隔的 scope 列表",
    )

    expires_at = models.DateTimeField(verbose_name="过期时间")
    revoked_at = models.DateTimeField(
        null=True, blank=True, verbose_name="撤销时间",
        help_text="NULL 表示令牌有效",
    )

    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")

    class Meta:
        db_table = "oauth2_refresh_tokens"
        verbose_name = "OAuth2 刷新令牌"
        verbose_name_plural = "OAuth2 刷新令牌"
        indexes = [
            models.Index(fields=["application", "user"]),
        ]

    def __str__(self):
        return f"{self.token[:12]}... ({self.user})"

    @property
    def is_valid(self):
        return not self.is_expired and self.revoked_at is None

    @property
    def is_expired(self):
        return timezone.now() > self.expires_at

    def revoke(self):
        self.revoked_at = timezone.now()
        self.save(update_fields=["revoked_at"])
