"""
账号模块路由
"""

from django.urls import path

from .views import ActivateView, LoginView, LogoutView, MeView

urlpatterns = [
    path("auth/login", LoginView.as_view(), name="auth_login"),
    path("auth/activate", ActivateView.as_view(), name="auth_activate"),
    path("auth/logout", LogoutView.as_view(), name="auth_logout"),
    path("auth/me", MeView.as_view(), name="auth_me"),
]
