"""
后台管理 API 视图

提供管理员独立登录/登出、系统概览、用户管理、
OAuth2 应用审计及详细统计指标。

管理员鉴权仅接受独立 AdminUser 账号体系，
不与邮箱用户（accounts.User）混合。

端点：
  POST /api/v1/admin/login           管理员登录
  POST /api/v1/admin/logout           管理员登出
  GET  /api/v1/admin/me              当前管理员信息
  GET  /api/v1/admin/dashboard        系统概览统计
  GET  /api/v1/admin/users            用户列表（分页 / 搜索 / 筛选）
  GET  /api/v1/admin/users/<id>       单用户详情
  PUT  /api/v1/admin/users/<id>       更新用户信息
  GET  /api/v1/admin/oauth-apps       全量 OAuth2 应用列表
  POST /api/v1/admin/oauth-apps       创建 OAuth2 应用
  GET  /api/v1/admin/oauth-apps/<id>  单应用详情
  PUT  /api/v1/admin/oauth-apps/<id>  更新 OAuth2 应用
  DELETE /api/v1/admin/oauth-apps/<id> 删除 OAuth2 应用
  POST /api/v1/admin/oauth-apps/<id>/refresh  刷新 client_secret
  GET  /api/v1/admin/stats            详细系统指标
"""

import json
import logging
import datetime

from django.conf import settings
from django.db.models import Count
from django.db.models.functions import TruncDate
from django.http import JsonResponse
from django.utils import timezone
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator

from apps.accounts.models import User, UserSession
from apps.oauth2.models import OAuth2Application
from apps.admin.auth import require_staff
from apps.admin.models import AdminUser, AdminSession

logger = logging.getLogger(__name__)


def _paginate(qs, page, page_size):
    """对 QuerySet 执行分页，返回 (page_obj, total, has_next)。"""
    page = max(1, page)
    page_size = max(1, min(100, page_size))
    total = qs.count()
    offset = (page - 1) * page_size
    page_obj = list(qs[offset : offset + page_size])
    has_next = offset + page_size < total
    return page_obj, total, has_next


def _admin_session_payload(token: str, expires_in: int) -> dict:
    return {
        "access_token": str(token),
        "token_type": "Bearer",
        "expires_in": expires_in,
    }


# ---------------------------------------------------------------------------
# POST /api/v1/admin/login
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class AdminLoginView(View):
    """
    管理员独立登录入口。

    Body: { "username": "...", "password": "..." }

    此端点仅校验 AdminUser（独立管理员账号体系），
    不与邮箱账号（accounts.User）混合。

    200 OK:
        {
          "access_token": "uuid",
          "token_type": "Bearer",
          "expires_in": 86400,
          "username": "admin",
          "nickname": "系统管理员"
        }

    401: 用户名或密码错误
    403: 账号已禁用
    """

    def post(self, request):
        try:
            data = json.loads(request.body or b"{}")
        except json.JSONDecodeError:
            return JsonResponse(
                {"error": "invalid_json", "message": "请求体不是合法 JSON"}, status=400
            )

        username = (data.get("username") or "").strip()
        password = data.get("password") or ""

        if not username or not password:
            return JsonResponse(
                {"error": "missing_fields", "message": "username and password are required"},
                status=400,
            )

        try:
            admin_user = AdminUser.objects.get(username=username)
        except AdminUser.DoesNotExist:
            return JsonResponse(
                {"error": "authentication_failed", "message": "用户名或密码错误"},
                status=401,
            )

        if not admin_user.is_active:
            return JsonResponse(
                {"error": "account_disabled", "message": "管理员账号已被禁用"},
                status=403,
            )

        if not admin_user.check_password(password):
            return JsonResponse(
                {"error": "authentication_failed", "message": "用户名或密码错误"},
                status=401,
            )

        # 创建管理员 session
        ttl = getattr(settings, "ADMIN_SESSION_TTL_SECONDS", 24 * 60 * 60)
        session = AdminSession.objects.create(
            admin_user=admin_user,
            username=admin_user.username,
            expires_at=timezone.now() + datetime.timedelta(seconds=ttl),
            ip_address=self._get_client_ip(request),
            user_agent=request.META.get("HTTP_USER_AGENT", "")[:512],
        )

        admin_user.last_login_at = timezone.now()
        admin_user.save(update_fields=["last_login_at"])

        logger.info("Admin user '%s' logged in", username)

        return JsonResponse({
            **_admin_session_payload(session.id, ttl),
            "username": admin_user.username,
            "nickname": admin_user.nickname,
        })

    @staticmethod
    def _get_client_ip(request):
        xff = request.META.get("HTTP_X_FORWARDED_FOR")
        if xff:
            return xff.split(",")[0].strip()
        return request.META.get("REMOTE_ADDR")


# ---------------------------------------------------------------------------
# POST /api/v1/admin/logout
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class AdminLogoutView(View):
    """
    管理员登出。撤销当前 AdminSession。
    """

    def post(self, request):
        auth = request.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return JsonResponse(
                {"error": "unauthorized", "message": "缺少 Bearer Token"}, status=401
            )
        token = auth.split(" ", 1)[1].strip()

        deleted, _ = AdminSession.objects.filter(id=token).delete()
        return JsonResponse({"ok": True, "revoked": deleted > 0})


# ---------------------------------------------------------------------------
# GET /api/v1/admin/me
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class AdminMeView(View):
    """
    当前管理员信息。

    仅接受 AdminUser session（独立管理员账号体系）。
    """

    def get(self, request):
        admin_user, err = require_staff(request)
        if err:
            return err

        return JsonResponse({
            "username": admin_user.username,
            "nickname": admin_user.nickname,
            "is_active": admin_user.is_active,
            "last_login_at": (
                admin_user.last_login_at.isoformat()
                if admin_user.last_login_at else None
            ),
            "account_type": "admin",
        })


# ---------------------------------------------------------------------------
# GET /api/v1/admin/dashboard
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class AdminDashboardView(View):
    """
    系统概览统计。

    # ── 后端对接预留 ──────────────────────────────────────────────
    # data-api="admin-dashboard"
    # 可在此处聚合更多业务指标（邮件数 / 存储用量等）。
    # ──────────────────────────────────────────────────────────────
    """

    def get(self, request):
        user, err = require_staff(request)
        if err:
            return err

        total_users = User.objects.count()
        active_users = User.objects.filter(status=User.STATUS_ACTIVE).count()
        pending_users = User.objects.filter(status=User.STATUS_PENDING).count()
        disabled_users = User.objects.filter(status=User.STATUS_DISABLED).count()
        total_oauth_apps = OAuth2Application.objects.count()
        total_sessions = UserSession.objects.filter(
            expires_at__gt=timezone.now()
        ).count()
        total_admin_sessions = AdminSession.objects.filter(
            expires_at__gt=timezone.now()
        ).count()

        return JsonResponse({
            "data": {
                "total_users": total_users,
                "active_users": active_users,
                "pending_users": pending_users,
                "disabled_users": disabled_users,
                "total_oauth_apps": total_oauth_apps,
                "total_sessions": total_sessions,
                "total_admin_sessions": total_admin_sessions,
            }
        })


# ---------------------------------------------------------------------------
# GET /api/v1/admin/users
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class AdminUserListView(View):
    """
    用户列表（分页 + 搜索 + 状态筛选）。

    Query Params:
      page       — 页码，默认 1
      page_size  — 每页条数，默认 20，最大 100
      search     — 按邮箱模糊搜索
      status     — 按状态精确筛选（pending / active / disabled）

    # ── 后端对接预留 ──────────────────────────────────────────────
    # data-api="admin-user-list"
    # 如需对接搜索服务（ES / Meilisearch），替换此处模糊查询即可。
    # ──────────────────────────────────────────────────────────────
    """

    def get(self, request):
        user, err = require_staff(request)
        if err:
            return err

        qs = User.objects.all().order_by("-created_at")

        search = request.GET.get("search", "").strip()
        if search:
            qs = qs.filter(email_address__icontains=search)

        status = request.GET.get("status", "").strip()
        if status in (User.STATUS_PENDING, User.STATUS_ACTIVE, User.STATUS_DISABLED):
            qs = qs.filter(status=status)

        try:
            page = int(request.GET.get("page", "1"))
        except (ValueError, TypeError):
            page = 1
        try:
            page_size = int(request.GET.get("page_size", "20"))
        except (ValueError, TypeError):
            page_size = 20

        page_obj, total, has_next = _paginate(qs, page, page_size)

        users_data = [
            {
                "id": u.id,
                "email": u.email_address,
                "nickname": u.nickname,
                "status": u.status,
                "is_staff": u.is_staff,
                "is_active": u.is_active,
                "created_at": u.created_at.isoformat() if u.created_at else None,
                "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None,
            }
            for u in page_obj
        ]

        return JsonResponse({
            "data": users_data,
            "pagination": {
                "page": page,
                "page_size": page_size,
                "total": total,
                "has_next": has_next,
            },
        })


# ---------------------------------------------------------------------------
# GET /api/v1/admin/users/<id>
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class AdminUserDetailView(View):
    """
    单用户详情。

    # ── 后端对接预留 ──────────────────────────────────────────────
    # data-api="admin-user-detail"
    # ──────────────────────────────────────────────────────────────
    """

    def get(self, request, user_id):
        user, err = require_staff(request)
        if err:
            return err

        try:
            target = User.objects.get(id=user_id)
        except User.DoesNotExist:
            return JsonResponse(
                {"error": "not_found", "message": "用户不存在"}, status=404
            )

        return JsonResponse({
            "data": {
                "id": target.id,
                "email": target.email_address,
                "nickname": target.nickname,
                "status": target.status,
                "is_staff": target.is_staff,
                "is_active": target.is_active,
                "avatar_url": target.avatar_url,
                "created_at": target.created_at.isoformat() if target.created_at else None,
                "last_login_at": target.last_login_at.isoformat() if target.last_login_at else None,
            }
        })


# ---------------------------------------------------------------------------
# PUT /api/v1/admin/users/<id>
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class AdminUserUpdateView(View):
    """
    更新用户信息（status / is_staff / is_active / nickname）。

    Body:
      {
        "status": "active",       // optional
        "is_staff": true,         // optional
        "is_active": true,        // optional
        "nickname": "新昵称"       // optional
      }

    # ── 后端对接预留 ──────────────────────────────────────────────
    # data-api="admin-user-update"
    # 如需审计日志，可在 save 后写入 AuditLog 表。
    # ──────────────────────────────────────────────────────────────
    """

    def put(self, request, user_id):
        user, err = require_staff(request)
        if err:
            return err

        try:
            target = User.objects.get(id=user_id)
        except User.DoesNotExist:
            return JsonResponse(
                {"error": "not_found", "message": "用户不存在"}, status=404
            )

        try:
            data = json.loads(request.body or b"{}")
        except json.JSONDecodeError:
            return JsonResponse(
                {"error": "invalid_json", "message": "请求体不是合法 JSON"}, status=400
            )

        update_fields = []

        valid_statuses = {User.STATUS_PENDING, User.STATUS_ACTIVE, User.STATUS_DISABLED}
        if "status" in data:
            if data["status"] not in valid_statuses:
                return JsonResponse(
                    {"error": "invalid_status", "message": "无效的用户状态"}, status=400
                )
            target.status = data["status"]
            update_fields.append("status")

        if "is_staff" in data:
            if not isinstance(data["is_staff"], bool):
                return JsonResponse(
                    {"error": "invalid_type", "message": "is_staff 必须为布尔值"}, status=400
                )
            target.is_staff = data["is_staff"]
            update_fields.append("is_staff")

        if "is_active" in data:
            if not isinstance(data["is_active"], bool):
                return JsonResponse(
                    {"error": "invalid_type", "message": "is_active 必须为布尔值"}, status=400
                )
            target.is_active = data["is_active"]
            update_fields.append("is_active")

        if "nickname" in data:
            nickname = (data["nickname"] or "").strip()
            if len(nickname) > 64:
                return JsonResponse(
                    {"error": "invalid_nickname", "message": "昵称不能超过 64 个字符"}, status=400
                )
            target.nickname = nickname
            update_fields.append("nickname")

        if update_fields:
            target.save(update_fields=update_fields)

        return JsonResponse({
            "data": {
                "id": target.id,
                "email": target.email_address,
                "nickname": target.nickname,
                "status": target.status,
                "is_staff": target.is_staff,
                "is_active": target.is_active,
            }
        })


# ---------------------------------------------------------------------------
# GET /api/v1/admin/oauth-apps
# ---------------------------------------------------------------------------

def _normalize_redirect_uris(value) -> list:
    """把前端传入的回调地址列表清洗为去重、去空白的字符串列表。

    容忍从日志/文档整行复制的常见杂质：首尾引号、逗号。
    """
    if isinstance(value, str):
        value = [line for line in value.splitlines()]
    if not isinstance(value, list):
        return []
    cleaned: list = []
    for item in value:
        if not isinstance(item, str):
            continue
        uri = item.strip()
        # 剥掉首尾成对出现的引号与逗号（可能多层嵌套，循环两次）
        for _ in range(2):
            if len(uri) >= 2 and uri[0] == uri[-1] and uri[0] in "'\"`":
                uri = uri[1:-1].strip()
            uri = uri.rstrip(",").strip()
        if uri and uri not in cleaned:
            cleaned.append(uri)
    return cleaned


@method_decorator(csrf_exempt, name="dispatch")
class AdminOAuthAppListView(View):
    """
    全量 OAuth2 应用列表（跨所有用户）。

    # ── 后端对接预留 ──────────────────────────────────────────────
    # data-api="admin-oauth-app-list"
    # 可增加分页、搜索、按 owner 筛选等参数。
    # ──────────────────────────────────────────────────────────────
    """

    def get(self, request):
        user, err = require_staff(request)
        if err:
            return err

        apps = OAuth2Application.objects.select_related("owner").order_by("-created_at")

        apps_data = [
            {
                "id": app.id,
                "name": app.name,
                "description": app.description,
                "clientId": app.client_id,
                "scopes": app.allowed_scopes,
                "redirectUri": app.redirect_uri,
                "redirectUris": app.redirect_uris,
                "isActive": app.is_active,
                "ownerId": app.owner_id,
                "ownerEmail": app.owner.email_address if app.owner else None,
                "createdAt": app.created_at.isoformat(),
            }
            for app in apps
        ]

        return JsonResponse({"data": apps_data})

    def post(self, request):
        user, err = require_staff(request)
        if err:
            return err

        try:
            body = json.loads(request.body)
        except (json.JSONDecodeError, ValueError):
            return JsonResponse({"error": "无效请求"}, status=400)

        name = body.get("name", "").strip()
        redirect_uri = body.get("redirectUri", "").strip()
        redirect_uris = _normalize_redirect_uris(body.get("redirectUris"))
        scopes = body.get("scopes", [])
        description = body.get("description", "").strip()

        if not name:
            return JsonResponse({"error": "应用名称不能为空"}, status=400)
        if not redirect_uri:
            return JsonResponse({"error": "回调地址不能为空"}, status=400)
        if not isinstance(scopes, list) or len(scopes) == 0:
            return JsonResponse({"error": "至少选择一项权限"}, status=400)

        from django.contrib.auth.hashers import make_password
        import secrets

        raw_secret = secrets.token_urlsafe(48)
        app = OAuth2Application.objects.create(
            name=name,
            description=description,
            redirect_uri=redirect_uri,
            redirect_uris=redirect_uris,
            allowed_scopes=scopes,
            client_secret=make_password(raw_secret),
            is_active=True,
        )

        return JsonResponse({
            "data": {
                "id": app.id,
                "name": app.name,
                "description": app.description,
                "clientId": app.client_id,
                "clientSecret": raw_secret,
                "scopes": app.allowed_scopes,
                "redirectUri": app.redirect_uri,
                "redirectUris": app.redirect_uris,
                "isActive": app.is_active,
                "createdAt": app.created_at.isoformat(),
            }
        }, status=201)


# ---------------------------------------------------------------------------
# GET/PUT/DELETE /api/v1/admin/oauth-apps/<id>
# POST /api/v1/admin/oauth-apps/<id>/refresh
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class AdminOAuthAppDetailView(View):

    def get(self, request, app_id):
        user, err = require_staff(request)
        if err:
            return err

        try:
            app = OAuth2Application.objects.select_related("owner").get(pk=app_id)
        except OAuth2Application.DoesNotExist:
            return JsonResponse({"error": "应用不存在"}, status=404)

        return JsonResponse({
            "data": {
                "id": app.id,
                "name": app.name,
                "description": app.description,
                "clientId": app.client_id,
                "scopes": app.allowed_scopes,
                "redirectUri": app.redirect_uri,
                "redirectUris": app.redirect_uris,
                "isActive": app.is_active,
                "ownerId": app.owner_id,
                "ownerEmail": app.owner.email_address if app.owner else None,
                "createdAt": app.created_at.isoformat(),
            }
        })

    def put(self, request, app_id):
        user, err = require_staff(request)
        if err:
            return err

        try:
            app = OAuth2Application.objects.get(pk=app_id)
        except OAuth2Application.DoesNotExist:
            return JsonResponse({"error": "应用不存在"}, status=404)

        try:
            body = json.loads(request.body)
        except (json.JSONDecodeError, ValueError):
            return JsonResponse({"error": "无效请求"}, status=400)

        if "name" in body:
            val = body["name"].strip()
            if not val:
                return JsonResponse({"error": "应用名称不能为空"}, status=400)
            app.name = val
        if "description" in body:
            app.description = body["description"].strip()
        if "redirectUri" in body:
            val = body["redirectUri"].strip()
            if not val:
                return JsonResponse({"error": "回调地址不能为空"}, status=400)
            app.redirect_uri = val
        if "redirectUris" in body:
            app.redirect_uris = _normalize_redirect_uris(body["redirectUris"])
        if "scopes" in body:
            scopes = body["scopes"]
            if not isinstance(scopes, list) or len(scopes) == 0:
                return JsonResponse({"error": "至少选择一项权限"}, status=400)
            app.allowed_scopes = scopes
        if "isActive" in body:
            app.is_active = bool(body["isActive"])

        app.save()

        return JsonResponse({
            "data": {
                "id": app.id,
                "name": app.name,
                "description": app.description,
                "clientId": app.client_id,
                "scopes": app.allowed_scopes,
                "redirectUri": app.redirect_uri,
                "redirectUris": app.redirect_uris,
                "isActive": app.is_active,
                "ownerId": app.owner_id,
                "ownerEmail": app.owner.email_address if app.owner else None,
                "createdAt": app.created_at.isoformat(),
            }
        })

    def delete(self, request, app_id):
        user, err = require_staff(request)
        if err:
            return err

        try:
            app = OAuth2Application.objects.get(pk=app_id)
        except OAuth2Application.DoesNotExist:
            return JsonResponse({"error": "应用不存在"}, status=404)

        app.delete()
        return JsonResponse({"ok": True})


@method_decorator(csrf_exempt, name="dispatch")
class AdminOAuthAppRefreshView(View):

    def post(self, request, app_id):
        user, err = require_staff(request)
        if err:
            return err

        try:
            app = OAuth2Application.objects.get(pk=app_id)
        except OAuth2Application.DoesNotExist:
            return JsonResponse({"error": "应用不存在"}, status=404)

        from django.contrib.auth.hashers import make_password
        import secrets

        raw_secret = secrets.token_urlsafe(48)
        app.client_secret = make_password(raw_secret)
        app.save(update_fields=["client_secret", "updated_at"])

        return JsonResponse({
            "data": {
                "clientId": app.client_id,
                "clientSecret": raw_secret,
            }
        })


# ---------------------------------------------------------------------------
# GET /api/v1/admin/stats
# ---------------------------------------------------------------------------

@method_decorator(csrf_exempt, name="dispatch")
class AdminStatsView(View):
    """
    详细系统指标，供仪表盘图表渲染。

    返回:
      users_by_status           — 按状态分组的用户数
      users_by_day_last_30d     — 近 30 天每日新增用户
      oauth_apps_by_day_last_30d — 近 30 天每日新增 OAuth2 应用
      active_sessions_count    — 当前有效会话数
      active_admin_sessions_count — 当前有效管理员会话数

    # ── 后端对接预留 ──────────────────────────────────────────────
    # data-api="admin-stats"
    # 如需更长时间范围或更细粒度（小时级），
    # 可接受 query params 控制 range / interval。
    # ──────────────────────────────────────────────────────────────
    """

    def get(self, request):
        user, err = require_staff(request)
        if err:
            return err

        now = timezone.now()
        thirty_days_ago = now - datetime.timedelta(days=30)

        # ── 按状态分组 ──
        users_by_status = {}
        status_counts = (
            User.objects.values("status")
            .annotate(count=Count("id"))
            .order_by("status")
        )
        for row in status_counts:
            users_by_status[row["status"]] = row["count"]

        # ── 近 30 天每日新增用户 ──
        users_by_day = []
        user_daily = (
            User.objects.filter(created_at__gte=thirty_days_ago)
            .annotate(day=TruncDate("created_at"))
            .values("day")
            .annotate(count=Count("id"))
            .order_by("day")
        )
        for row in user_daily:
            if not row["day"]:
                # 某些数据库/时区组合下 TruncDate 可能产生 NULL 分组，跳过避免前端 key 碰撞
                continue
            users_by_day.append({
                "date": row["day"].isoformat(),
                "count": row["count"],
            })

        # ── 近 30 天每日新增 OAuth2 应用 ──
        oauth_apps_by_day = []
        app_daily = (
            OAuth2Application.objects.filter(created_at__gte=thirty_days_ago)
            .annotate(day=TruncDate("created_at"))
            .values("day")
            .annotate(count=Count("id"))
            .order_by("day")
        )
        for row in app_daily:
            if not row["day"]:
                continue
            oauth_apps_by_day.append({
                "date": row["day"].isoformat(),
                "count": row["count"],
            })

        # ── 当前有效会话数 ──
        active_sessions_count = UserSession.objects.filter(
            expires_at__gt=now
        ).count()

        # ── 当前有效管理员会话数 ──
        active_admin_sessions_count = AdminSession.objects.filter(
            expires_at__gt=now
        ).count()

        return JsonResponse({
            "data": {
                "users_by_status": users_by_status,
                "users_by_day_last_30d": users_by_day,
                "oauth_apps_by_day_last_30d": oauth_apps_by_day,
                "active_sessions_count": active_sessions_count,
                "active_admin_sessions_count": active_admin_sessions_count,
            }
        })
