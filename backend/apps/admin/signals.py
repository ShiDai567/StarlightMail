"""
管理员账号自动初始化 & 同步检查

后端每次启动时从 config.yaml 读取 admin_users 配置，执行完整检查流程：
1. 创建 YAML 中有但 DB 中不存在的新管理员
2. 同步已存在管理员的 nickname / is_active
3. 检测密码是否与 YAML 一致，默认自动同步（可关闭）
4. 标记 YAML 中不存在但 DB 中存在的孤儿账号（仅告警，不删除）
"""

import logging

from core.config_loader import config

logger = logging.getLogger(__name__)


def sync_admin_users(force_password: bool = True) -> dict:
    """
    从 config.yaml 读取 admin_users，对 admin_users 表执行完整同步检查。

    Args:
        force_password: 为 True 时，若 YAML 密码与库中哈希不一致则更新密码；
                        为 False 时仅告警，不更新。

    Returns:
        dict: 统计信息 { created, updated, password_synced, skipped, orphaned }
    """
    from apps.admin.models import AdminUser

    admin_users_cfg = config.get("admin_users", [])
    if not admin_users_cfg:
        logger.warning("config.yaml 中未配置 admin_users，跳过管理员初始化")
        return {"created": 0, "updated": 0, "password_synced": 0, "skipped": 0, "orphaned": 0}

    stats = {"created": 0, "updated": 0, "password_synced": 0, "skipped": 0, "orphaned": 0}

    yaml_usernames = set()

    for entry in admin_users_cfg:
        username = entry.get("username", "").strip()
        password = entry.get("password", "").strip()
        nickname = entry.get("nickname", "").strip()

        if not username or not password:
            logger.warning("跳过无效配置项: username=%r（缺少 username 或 password）", username)
            continue

        yaml_usernames.add(username)
        existing = AdminUser.objects.filter(username=username).first()

        if existing:
            updated = False
            fields = []

            if nickname and existing.nickname != nickname:
                existing.nickname = nickname
                fields.append("nickname")
                updated = True

            if not existing.is_active:
                existing.is_active = True
                fields.append("is_active")
                updated = True

            if not existing.check_password(password):
                if force_password:
                    existing.set_password(password)
                    fields.append("password_hash")
                    stats["password_synced"] += 1
                    logger.info("管理员账号密码已同步: %s", username)
                else:
                    logger.warning(
                        "管理员账号密码与 YAML 不一致（未自动更新）: %s", username
                    )

            if updated or "password_hash" in fields:
                existing.save(update_fields=fields + ["updated_at"])
                stats["updated"] += 1
                if fields:
                    logger.info(
                        "管理员账号已同步: %s (字段: %s)", username, ", ".join(fields)
                    )
            else:
                stats["skipped"] += 1
        else:
            admin_user = AdminUser(username=username, nickname=nickname, is_active=True)
            admin_user.set_password(password)
            admin_user.save()
            stats["created"] += 1
            logger.info("创建管理员账号: %s", username)

    orphaned = AdminUser.objects.exclude(username__in=yaml_usernames)
    orphaned_count = orphaned.count()
    if orphaned_count:
        stats["orphaned"] = orphaned_count
        orphaned_names = list(orphaned.values_list("username", flat=True))
        logger.warning(
            "发现 %d 个孤儿管理员账号（YAML 中未配置）: %s",
            orphaned_count,
            ", ".join(orphaned_names),
        )

    logger.info(
        "管理员初始化检查完成: 创建 %d / 同步 %d / 密码更新 %d / 跳过 %d / 孤儿 %d",
        stats["created"],
        stats["updated"],
        stats["password_synced"],
        stats["skipped"],
        stats["orphaned"],
    )
    return stats
