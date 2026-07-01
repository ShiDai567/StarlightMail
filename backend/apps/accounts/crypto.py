"""
对称加密工具（Fernet）

用于加密存储 IMAP 授权码（imap_password_encrypted）。

密钥来源：环境变量 STARLIGHT_FERNET_KEY
- 必须是 url-safe base64 编码的 32 字节密钥
- 启动时若未配置，自动基于 SECRET_KEY 派生一个（仅供开发环境）
- 生产环境务必显式配置，不要依赖派生
"""

from __future__ import annotations

import base64
import hashlib
import logging
import os
from typing import Optional

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings

logger = logging.getLogger(__name__)

_FERNET: Optional[Fernet] = None


def _derive_fernet_key(secret: str) -> bytes:
    """基于 SECRET_KEY 派生一个稳定的 32 字节 Fernet key。"""
    digest = hashlib.sha256(secret.encode("utf-8")).digest()
    return base64.urlsafe_b64encode(digest)


def _get_fernet() -> Fernet:
    global _FERNET
    if _FERNET is not None:
        return _FERNET

    raw = os.environ.get("STARLIGHT_FERNET_KEY")
    if raw:
        try:
            _FERNET = Fernet(raw.encode("ascii"))
            return _FERNET
        except Exception as e:
            logger.warning(
                "STARLIGHT_FERNET_KEY is invalid (%s); falling back to derived key",
                e,
            )

    if not settings.DEBUG:
        logger.critical(
            "STARLIGHT_FERNET_KEY not configured in production! "
            "IMAP passwords are encrypted with a derived key from SECRET_KEY. "
            "Set STARLIGHT_FERNET_KEY immediately."
        )

    _FERNET = Fernet(_derive_fernet_key(settings.SECRET_KEY))
    return _FERNET


def encrypt(plaintext: str) -> str:
    """加密字符串，返回 base64 token。"""
    if plaintext is None:
        plaintext = ""
    token = _get_fernet().encrypt(plaintext.encode("utf-8"))
    return token.decode("ascii")


def decrypt(token: str) -> str:
    """解密 token，失败返回空串。"""
    if not token:
        return ""
    try:
        return _get_fernet().decrypt(token.encode("ascii")).decode("utf-8")
    except InvalidToken:
        logger.error("Fernet decryption failed: invalid token")
        return ""
    except Exception as e:
        logger.error("Fernet decryption failed: %s", e)
        return ""


def rotate_key_in_place(old_cipher: str) -> str:
    """
    旋转密钥时使用：先解密再加密。仅当 STARLIGHT_FERNET_KEY 改变时才有意义。
    """
    plain = decrypt(old_cipher)
    if not plain:
        return old_cipher
    return encrypt(plain)
