"""
accounts 模块 — crypto 加密/解密工具测试
"""

import pytest

from apps.accounts.crypto import encrypt, decrypt, rotate_key_in_place

pytestmark = pytest.mark.django_db


class TestEncryptDecrypt:
    """Fernet 对称加密/解密往返测试"""

    def test_roundtrip(self):
        plain = "my-imap-password"
        cipher = encrypt(plain)
        assert cipher != plain
        assert decrypt(cipher) == plain

    def test_encrypt_none_returns_nonempty(self):
        cipher = encrypt(None)
        assert cipher
        assert decrypt(cipher) == ""

    def test_encrypt_empty_string(self):
        cipher = encrypt("")
        assert decrypt(cipher) == ""

    def test_decrypt_empty_string(self):
        assert decrypt("") == ""

    def test_decrypt_invalid_token(self):
        assert decrypt("not-a-fernet-token!!!") == ""

    def test_decrypt_none_returns_empty(self):
        assert decrypt(None) == ""

    def test_different_plaintexts_produce_different_ciphers(self):
        assert encrypt("alpha") != encrypt("beta")

    def test_same_plaintext_produces_different_ciphers(self):
        c1 = encrypt("same")
        c2 = encrypt("same")
        assert c1 != c2

    def test_unicode_plaintext(self):
        plain = "中文密码🔑"
        assert decrypt(encrypt(plain)) == plain


class TestRotateKeyInPlace:
    """密钥旋转测试"""

    def test_rotate_returns_new_cipher(self):
        old_cipher = encrypt("rotate-me")
        new_cipher = rotate_key_in_place(old_cipher)
        assert new_cipher != old_cipher

    def test_rotate_invalid_cipher_returns_same(self):
        bad = "not-valid-cipher"
        assert rotate_key_in_place(bad) == bad
