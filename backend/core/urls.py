"""
StarlightMail 路由总入口
"""

from django.contrib import admin
from django.urls import path, include

urlpatterns = [
    path("admin/", admin.site.urls),
    path("oauth/", include("apps.oauth2.urls")),
    path("api/v1/mail/", include("apps.mail_service.urls")),
    path("api/v1/", include("apps.accounts.urls")),
]
