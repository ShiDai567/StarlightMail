"""
邮件服务路由注册
"""

from django.urls import path
from .views import DomainListView, InboxView, MailDetailView, SendMailView, SentMailView, SyncMailView, DraftsView, JunkMailView

urlpatterns = [
    path("domains", DomainListView.as_view(), name="mail_domains"),
    path("inbox", InboxView.as_view(), name="mail_inbox"),
    path("sent", SentMailView.as_view(), name="mail_sent"),
    path("drafts", DraftsView.as_view(), name="mail_drafts"),
    path("junk", JunkMailView.as_view(), name="mail_junk"),
    path("send", SendMailView.as_view(), name="mail_send"),
    path("sync", SyncMailView.as_view(), name="mail_sync"),
    path("<str:msg_id>", MailDetailView.as_view(), name="mail_detail"),
]
