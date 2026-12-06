"""
邮件模块路由注册
"""

from django.urls import path

from .views import (
    AttachmentDownloadView,
    EmailContentView,
    EmailDetailView,
    EmailFlagView,
    EmailMoveView,
    EmailReadView,
    FolderEmailListView,
    FolderListView,
    SaveDraftView,
    SendMailView,
    StarredEmailListView,
    SyncMailView,
)

urlpatterns = [
    # 文件夹
    path("folders", FolderListView.as_view(), name="mail_folders"),
    path("folders/<int:folder_id>/emails", FolderEmailListView.as_view(), name="mail_folder_emails"),

    # 邮件
    path("emails/starred", StarredEmailListView.as_view(), name="mail_starred_emails"),
    path("emails/<int:email_id>", EmailDetailView.as_view(), name="mail_email_detail"),
    path("emails/<int:email_id>/content", EmailContentView.as_view(), name="mail_email_content"),
    path("emails/<int:email_id>/attachments/<int:attachment_id>", AttachmentDownloadView.as_view(), name="mail_attachment_download"),
    path("emails/<int:email_id>/read", EmailReadView.as_view(), name="mail_email_read"),
    path("emails/<int:email_id>/flag", EmailFlagView.as_view(), name="mail_email_flag"),
    path("emails/<int:email_id>/move", EmailMoveView.as_view(), name="mail_email_move"),

    # 发送 / 草稿 / 同步
    path("send", SendMailView.as_view(), name="mail_send"),
    path("drafts", SaveDraftView.as_view(), name="mail_save_draft"),
    path("sync", SyncMailView.as_view(), name="mail_sync"),
]
