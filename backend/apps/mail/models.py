"""
邮件服务数据模型

定义本地缓存的邮件数据结构，用于首次登录全量同步和后续增量同步。

- UserMailAccount: 用户邮箱账号（关联用户 + 域名配置）
- SyncedMail: 缓存邮件（增加联系人关联 + 附件标记）
- MailAttachment: 邮件附件独立存储
- MailContact: 联系人/通讯录
"""

import uuid
from django.db import models
from django.conf import settings


# ---------------------------------------------------------------------------
# UserMailAccount — 用户邮箱账号
# ---------------------------------------------------------------------------

class UserMailAccount(models.Model):
    """
    用户邮箱账号表。
    每个邮箱账号（email + domain）对应一条记录。
    新增：关联系统用户 + 邮件域名配置。
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="mail_accounts",
        db_index=True,
        verbose_name="归属用户",
    )
    email = models.EmailField(
        unique=True, db_index=True, verbose_name="邮箱地址"
    )

    display_name = models.CharField(
        max_length=128, blank=True, default="", verbose_name="账号别名"
    )
    is_primary = models.BooleanField(
        default=False, verbose_name="是否主账号"
    )

    is_first_synced = models.BooleanField(
        default=False, verbose_name="是否已完成首次全量同步"
    )
    last_synced_at = models.DateTimeField(
        null=True, blank=True, verbose_name="最后同步时间"
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="更新时间")

    class Meta:
        db_table = "user_mail_accounts"
        verbose_name = "用户邮箱账号"
        verbose_name_plural = "用户邮箱账号"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "email"],
                name="unique_mail_account_per_user",
            ),
        ]

    def __str__(self):
        return self.email


# ---------------------------------------------------------------------------
# MailContact — 联系人
# ---------------------------------------------------------------------------

class MailContact(models.Model):
    """
    联系人/通讯录。
    自动从收发邮件中提取，支持常用联系人标记。
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="contacts",
        db_index=True,
        verbose_name="所属用户",
    )
    email = models.EmailField(db_index=True, verbose_name="联系人邮箱")
    display_name = models.CharField(
        max_length=128, blank=True, default="", verbose_name="显示名称"
    )
    organization = models.CharField(
        max_length=255, blank=True, default="", verbose_name="所属组织"
    )

    is_favorite = models.BooleanField(
        default=False, verbose_name="是否常用联系人"
    )
    last_used_at = models.DateTimeField(
        null=True, blank=True, verbose_name="最后使用时间"
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="更新时间")

    class Meta:
        db_table = "mail_contacts"
        verbose_name = "联系人"
        verbose_name_plural = "联系人"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "email"],
                name="unique_contact_per_user",
            ),
        ]

    def __str__(self):
        return self.display_name or self.email


# ---------------------------------------------------------------------------
# SyncedMail — 缓存邮件
# ---------------------------------------------------------------------------

class SyncedMail(models.Model):
    """
    缓存的邮件表。
    从 IMAP 服务器同步下来的邮件，存储完整的邮件元数据和内容摘要。
    新增：has_attachments 标记 + sender_contact 关联。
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
    imap_uid = models.CharField(
        max_length=64, db_index=True, verbose_name="IMAP UID"
    )

    # 邮件元数据
    subject = models.CharField(max_length=1024, default="", verbose_name="主题")
    sender = models.CharField(max_length=512, default="", verbose_name="发件人")
    sender_contact = models.ForeignKey(
        MailContact,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sent_mails",
        verbose_name="发件人联系人",
    )
    recipients = models.TextField(default="", verbose_name="收件人")
    date = models.DateTimeField(
        null=True, blank=True, verbose_name="发送时间"
    )
    message_id = models.CharField(
        max_length=512, db_index=True, blank=True, default="",
        verbose_name="Message-ID",
    )

    # 正文内容
    body_preview = models.TextField(default="", verbose_name="正文摘要")
    body_html = models.TextField(
        default="", verbose_name="HTML 正文",
        help_text="完整 HTML 正文，用于详情页",
    )
    body_text = models.TextField(
        default="", verbose_name="纯文本正文",
        help_text="完整纯文本正文",
    )

    # 状态标记
    is_read = models.BooleanField(
        default=False, db_index=True, verbose_name="已读"
    )
    is_deleted = models.BooleanField(
        default=False, db_index=True, verbose_name="已删除"
    )
    is_starred = models.BooleanField(
        default=False, db_index=True, verbose_name="星标"
    )
    has_attachments = models.BooleanField(
        default=False, db_index=True, verbose_name="有附件"
    )
    folder = models.CharField(
        max_length=128, default="INBOX", db_index=True, verbose_name="所属文件夹"
    )

    # 同步时间戳
    synced_at = models.DateTimeField(auto_now=True, verbose_name="同步时间")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")

    class Meta:
        db_table = "synced_mails"
        verbose_name = "同步邮件"
        verbose_name_plural = "同步邮件"
        constraints = [
            models.UniqueConstraint(
                fields=["user_account", "folder", "imap_uid"],
                name="unique_mail_per_folder_uid",
            ),
        ]
        indexes = [
            models.Index(
                fields=["user_account", "folder", "date"],
                name="synced_mail_folder_date_idx",
            ),
            models.Index(
                fields=["user_account", "is_read", "is_deleted"],
                name="synced_mail_read_deleted_idx",
            ),
            models.Index(
                fields=["user_account", "is_starred"],
                name="synced_mail_starred_idx",
            ),
        ]

    def __str__(self):
        return f"{self.sender} - {self.subject[:50]}"


# ---------------------------------------------------------------------------
# MailAttachment — 邮件附件
# ---------------------------------------------------------------------------

class MailAttachment(models.Model):
    """
    邮件附件独立存储。
    小附件（<1MB）直接存二进制；大附件存文件系统/对象存储。
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    mail = models.ForeignKey(
        SyncedMail,
        on_delete=models.CASCADE,
        related_name="attachments",
        db_index=True,
        verbose_name="所属邮件",
    )
    filename = models.CharField(max_length=255, verbose_name="原始文件名")
    content_type = models.CharField(
        max_length=127, verbose_name="MIME 类型"
    )
    size = models.PositiveIntegerField(verbose_name="文件大小（字节）")

    # 小附件直接存数据库
    content = models.BinaryField(
        null=True, blank=True, verbose_name="附件内容",
        help_text="小于 1MB 的附件直接存储二进制内容",
    )
    # 大附件存外部存储
    storage_path = models.CharField(
        max_length=512, blank=True, default="", verbose_name="存储路径",
        help_text="文件系统路径或对象存储 key",
    )

    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")

    class Meta:
        db_table = "mail_attachments"
        verbose_name = "邮件附件"
        verbose_name_plural = "邮件附件"
        indexes = [
            models.Index(fields=["mail", "filename"]),
        ]

    def __str__(self):
        return f"{self.filename} ({self.size} bytes)"

    @property
    def is_large(self):
        """是否为大附件（>1MB，存储在外部）"""
        return bool(self.storage_path)
