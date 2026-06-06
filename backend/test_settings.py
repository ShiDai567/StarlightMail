"""
测试专用 Django 配置

使用 SQLite 内存数据库，避免测试依赖外部 PostgreSQL。
"""

from core.settings import *

# 覆盖数据库配置为 SQLite 内存模式
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": ":memory:",
    }
}

# 测试时不执行迁移
# MIGRATION_MODULES = {app: None for app in INSTALLED_APPS}
