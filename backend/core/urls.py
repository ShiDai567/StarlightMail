"""
StarlightMail 路由总入口
"""

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import path, include
from apps.oauth2.urls import user_app_patterns

urlpatterns = [
    path("admin/", admin.site.urls),
    # 标准 OAuth2 协议端点
    path("oauth/", include("apps.oauth2.urls")),
    # 用户 OAuth2 应用管理端点
    path("api/v1/oauth/", include((user_app_patterns, "oauth"))),
    path("api/v1/mail/", include("apps.mail.urls")),
    path("api/v1/", include("apps.accounts.urls")),
    # 后台管理 API（独立 app）
    path("api/v1/admin/", include("apps.admin.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
