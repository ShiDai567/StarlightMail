import logging

from django.apps import AppConfig
from django.core.signals import setting_changed
from django.db.models.signals import post_migrate
from django.dispatch import receiver

logger = logging.getLogger(__name__)

_post_migrate_connected = False


class AdminConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.admin"
    label = "slm_admin"
    verbose_name = "后台管理"

    def ready(self):
        """
        App 初始化钩子。

        注意：Django 在 ``AppConfig.ready()`` 执行时仍处于 APPS_NOT_READY 阶段，
        直接在此处访问数据库会触发 ``RuntimeWarning: Accessing the database during
        app initialization is discouraged``。因此本方法只负责注册信号：
        - ``post_migrate`` 在 migrate 命令完成所有应用迁移之后触发，可以安全访问数据库。
        """
        global _post_migrate_connected
        if _post_migrate_connected:
            return
        _post_migrate_connected = True

        try:
            post_migrate.connect(_on_post_migrate, sender=self, dispatch_uid="slm_admin_post_migrate")
        except Exception:
            logger.warning("注册 post_migrate 信号失败，管理员自动初始化可能不会自动执行", exc_info=True)


def _on_post_migrate(sender, **kwargs):
    """
    在 migrate 命令对 sender 应用执行完毕后触发，用于同步管理员账号。

    仅在 ``apps.admin`` 自身迁移完成后执行一次，避免每个 app 迁移后都重复同步。
    """
    try:
        from .signals import sync_admin_users
    except Exception:
        logger.warning("加载管理员同步函数失败", exc_info=True)
        return

    try:
        sync_admin_users(force_password=True)
    except Exception:
        logger.warning("管理员初始化检查失败", exc_info=True)


@receiver(setting_changed)
def _reload_admin_config(*args, **kwargs):
    """
    保留扩展点：当 Django 设置变更时可重读 config.yaml。此处仅占位，
    当前实现不执行任何动作，避免在未就绪阶段访问数据库。
    """
    return
