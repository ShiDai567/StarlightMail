"""
测试专用 Django 配置

使用 SQLite 内存数据库，避免测试依赖外部 PostgreSQL。
"""

import os
from pathlib import Path

# Tests must not depend on a developer's deployment config or CI secrets.
os.environ.setdefault("SECRET_KEY", "starlightmail-test-only-secret-key")
os.environ["STARLIGHT_CONFIG_PATH"] = str(
    Path(__file__).resolve().parent / "test_config.yaml"
)

from core.settings import *

# API tests use Django's test client over HTTP. Keep production's HTTPS redirect
# enabled in core.settings, but do not redirect test requests before they reach
# the views.
SECURE_SSL_REDIRECT = False

# 覆盖数据库配置为 SQLite 内存模式
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": ":memory:",
    }
}

# 测试时不执行迁移
# MIGRATION_MODULES = {app: None for app in INSTALLED_APPS}
