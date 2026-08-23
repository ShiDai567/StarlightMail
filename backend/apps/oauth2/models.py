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
import re
import uuid
from typing import Any, Dict, Optional
from urllib.parse import urlsplit
from django.db import models
from django.conf import settings
from django.utils import timezone


def normalize_redirect_uri(uri: str) -> str:
    """
    回调地址的无害归一化（用于等价比较，不改变存储值）：
      - scheme / host 小写
      - 剔除默认端口（https:443 / http:80）
      - path 合并连续斜杠、补根斜杠
    域名不同仍然视为不同——那才是真正的配置错误。
    """
    if not uri:
        return ""
    try:
        parts = urlsplit(uri.strip())
    except ValueError:
        return uri.strip()
    scheme = parts.scheme.lower()
    host = (parts.hostname or "").lower()
    port = parts.port
    if (scheme == "https" and port == 443) or (scheme == "http" and port == 80):
        port = None
    netloc = f"{host}:{port}" if port else host
    path = re.sub(r"/{2,}", "/", parts.path or "/")
    if len(path) > 1 and path.endswith("/"):
        path = path.rstrip("/") or "/"
    return f"{scheme}://{netloc}{path}"


# ---------------------------------------------------------------------------
# 辅助函数
# ---------------------------------------------------------------------------

def generate_token() -> str:
    """生成 256-bit 随机令牌（hex 编码）"""
    return hashlib.sha256(uuid.uuid4().bytes).hexdigest()


def generate_client_id() -> str:
    """生成 32 字符的客户端 ID"""
    return hashlib.sha256(uuid.uuid4().bytes).hexdigest()[:32]


def resolve_nested_path(data: Any, path: str, default: Any = None) -> Any:
    """
    解析嵌套路径，支持点号分隔的路径（如 'ocs.data.id'）。
    
    示例：
        data = {"ocs": {"data": {"id": 123, "name": "test"}}}
        resolve_nested_path(data, "ocs.data.id") -> 123
        resolve_nested_path(data, "ocs.data.name") -> "test"
        resolve_nested_path(data, "ocs.missing", "default") -> "default"
    
    Args:
        data: 要解析的数据（字典或列表）
        path: 点号分隔的路径
        default: 路径不存在时的默认值
    
    Returns:
        路径对应的值，或默认值
    """
    if not path:
        return data
    
    parts = path.split(".")
    current = data
    
    for part in parts:
        if isinstance(current, dict):
            if part not in current:
                return default
            current = current[part]
        elif isinstance(current, (list, tuple)):
            try:
                index = int(part)
                current = current[index]
            except (ValueError, IndexError):
                return default
        else:
            return default
    
    return current


def apply_field_mapping(
    user_info: Dict[str, Any],
    user,
    field_mapping: Dict[str, str],
    scope: str = "",
) -> Dict[str, Any]:
    """
    根据字段映射配置，将用户信息响应中的字段映射到本地用户属性。
    
    字段映射格式：
        {
            "output_key": "local_field"           # 简单映射
            "output_key": "ocs.data.id"           # 嵌套路径映射
            "output_key": {"field": "email"}      # 显式指定本地字段
        }
    
    支持的本地字段：
        - id: 用户 ID
        - email: 邮箱地址
        - username: 用户名
        - display_name: 显示名称
        - avatar_url: 头像地址
    
    示例：
        field_mapping = {
            "sub": "id",
            "email": "email",
            "name": "display_name",
            "avatar": "avatar_url",
            "remote_id": "ocs.data.id"
        }
    
    Args:
        user_info: 原始用户信息（来自 OAuth2 响应）
        user: 本地用户对象
        field_mapping: 字段映射配置
        scope: 请求的 scope（用于过滤）
    
    Returns:
        映射后的用户信息字典
    """
    # 定义可用的本地用户字段
    user_fields = {
        "id": str(user.id) if user else None,
        "email": user.email if user else None,
        "username": user.username if user else None,
        "display_name": user.display_name or user.username if user else None,
        "avatar_url": user.avatar_url if user else None,
    }
    
    result = {}
    
    for output_key, mapping_config in field_mapping.items():
        # 支持 scope 过滤（可选）
        # 如果配置了 scope 前缀，检查是否匹配
        required_scope = None
        if isinstance(mapping_config, dict) and "scope" in mapping_config:
            required_scope = mapping_config["scope"]
            mapping_config = mapping_config.get("field", "")
        
        if required_scope and required_scope not in scope:
            continue
        
        # 解析映射配置
        if isinstance(mapping_config, str):
            # 简单字符串映射：可能是本地字段名或嵌套路径
            if mapping_config in user_fields:
                # 直接映射本地用户字段
                result[output_key] = user_fields[mapping_config]
            else:
                # 尝试从原始响应中解析嵌套路径
                result[output_key] = resolve_nested_path(user_info, mapping_config)
        elif isinstance(mapping_config, dict):
            # 复杂映射配置
            local_field = mapping_config.get("field", "")
            default_value = mapping_config.get("default")
            
            if local_field in user_fields:
                result[output_key] = user_fields[local_field]
            else:
                result[output_key] = resolve_nested_path(user_info, local_field, default_value)
        else:
            # 其他情况，直接使用值
            result[output_key] = mapping_config
    
    return result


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
        related_name="oauth2_owned_apps",
        verbose_name="所属开发者",
    )

    # OAuth2 配置
    redirect_uri = models.URLField(
        max_length=512,
        default="http://localhost:3000/callback",
        verbose_name="主回调地址",
        help_text="授权成功后的默认回调地址",
    )
    redirect_uris = models.JSONField(
        default=list,
        blank=True,
        verbose_name="额外回调地址列表",
        help_text='允许多个合法回调，如 ["https://a.example.com/cb", "https://b.example.com/cb"]；'
                  "与主回调地址合并参与校验（严格字符串相等）",
    )
    allowed_scopes = models.JSONField(
        default=list, verbose_name="允许的 Scope 列表",
        help_text='["profile", "email", "mail:read"]',
    )
    is_confidential = models.BooleanField(
        default=True, verbose_name="是否机密客户端",
        help_text="机密客户端必须通过 client_secret 认证",
    )
    
    # 字段映射配置
    # 支持将用户信息响应中的字段映射到本地用户属性
    # 支持嵌套路径（如 ocs.data.id）
    # 示例：{"sub": "id", "email": "email", "remote_id": "ocs.data.id"}
    field_mapping = models.JSONField(
        default=dict,
        blank=True,
        verbose_name="字段映射",
        help_text="JSON 格式的字段映射配置，将用户信息响应字段映射到本地用户属性",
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

    def is_allowed_redirect_uri(self, uri: str) -> bool:
        """
        校验回调地址是否在允许列表内。

        RFC 6749 要求严格字符串相等（防开放重定向）；
        本应用支持配置多个合法回调：redirect_uri（主）+ redirect_uris（列表）。
        比较前做无害归一化（大小写 / 默认端口 / 多余斜杠），容忍配置笔误。
        """
        if not uri:
            return False
        values = [self.redirect_uri, *(self.redirect_uris or [])]
        candidates = {normalize_redirect_uri(u) for u in values if u and u.strip()}
        return normalize_redirect_uri(uri) in candidates

    def check_secret(self, secret: str) -> bool:
        """校验客户端密钥（明文 vs bcrypt 哈希）"""
        from django.contrib.auth.hashers import check_password
        return check_password(secret, self.client_secret)


# ---------------------------------------------------------------------------
# OAuth2UserAuthorization — 用户授权记录
# ---------------------------------------------------------------------------

class OAuth2UserAuthorization(models.Model):
    """
    用户对第三方应用的授权记录。
    记录用户已授权的应用、授权的 scope、以及授权状态。
    """

    id = models.BigAutoField(primary_key=True)

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="oauth2_authorizations",
        db_index=True,
        verbose_name="授权用户",
    )
    application = models.ForeignKey(
        OAuth2Application,
        on_delete=models.CASCADE,
        related_name="user_authorizations",
        db_index=True,
        verbose_name="授权应用",
    )

    # 授权信息
    granted_scopes = models.JSONField(
        default=list, verbose_name="已授权的 Scope 列表",
        help_text='["profile", "email"]',
    )
    is_active = models.BooleanField(default=True, verbose_name="授权是否有效")

    # 时间戳
    authorized_at = models.DateTimeField(auto_now_add=True, verbose_name="授权时间")
    last_used_at = models.DateTimeField(
        null=True, blank=True, verbose_name="最近使用时间",
        help_text="该应用最近一次使用 access_token 的时间",
    )
    revoked_at = models.DateTimeField(
        null=True, blank=True, verbose_name="撤销时间",
        help_text="NULL 表示授权有效",
    )

    class Meta:
        db_table = "oauth2_user_authorizations"
        verbose_name = "用户授权记录"
        verbose_name_plural = "用户授权记录"
        unique_together = [("user", "application")]
        indexes = [
            models.Index(fields=["user", "is_active"]),
        ]

    def __str__(self):
        return f"{self.user} → {self.application.name}"

    @property
    def is_valid(self):
        """授权是否仍然有效"""
        return self.is_active and self.revoked_at is None

    def revoke(self):
        """撤销授权"""
        self.is_active = False
        self.revoked_at = timezone.now()
        self.save(update_fields=["is_active", "revoked_at"])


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
        null=True,
        blank=True,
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
