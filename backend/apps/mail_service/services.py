"""
多域名邮件服务核心逻辑

支持根据域名动态配置 SMTP / IMAP 服务器，
提供邮件收发、列表查询、详情读取等能力。

配置来源：/data/config.yaml 中的 mail_domains 节点

同步策略：
  1. 首次登录：全量拉取 IMAP → 存入数据库 (SyncedMail)
  2. 后续访问：优先从数据库读取，增量同步新邮件
  3. 手动/定时刷新：执行增量同步
"""

import uuid
import time
import imaplib
import smtplib
import logging
import threading
from datetime import datetime, timezone
from email.header import decode_header
from email.parser import BytesParser
from typing import List, Dict, Optional
from dataclasses import dataclass

from core.config_loader import config
from apps.mail_service.models import UserMailAccount, SyncedMail

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# 数据模型
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class MailServerConfig:
    """单个域名的邮件服务器配置"""
    domain: str
    smtp_host: str
    smtp_port: int
    smtp_use_tls: bool
    imap_host: str
    imap_port: int
    imap_use_ssl: bool


@dataclass(frozen=True)
class MailMessage:
    """邮件数据对象"""
    id: str
    subject: str
    sender: str
    date: str
    preview: str
    is_read: bool


# ---------------------------------------------------------------------------
# 配置加载：从 YAML 构建 Domain -> MailServerConfig 映射
# ---------------------------------------------------------------------------

def _load_mail_configs() -> Dict[str, MailServerConfig]:
    """读取 YAML 配置，返回邮件服务器配置字典。"""
    raw = config.mail_domains
    if not raw:
        logger.warning("No mail_domains configuration found in YAML.")
        return {}

    configs: Dict[str, MailServerConfig] = {}
    for domain, cfg in raw.to_dict().items():
        configs[domain] = MailServerConfig(
            domain=domain,
            smtp_host=cfg.get("smtp_host", ""),
            smtp_port=cfg.get("smtp_port", 587),
            smtp_use_tls=cfg.get("smtp_use_tls", True),
            imap_host=cfg.get("imap_host", ""),
            imap_port=cfg.get("imap_port", 993),
            imap_use_ssl=cfg.get("imap_use_ssl", True),
        )
    return configs


_MAIL_SERVER_CONFIGS: Dict[str, MailServerConfig] = _load_mail_configs()


# ---------------------------------------------------------------------------
# 配置查询
# ---------------------------------------------------------------------------

def get_mail_config(email: str) -> MailServerConfig:
    """
    根据邮箱地址解析所属域名，返回对应的邮件服务器配置。

    Args:
        email: 完整的邮箱地址，例如 user@example.com

    Raises:
        ValueError: 邮箱格式不合法或域名未配置
    """
    if "@" not in email:
        raise ValueError(f"Invalid email address: {email}")

    domain = email.split("@")[1].lower()
    cfg = _MAIL_SERVER_CONFIGS.get(domain)

    if not cfg:
        raise ValueError(f"Domain '{domain}' is not supported.")

    return cfg


# ---------------------------------------------------------------------------
# IMAP 客户端连接池 (线程安全，带连接健康检查和自动重连)
# ---------------------------------------------------------------------------


class IMAPConnectionPool:
    """
    线程安全的 IMAP 连接池，带连接健康检查和自动重连。
    生产环境建议结合 django-cache / redis 做更复杂的连接池复用。
    """

    _pool: Dict[str, imaplib.IMAP4] = {}
    _lock = threading.Lock()
    _timestamps: Dict[str, float] = {}  # 记录连接最后使用时间
    MAX_IDLE_SECONDS = 300  # 5 分钟无操作则强制重建连接

    @classmethod
    def get_connection(cls, email: str, password: str) -> imaplib.IMAP4:
        cfg = get_mail_config(email)
        key = f"{email}:{cfg.imap_host}:{cfg.imap_port}"

        with cls._lock:
            conn = cls._pool.get(key)
            last_used = cls._timestamps.get(key, 0)

            if conn is not None:
                try:
                    # 健康检查：noop + 超时检测
                    conn.noop()
                    # 检查是否 idle 太久
                    if time.time() - last_used > cls.MAX_IDLE_SECONDS:
                        raise Exception("Connection idle too long")
                    cls._timestamps[key] = time.time()
                    return conn
                except Exception:
                    # 连接不可用，移除
                    try:
                        conn.logout()
                    except Exception:
                        pass
                    cls._pool.pop(key, None)
                    cls._timestamps.pop(key, None)

            # 创建新连接
            if cfg.imap_use_ssl:
                new_conn = imaplib.IMAP4_SSL(cfg.imap_host, cfg.imap_port)
            else:
                new_conn = imaplib.IMAP4(cfg.imap_host, cfg.imap_port)

            status, _ = new_conn.login(email, password)
            if status != "OK":
                raise PermissionError("IMAP login failed.")

            cls._pool[key] = new_conn
            cls._timestamps[key] = time.time()
            logger.info("IMAP connection established for %s", email)
            return new_conn

    @classmethod
    def close_all(cls):
        with cls._lock:
            for key, conn in list(cls._pool.items()):
                try:
                    conn.logout()
                except Exception:
                    pass
            cls._pool.clear()
            cls._timestamps.clear()
            logger.info("All IMAP connections closed.")

    @classmethod
    def close_connection(cls, email: str):
        """关闭特定用户的连接"""
        cfg = get_mail_config(email)
        key = f"{email}:{cfg.imap_host}:{cfg.imap_port}"
        with cls._lock:
            conn = cls._pool.pop(key, None)
            if conn:
                try:
                    conn.logout()
                except Exception:
                    pass
                cls._timestamps.pop(key, None)


# ---------------------------------------------------------------------------
# SMTP 发送服务
# ---------------------------------------------------------------------------

class SMTPMailService:
    """
    SMTP 邮件发送服务，根据发件人域名动态路由到对应的 SMTP 服务器。
    """

    @staticmethod
    def send_email(
        from_email: str,
        password: str,
        to_emails: List[str],
        subject: str,
        body: str,
    ) -> str:
        """发送邮件并返回 message-id。"""
        cfg = get_mail_config(from_email)

        try:
            if cfg.smtp_use_tls:
                server = smtplib.SMTP(cfg.smtp_host, cfg.smtp_port)
                server.starttls()
            else:
                server = smtplib.SMTP(cfg.smtp_host, cfg.smtp_port)

            server.login(from_email, password)

            from email.mime.text import MIMEText
            from email.mime.multipart import MIMEMultipart

            msg = MIMEMultipart()
            msg["From"] = from_email
            msg["To"] = ", ".join(to_emails)
            msg["Subject"] = subject
            msg.attach(MIMEText(body, "html", "utf-8"))

            server.sendmail(from_email, to_emails, msg.as_string())
            server.quit()

            message_id = str(uuid.uuid4())
            logger.info("Email sent from %s to %s", from_email, to_emails)
            return message_id

        except Exception as e:
            logger.error("SMTP send failed for %s: %s", from_email, str(e))
            raise


# ---------------------------------------------------------------------------
# IMAP 邮件读取服务
# ---------------------------------------------------------------------------

class IMAPMailService:
    """
    IMAP 邮件读取服务。
    支持首次全量同步和后续增量同步到本地数据库。
    """

    @staticmethod
    def _parse_email_body(msg) -> tuple:
        """解析邮件正文，返回 (text_preview, html_body, text_body)"""
        preview = ""
        html_body = ""
        text_body = ""

        if msg.is_multipart():
            for part in msg.walk():
                content_type = part.get_content_type()
                charset = part.get_content_charset() or "utf-8"
                payload = part.get_payload(decode=True)
                if payload is None:
                    continue
                try:
                    decoded = payload.decode(charset, errors="replace")
                except (LookupError, UnicodeDecodeError):
                    decoded = payload.decode("utf-8", errors="replace")

                if content_type == "text/html":
                    html_body = decoded
                elif content_type == "text/plain":
                    text_body = decoded
                    if not preview:
                        preview = decoded.replace("\n", " ").replace("\r", " ")[:200]
        else:
            payload = msg.get_payload(decode=True)
            charset = msg.get_content_charset() or "utf-8"
            try:
                decoded = payload.decode(charset, errors="replace") if payload else ""
            except (LookupError, UnicodeDecodeError):
                decoded = payload.decode("utf-8", errors="replace") if payload else ""
            text_body = decoded
            preview = decoded.replace("\n", " ").replace("\r", " ")[:200]
            html_body = decoded

        return preview, html_body, text_body

    @staticmethod
    def _sync_mails_to_db(email: str, conn: imaplib.IMAP4, folder: str = "INBOX", since_uid: str = None) -> int:
        """
        将 IMAP 邮件同步到本地数据库。
        返回同步的邮件数量。
        """
        status, _ = conn.select(folder)
        if status != "OK":
            logger.warning("Could not select folder %s for %s", folder, email)
            return 0

        # 获取所有 UID
        status, data = conn.uid("SEARCH", None, "ALL")
        if status != "OK":
            logger.warning("SEARCH failed for %s: %s", email, data)
            return 0

        uid_list = data[0].split()
        if not uid_list:
            return 0

        # 如果 since_uid 存在，只同步比它更新的 UID
        if since_uid:
            uid_list = [uid for uid in uid_list if uid.decode() > since_uid]

        if not uid_list:
            return 0

        # 获取或创建 UserMailAccount
        account, _ = UserMailAccount.objects.get_or_create(email=email)

        synced_count = 0
        for uid in uid_list:
            uid_str = uid.decode() if isinstance(uid, bytes) else str(uid)
            try:
                # 检查是否已存在
                if SyncedMail.objects.filter(user_account=account, folder=folder, imap_uid=uid_str).exists():
                    continue

                status, msg_data = conn.uid("FETCH", uid, "(RFC822 FLAGS)")
                if status != "OK" or not msg_data or not msg_data[0]:
                    continue

                # 解析邮件
                raw_email = msg_data[0][1]
                msg = BytesParser().parsebytes(raw_email)

                subject, encoding = decode_header(msg["Subject"] or "")[0]
                if isinstance(subject, bytes):
                    subject = subject.decode(encoding or "utf-8", errors="replace")

                sender = msg.get("From", "Unknown")
                recipients = msg.get("To", "")
                date_str = msg.get("Date", "")
                message_id = msg.get("Message-ID", "")

                # 解析正文
                preview, html_body, text_body = IMAPMailService._parse_email_body(msg)

                # 解析 FLAGS
                is_read = False
                if len(msg_data) > 1 and isinstance(msg_data[1], bytes):
                    is_read = b"\\Seen" in msg_data[1]

                # 写入数据库
                SyncedMail.objects.create(
                    user_account=account,
                    imap_uid=uid_str,
                    folder=folder,
                    subject=subject or "(无主题)",
                    sender=sender,
                    recipients=recipients,
                    # date 转换略，实际中需要 email.utils parsedate 转换
                    message_id=message_id,
                    body_preview=preview,
                    body_html=html_body,
                    body_text=text_body,
                    is_read=is_read,
                )
                synced_count += 1
            except Exception as e:
                logger.warning("Failed to sync mail uid=%s for %s: %s", uid_str, email, str(e))
                continue

        return synced_count

    @staticmethod
    def full_sync(email: str, password: str, folder: str = "INBOX") -> int:
        """
        首次全量同步：从 IMAP 拉取所有邮件并存入数据库。
        """
        conn = IMAPConnectionPool.get_connection(email, password)
        try:
            synced_count = IMAPMailService._sync_mails_to_db(email, conn, folder=folder)
            account, _ = UserMailAccount.objects.get_or_create(email=email)
            account.is_first_synced = True
            account.last_synced_at = datetime.now(timezone.utc)
            account.save()
            logger.info("Full sync completed for %s: %d new mails", email, synced_count)
            return synced_count
        finally:
            try:
                conn.close()
            except Exception:
                pass

    @staticmethod
    def incremental_sync(email: str, password: str, folder: str = "INBOX") -> int:
        """
        增量同步：只同步本地最新 UID 之后的邮件。
        """
        account = UserMailAccount.objects.filter(email=email).first()
        if not account:
            # 从来没有同步过，执行全量同步
            return IMAPMailService.full_sync(email, password, folder=folder)

        # 获取本地该文件夹最大的 UID
        last_mail = (
            SyncedMail.objects.filter(user_account=account, folder=folder)
            .order_by("-imap_uid")
            .first()
        )
        since_uid = last_mail.imap_uid if last_mail else None

        conn = IMAPConnectionPool.get_connection(email, password)
        try:
            synced_count = IMAPMailService._sync_mails_to_db(email, conn, folder=folder, since_uid=since_uid)
            account.last_synced_at = datetime.now(timezone.utc)
            account.save()
            logger.info("Incremental sync completed for %s: %d new mails", email, synced_count)
            return synced_count
        finally:
            try:
                conn.close()
            except Exception:
                pass

    @staticmethod
    def list_inbox(email: str, password: str, page: int = 1, page_size: int = 20) -> List[MailMessage]:
        """
        获取收件箱邮件列表。
        优先从数据库读取；如果数据库为空，则回退到直接 IMAP 读取。
        """
        # 优先从本地数据库读取
        account = UserMailAccount.objects.filter(email=email).first()
        if account:
            # 如果还没有完成首次同步，执行全量同步
            if not account.is_first_synced:
                IMAPMailService.full_sync(email, password)

            synced_mails = (
                SyncedMail.objects.filter(user_account=account, folder="INBOX", is_deleted=False)
                .order_by("-date")
                .prefetch_related("user_account")
            )
            total = synced_mails.count()

            start = (page - 1) * page_size
            end = start + page_size
            paginated = synced_mails[start:end]

            return [
                MailMessage(
                    id=str(mail.id),
                    subject=mail.subject,
                    sender=mail.sender,
                    date=mail.date.isoformat() if mail.date else "",
                    preview=mail.body_preview,
                    is_read=mail.is_read,
                )
                for mail in paginated
            ]

        # fallback：直接从 IMAP 读取（兼容旧逻辑或首次访问）
        logger.warning("No local cache for %s, falling back to direct IMAP read.", email)
        return IMAPMailService._list_inbox_from_imap(email, password, page, page_size)

    @staticmethod
    def _list_inbox_from_imap(email: str, password: str, page: int = 1, page_size: int = 20) -> List[MailMessage]:
        """直接从 IMAP 读取收件箱（fallback）"""
        conn = IMAPConnectionPool.get_connection(email, password)
        try:
            conn.select("INBOX")

            _, data = conn.search(None, "ALL")
            message_ids = data[0].split()
            message_ids.reverse()  # 最新的在前

            start = (page - 1) * page_size
            end = start + page_size
            target_ids = message_ids[start:end]

            messages: List[MailMessage] = []

            for msg_id in target_ids:
                try:
                    _, msg_data = conn.fetch(msg_id, "(RFC822)")
                    raw_email = msg_data[0][1]
                    msg = BytesParser().parsebytes(raw_email)

                    subject, encoding = decode_header(msg["Subject"] or "")[0]
                    if isinstance(subject, bytes):
                        subject = subject.decode(encoding or "utf-8", errors="replace")

                    sender = msg.get("From", "Unknown")
                    date = msg.get("Date", "")

                    # 取正文前 100 字作为 preview
                    body = ""
                    if msg.is_multipart():
                        for part in msg.walk():
                            content_type = part.get_content_type()
                            if content_type == "text/plain":
                                body = part.get_payload(decode=True).decode("utf-8", errors="replace")
                                break
                    else:
                        body = msg.get_payload(decode=True).decode("utf-8", errors="replace")

                    preview = body.replace("\n", " ").replace("\r", " ")[:100]

                    # 此处 is_read 使用 IMAP 的 `Seen` flag 判定
                    _, flag_data = conn.fetch(msg_id, "(FLAGS)")
                    is_read = b"\\Seen" in flag_data[0]

                    # msg_id 可能是 bytes 或 str
                    msg_id_str = msg_id.decode("utf-8") if isinstance(msg_id, bytes) else str(msg_id)

                    messages.append(
                        MailMessage(
                            id=msg_id_str,
                            subject=subject or "(无主题)",
                            sender=sender,
                            date=date,
                            preview=preview,
                            is_read=is_read,
                        )
                    )
                except Exception as e:
                    logger.warning("Failed to parse message %s: %s", msg_id, str(e))
                    continue

            return messages
        finally:
            try:
                conn.close()
            except Exception:
                pass
