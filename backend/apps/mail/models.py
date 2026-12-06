"""
邮件领域模型

严格遵循 doc/pro.md §2~§5 的设计。

核心设计要点：
- MailFolder（IMAP 文件夹映射）：保存每用户每文件夹的 uid_validity / uid_next，
  用于支持增量同步与本地缓存失效检测。
- Email（邮件元数据）：**只存头，不存正文**。每条记录对应 IMAP 一封邮件。
  索引设计：UNIQUE(folder_id, msg_uid) 防重复；INDEX(folder_id, mail_date DESC) 加速列表。
- EmailContent（邮件正文）：1:1 关联 email 独立成表，规避大字段污染列表查询。
- Attachment（附件）：记录文件名 / MIME / 大小 / 存储位置 / CID（内嵌图片用）。
"""

from django.conf import settings
from django.db import models


# ---------------------------------------------------------------------------
# MailFolder
# ---------------------------------------------------------------------------

class MailFolder(models.Model):
    """
    用户邮箱的文件夹映射。每用户一份，记录 IMAP 真实路径、显示名、
    增量同步游标（uid_validity / uid_next）、未读计数。
    """

    id = models.BigAutoField(primary_key=True)

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="mail_folders",
        db_index=True,
        verbose_name="所属用户",
    )

    # 前端展示名，如「收件箱 / 已发送 / 草稿箱 / 垃圾邮件 / 自定义文件夹」
    name = models.CharField(
        max_length=255, verbose_name="文件夹显示名"
    )

    # IMAP 服务器上的真实路径（区分大小写、可能含特殊字符）
    path = models.CharField(
        max_length=500, verbose_name="IMAP 真实路径"
    )

    parent = models.ForeignKey(
        "self",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="children",
        verbose_name="父文件夹",
    )

    # 类别标签（前端按类别决定走哪一个语义文件夹）
    KIND_INBOX = "inbox"
    KIND_SENT = "sent"
    KIND_DRAFTS = "drafts"
    KIND_JUNK = "junk"
    KIND_TRASH = "trash"
    KIND_ARCHIVE = "archive"
    KIND_CUSTOM = "custom"
    KIND_CHOICES = [
        (KIND_INBOX, "收件箱"),
        (KIND_SENT, "已发送"),
        (KIND_DRAFTS, "草稿箱"),
        (KIND_JUNK, "垃圾邮件"),
        (KIND_TRASH, "已删除"),
        (KIND_ARCHIVE, "已归档"),
        (KIND_CUSTOM, "自定义"),
    ]
    kind = models.CharField(
        max_length=16,
        choices=KIND_CHOICES,
        default=KIND_CUSTOM,
        db_index=True,
        verbose_name="文件夹类别",
    )

    # IMAP 缓存校验标识
    # 若与服务器返回的 UIDVALIDITY 不一致，必须清空该文件夹本地缓存后重新全量同步
    uid_validity = models.BigIntegerField(
        default=0, verbose_name="UIDVALIDITY"
    )

    # 下一个预期的 UID。增量同步时只取 UID >= uid_next 的新邮件
    uid_next = models.BigIntegerField(
        default=1, db_index=True, verbose_name="uid_next"
    )

    # 未读邮件计数缓存（GET 列表时由后台同步任务刷新）
    unread_count = models.IntegerField(
        default=0, verbose_name="未读计数"
    )

    # 该文件夹下本地缓存的邮件总数
    total_count = models.IntegerField(
        default=0, verbose_name="本地邮件总数"
    )

    last_synced_at = models.DateTimeField(
        null=True, blank=True, verbose_name="最后同步时间"
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="更新时间")

    class Meta:
        db_table = "mail_folders"
        verbose_name = "邮件文件夹"
        verbose_name_plural = "邮件文件夹"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "path"],
                name="uniq_folder_per_user_path",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "kind"], name="folder_user_kind_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.user_id}::{self.path}"


class RetiredDraftRevision(models.Model):
    """An obsolete IMAP draft UID awaiting cleanup after a committed edit."""

    folder = models.ForeignKey(MailFolder, on_delete=models.CASCADE)
    uid_validity = models.BigIntegerField()
    uid = models.BigIntegerField()

    class Meta:
        db_table = "mail_retired_draft_revisions"
        constraints = [
            models.UniqueConstraint(
                fields=["folder", "uid_validity", "uid"], name="uniq_retired_draft_uid"
            ),
        ]


# ---------------------------------------------------------------------------
# Email
# ---------------------------------------------------------------------------

class Email(models.Model):
    """
    邮件元数据表。**只存邮件头**，正文/附件另存。
    每条记录对应 IMAP 中一封邮件，通过 (folder_id, msg_uid) 唯一标识。
    """

    id = models.BigAutoField(primary_key=True)

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="emails",
        db_index=True,
        verbose_name="所属用户",
    )

    folder = models.ForeignKey(
        MailFolder,
        on_delete=models.CASCADE,
        related_name="emails",
        verbose_name="所属文件夹",
    )

    msg_uid = models.BigIntegerField(
        verbose_name="IMAP UID",
        help_text="该邮件在远端 IMAP 文件夹内的唯一 UID（核心同步标识）",
    )

    message_id = models.CharField(
        max_length=255,
        null=True,
        blank=True,
        db_index=True,
        verbose_name="Message-ID",
    )

    from_address = models.EmailField(
        max_length=255, verbose_name="发件人邮箱"
    )
    from_name = models.CharField(
        max_length=255,
        blank=True,
        default="",
        verbose_name="发件人显示名",
    )

    # 多收件人用 JSON 字符串（list[str]）或逗号分隔的文本
    to_addresses = models.TextField(verbose_name="收件人列表")
    cc_addresses = models.TextField(
        null=True, blank=True, verbose_name="抄送人列表"
    )
    bcc_addresses = models.TextField(
        null=True, blank=True, verbose_name="密送人列表"
    )
    reply_to_addresses = models.TextField(blank=True, default="")

    subject = models.TextField(
        blank=True, default="", verbose_name="主题"
    )

    mail_date = models.DateTimeField(
        db_index=True, verbose_name="邮件投递时间",
    )
    synced_at = models.DateTimeField(
        auto_now_add=True, verbose_name="本地同步时间"
    )

    is_read = models.BooleanField(
        default=False, db_index=True, verbose_name="是否已读"
    )
    is_flagged = models.BooleanField(
        default=False, db_index=True, verbose_name="是否标记（红旗/星标）"
    )
    has_attachments = models.BooleanField(
        default=False, verbose_name="是否含附件"
    )
    size = models.IntegerField(
        default=0, verbose_name="邮件总大小（字节）"
    )

    class Meta:
        db_table = "emails"
        verbose_name = "邮件"
        verbose_name_plural = "邮件"
        constraints = [
            # 唯一索引：同一文件夹下同一 UID 不重复
            models.UniqueConstraint(
                fields=["folder", "msg_uid"],
                name="uniq_email_folder_msg_uid",
            ),
        ]
        indexes = [
            # 加速邮件列表分页：ORDER BY mail_date DESC
            models.Index(
                fields=["folder", "-mail_date"],
                name="idx_email_folder_date",
            ),
            # 加速未读筛选
            models.Index(
                fields=["folder", "is_read"],
                name="idx_email_folder_read",
            ),
        ]

    def __str__(self) -> str:
        return f"Email<{self.id} {self.subject[:30]}>"

    @property
    def folder_path(self) -> str:
        return self.folder.path


# ---------------------------------------------------------------------------
# EmailContent
# ---------------------------------------------------------------------------

class EmailContent(models.Model):
    """
    邮件正文（垂直分表）。一对一关联 Email。
    拆表的目的：避免大字段污染邮件列表的日常查询。
    大规模场景可演进为对象存储（MinIO/S3），仅保留 url/key 字段。
    """

    email = models.OneToOneField(
        Email,
        on_delete=models.CASCADE,
        primary_key=True,
        related_name="content",
        verbose_name="所属邮件",
    )

    body_text = models.TextField(
        null=True, blank=True, verbose_name="纯文本正文"
    )
    body_html = models.TextField(
        null=True, blank=True, verbose_name="HTML 正文"
    )

    updated_at = models.DateTimeField(auto_now=True, verbose_name="更新时间")

    class Meta:
        db_table = "email_contents"
        verbose_name = "邮件正文"
        verbose_name_plural = "邮件正文"

    def __str__(self) -> str:
        return f"EmailContent<{self.email_id}>"


# ---------------------------------------------------------------------------
# Attachment
# ---------------------------------------------------------------------------

class Attachment(models.Model):
    """
    邮件附件。

    - storage_path 始终有值（即使是内嵌图片也存为单独文件）。
    - content_id 仅在「内嵌图片 / 嵌入资源」场景下有值（对应邮件正文中的 cid:xxx）。
    """

    id = models.BigAutoField(primary_key=True)

    email = models.ForeignKey(
        Email,
        on_delete=models.CASCADE,
        related_name="attachments",
        verbose_name="所属邮件",
    )

    filename = models.CharField(
        max_length=255, verbose_name="原始文件名"
    )
    content_type = models.CharField(
        max_length=100, verbose_name="MIME 类型"
    )
    file_size = models.IntegerField(
        verbose_name="文件大小（字节）"
    )
    storage_path = models.CharField(
        max_length=500, verbose_name="存储路径/对象 key"
    )
    content_id = models.CharField(
        max_length=255,
        null=True,
        blank=True,
        db_index=True,
        verbose_name="Content-ID",
        help_text="内嵌图片专用；普通附件为 NULL",
    )

    created_at = models.DateTimeField(auto_now_add=True, verbose_name="创建时间")

    class Meta:
        db_table = "attachments"
        verbose_name = "附件"
        verbose_name_plural = "附件"
        indexes = [
            models.Index(fields=["email", "filename"], name="idx_attach_mail_name"),
        ]

    def __str__(self) -> str:
        return f"{self.filename} ({self.file_size} B)"
