"""
StarlightMail 路由总入口
"""

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import path, include
from apps.oauth2.urls import user_oauth_patterns

urlpatterns = [
    path("admin/", admin.site.urls),

    # ================================================================
    # OAuth2 Provider 端点
    # ================================================================
    # 标准 OAuth2 协议端点（供第三方应用调用）
    path("oauth/", include("apps.oauth2.urls")),

    # 用户授权管理端点
    path("api/v1/oauth/", include((user_oauth_patterns, "oauth"))),

    # ================================================================
    # 其他 API 端点
    # ================================================================
    path("api/v1/mail/", include("apps.mail.urls")),
    path("api/v1/", include("apps.accounts.urls")),
    path("api/v1/admin/", include("apps.admin.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)