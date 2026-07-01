from django.apps import AppConfig


class AdminConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.admin"
    label = "slm_admin"
    verbose_name = "后台管理"

    def ready(self):
        import sys
        if "migrate" in sys.argv or "makemigrations" in sys.argv:
            return
        try:
            from .signals import sync_admin_users
            sync_admin_users(force_password=True)
        except Exception:
            import logging
            logging.getLogger(__name__).warning(
                "管理员初始化检查跳过（数据库表可能尚未迁移）"
            )
