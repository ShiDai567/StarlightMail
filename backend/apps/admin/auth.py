"""
后台管理 — 鉴权辅助

管理员鉴权仅接受独立 AdminUser 账号体系，
不再回退到邮箱用户的 is_staff 判断。
"""

import logging

from django.http import JsonResponse

from apps.admin.models import AdminSession, AdminUser

logger = logging.getLogger(__name__)


def _resolve_admin_session(auth_header: str):
    """
    从 Authorization: Bearer <token> 解析 AdminSession。
    返回 AdminUser 或 None。
    """
    if not auth_header or not auth_header.startswith("Bearer "):
        return None

    token = auth_header.split(" ", 1)[1].strip()
    if not token:
        return None

    try:
        session = AdminSession.objects.select_related("admin_user").get(id=token)
    except (AdminSession.DoesNotExist, Exception):
        return None

    if session.is_expired:
        return None

    if not session.admin_user.is_active:
        return None

    # 滑动续期（节流）
    from django.conf import settings
    from django.utils import timezone
    ttl = getattr(settings, "ADMIN_SESSION_TTL_SECONDS", 24 * 60 * 60)
    half = ttl // 2
    remaining = (session.expires_at - timezone.now()).total_seconds()
    if remaining < half:
        session.touch()

    return session.admin_user


def require_staff(request):
    """
    管理员鉴权守卫。

    仅接受独立管理员账号（AdminUser）通过 AdminSession 认证，
    不再回退到邮箱用户的 is_staff 判断。

    返回 (AdminUser, error_response) 元组：
    - 鉴权通过 → (AdminUser, None)
    - 否则 → (None, JsonResponse)

    # ── 后端对接预留 ──────────────────────────────────────────────
    # 如需更细粒度的 RBAC，可在此处扩展角色/权限校验逻辑。
    # ──────────────────────────────────────────────────────────────
    """
    auth_header = request.headers.get("Authorization", "")
    admin_user = _resolve_admin_session(auth_header)
    if admin_user:
        return admin_user, None
    return None, JsonResponse(
        {"error": "unauthorized", "message": "请先以管理员账号登录"}, status=401
    )
