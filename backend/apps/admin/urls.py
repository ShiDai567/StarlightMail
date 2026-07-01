"""
后台管理模块路由

端点归属于 apps.admin app：
  POST /api/v1/admin/login           → AdminLoginView     管理员独立登录
  POST /api/v1/admin/logout          → AdminLogoutView     管理员登出
  GET  /api/v1/admin/me             → AdminMeView         当前管理员信息
  GET  /api/v1/admin/dashboard      → AdminDashboardView  系统概览统计
  GET  /api/v1/admin/users           → AdminUserListView   用户列表
  GET  /api/v1/admin/users/<id>      → AdminUserDetailView 用户详情
  PUT  /api/v1/admin/users/<id>/update → AdminUserUpdateView 更新用户
  GET  /api/v1/admin/oauth-apps      → AdminOAuthAppListView OAuth2 应用列表
  GET  /api/v1/admin/stats           → AdminStatsView      系统指标
"""

from django.urls import path

from .views import (
    AdminDashboardView,
    AdminLoginView,
    AdminLogoutView,
    AdminMeView,
    AdminOAuthAppListView,
    AdminStatsView,
    AdminUserDetailView,
    AdminUserListView,
    AdminUserUpdateView,
)

urlpatterns = [
    path("login", AdminLoginView.as_view(), name="admin_login"),
    path("logout", AdminLogoutView.as_view(), name="admin_logout"),
    path("me", AdminMeView.as_view(), name="admin_me"),
    path("dashboard", AdminDashboardView.as_view(), name="admin_dashboard"),
    path("users", AdminUserListView.as_view(), name="admin_user_list"),
    path("users/<int:user_id>", AdminUserDetailView.as_view(), name="admin_user_detail"),
    path("users/<int:user_id>/update", AdminUserUpdateView.as_view(), name="admin_user_update"),
    path("oauth-apps", AdminOAuthAppListView.as_view(), name="admin_oauth_app_list"),
    path("stats", AdminStatsView.as_view(), name="admin_stats"),
]
