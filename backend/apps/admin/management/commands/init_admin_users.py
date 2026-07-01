"""
初始化管理员账号

从 config.yaml 的 admin_users 节读取账户密码，
对 admin_users 表执行完整同步检查。

用法：
  python manage.py init_admin_users                # 完整同步（含密码更新）
  python manage.py init_admin_users --no-sync-pw   # 不同步密码，仅告警
"""

from django.core.management.base import BaseCommand

from apps.admin.signals import sync_admin_users


class Command(BaseCommand):
    help = "从 config.yaml 初始化/同步管理员账号（独立于邮箱用户体系）"

    def add_arguments(self, parser):
        parser.add_argument(
            "--no-sync-pw",
            action="store_true",
            help="检测到密码与 YAML 不一致时仅告警，不自动更新",
        )

    def handle(self, *args, **options):
        force_password = not options.get("no_sync_pw", False)
        stats = sync_admin_users(force_password=force_password)

        if not stats:
            self.stdout.write(self.style.WARNING("config.yaml 中未配置 admin_users，跳过"))
            return

        self.stdout.write(self.style.SUCCESS(
            f"\n初始化检查完成: 创建 {stats['created']} / "
            f"同步 {stats['updated']} / 密码更新 {stats['password_synced']} / "
            f"跳过 {stats['skipped']} / 孤儿 {stats['orphaned']}"
        ))
