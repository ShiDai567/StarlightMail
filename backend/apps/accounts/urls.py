"""
账号模块路由
"""

from django.urls import path

from .views import (
    ActivateView,
    AvatarView,
    LoginView,
    LogoutView,
    MeView,
    PasswordView,
    ProfileView,
)

urlpatterns = [
    path("auth/login", LoginView.as_view(), name="auth_login"),
    path("auth/activate", ActivateView.as_view(), name="auth_activate"),
    path("auth/logout", LogoutView.as_view(), name="auth_logout"),
    path("auth/me", MeView.as_view(), name="auth_me"),
    path("auth/profile", ProfileView.as_view(), name="auth_profile"),
    path("auth/avatar", AvatarView.as_view(), name="auth_avatar"),
    path("auth/password", PasswordView.as_view(), name="auth_password"),
]
