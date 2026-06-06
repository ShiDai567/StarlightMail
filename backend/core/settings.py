"""
Django settings for StarlightMail backend.

Django 核心配置（SECRET_KEY / DEBUG / ALLOWED_HOSTS / CORS）从 .env 读取。
业务配置（DB / Redis / OAuth2 / Mail）从 /data/config.yaml 读取。
"""

from pathlib import Path
import os

from dotenv import load_dotenv

# 加载 .env 文件，确保环境变量在读取配置前生效
env_path = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(env_path)

from .config_loader import config

BASE_DIR = Path(__file__).resolve().parent.parent

# ---------------------------------------------------------------------------
# Django 核心配置 (来自 .env)
# ---------------------------------------------------------------------------

SECRET_KEY = os.environ.get("SECRET_KEY", "change-me-in-production")

DEBUG = os.environ.get("DEBUG", "True").lower() in ("true", "1", "yes")

ALLOWED_HOSTS = os.environ.get("ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")

# Application definition
INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third party
    "rest_framework",
    "corsheaders",
    # Local apps
    "apps.accounts",
    "apps.mail",
    "apps.oauth2",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "core.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "core.wsgi.application"

# ---------------------------------------------------------------------------
# Database (来自 YAML)
# ---------------------------------------------------------------------------

DATABASES = {
    "default": {
        "ENGINE": f"django.db.backends.{config.database.type}",
        "NAME": config.database.db_name,
        "USER": config.database.username,
        "PASSWORD": config.database.password,
        "HOST": config.database.host,
        "PORT": config.database.port,
    }
}

# ---------------------------------------------------------------------------
# Auth User Model
# ---------------------------------------------------------------------------

AUTH_USER_MODEL = "accounts.User"

# Password validation
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# Internationalization
LANGUAGE_CODE = "zh-hans"
TIME_ZONE = "Asia/Shanghai"
USE_I18N = True
USE_TZ = True

# Static files (CSS, JavaScript, Images)
STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# Default primary key field type
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# ---------------------------------------------------------------------------
# CORS (来自 .env)
# 注意：第三方项目如需调用本项目的 OAuth2 接口（如 /oauth/userinfo），
# 必须将第三方项目的域名加入 CORS_ALLOWED_ORIGINS（逗号分隔）。
# ---------------------------------------------------------------------------

CORS_ALLOWED_ORIGINS = os.environ.get("CORS_ALLOWED_ORIGINS", "http://localhost:3000").split(",")
CORS_ALLOW_CREDENTIALS = True
CORS_ALLOW_HEADERS = [
    "accept",
    "accept-encoding",
    "authorization",
    "content-type",
    "origin",
    "user-agent",
    "x-csrftoken",
    "x-requested-with",
]

# ---------------------------------------------------------------------------
# Mail Domains (来自 YAML)
# ---------------------------------------------------------------------------

MAIL_DOMAINS = list(config.mail_domains.to_dict().keys())

# ---------------------------------------------------------------------------
# OAuth2 (来自 YAML)
# ---------------------------------------------------------------------------

OAUTH2_ACCESS_TOKEN_EXPIRE_SECONDS = config.oauth2.access_token_expire_seconds
OAUTH2_REFRESH_TOKEN_EXPIRE_SECONDS = config.oauth2.refresh_token_expire_seconds

# ---------------------------------------------------------------------------
# REST Framework
# ---------------------------------------------------------------------------

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "apps.oauth2.authentication.OAuth2Authentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
    ),
}
