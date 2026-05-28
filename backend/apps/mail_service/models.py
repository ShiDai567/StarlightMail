"""
邮件服务数据模型

定义本地缓存的邮件数据结构，用于首次登录全量同步和后续增量同步。
"""

import uuid
from django.db import models


class UserMailAccount(models.Model):
    """
    用户邮箱账号表
    每个邮箱账号（email+domain）对应一条记录，用于标记是否首次同步。
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True, db_index=True, verbose_name="邮箱地址")
    # 注意：出于安全考虑，我们不存储明文密码；这里记录账号状态。
    is_first_synced = models.BooleanField(default=False, verbose_name="是否已完成首次全量同步")
    last_synced_at = models.DateTimeField(null=True, blank=True, verbose_name="最后同步时间")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="更新时间")

    class Meta:
        db_table = "user_mail_accounts"
        verbose_name = "用户邮箱账号"
        verbose_name_plural = "用户邮箱账号"

    def __str__(self):
        return self.email


class SyncedMail(models.Model):
    """
    缓存的邮件表
    从 IMAP 服务器同步下来的邮件，存储完整的邮件元数据和内容摘要。
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    # 关联用户邮箱
    user_account = models.ForeignKey(
        UserMailAccount,
        on_delete=models.CASCADE,
        related_name="synced_mails",
        db_index=True,
        verbose_name="所属邮箱账号",
    )

    # IMAP 服务器上的唯一标识（UID）
    imap_uid = models.CharField(max_length=64, db_index=True, verbose_name="IMAP UID")

    # 邮件元数据
    subject = models.CharField(max_length=1024, default="", verbose_name="主题")
    sender = models.CharField(max_length=512, default="", verbose_name="发件人")
    recipients = models.TextField(default="", verbose_name="收件人")
    date = models.DateTimeField(null=True, blank=True, verbose_name="发送时间")
    message_id = models.CharField(max_length=512, db_index=True, blank=True, default="", verbose_name="Message-ID")

    # 正文内容（存储纯文本摘要）
    body_preview = models.TextField(default="", verbose_name="正文摘要")
    body_html = models.TextField(default="", verbose_name="HTML 正文", help_text="完整 HTML 正文，用于详情页")
    body_text = models.TextField(default="", verbose_name="纯文本正文", help_text="完整纯文本正文")

    # 状态标记
    is_read = models.BooleanField(default=False, db_index=True, verbose_name="已读")
    is_deleted = models.BooleanField(default=False, db_index=True, verbose_name="已删除")
    is_starred = models.BooleanField(default=False, verbose_name="星标")
    folder = models.CharField(max_length=128, default="INBOX", db_index=True, verbose_name="所属文件夹")

    # 同步时间戳
    synced_at = models.DateTimeField(auto_now=True, verbose_name="同步时间")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")

    class Meta:
        db_table = "synced_mails"
        verbose_name = "同步邮件"
        verbose_name_plural = "同步邮件"
        # 保证同一邮箱同一文件夹同一 UID 唯一
        constraints = [
            models.UniqueConstraint(
                fields=["user_account", "folder", "imap_uid"],
                name="unique_mail_per_folder_uid",
            )
        ]
        indexes = [
            models.Index(fields=["user_account", "folder", "date"]),
            models.Index(fields=["user_account", "is_read", "is_deleted"]),
        ]

    def __str__(self):
        return f"{self.sender} - {self.subject[:50]}"
