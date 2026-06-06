"""
多域名邮件服务核心逻辑

支持根据域名动态配置 SMTP / IMAP 服务器，
提供邮件收发、列表查询、详情读取等能力。

配置来源：数据库 mail_domains 表（优先）或 /data/config.yaml（兼容）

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
from email.utils import parsedate_to_datetime
from typing import List, Dict, Optional
from dataclasses import dataclass

from core.config_loader import config
from apps.mail.models import UserMailAccount, SyncedMail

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
    发送后自动通过 IMAP APPEND 将邮件存入服务器端 Sent 文件夹。
    """

    @staticmethod
    def send_email(
        from_email: str,
        password: str,
        to_emails: List[str],
        subject: str,
        body: str,
    ) -> str:
        """发送邮件，同时存入 IMAP Sent 文件夹，返回 message-id。"""
        cfg = get_mail_config(from_email)

        try:
            # === 1. 构建 MIME 消息 ===
            from email.mime.text import MIMEText
            from email.mime.multipart import MIMEMultipart

            msg = MIMEMultipart()
            msg["From"] = from_email
            msg["To"] = ", ".join(to_emails)
            msg["Subject"] = subject
            msg["Date"] = datetime.now(timezone.utc).strftime("%a, %d %b %Y %H:%M:%S +0000")
            msg.attach(MIMEText(body, "html", "utf-8"))

            # === 2. SMTP 发送 ===
            if cfg.smtp_use_tls:
                server = smtplib.SMTP(cfg.smtp_host, cfg.smtp_port)
                server.starttls()
            else:
                server = smtplib.SMTP(cfg.smtp_host, cfg.smtp_port)

            server.login(from_email, password)
            server.sendmail(from_email, to_emails, msg.as_string())
            server.quit()

            message_id = msg["Message-ID"] or str(uuid.uuid4())
            logger.info("Email sent from %s to %s", from_email, to_emails)

            # === 3. IMAP APPEND 到 Sent 文件夹（保存已发送副本） ===
            IMAPMailService._append_to_sent(from_email, password, msg)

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

    # 常见 Sent 文件夹候选名（按优先级排列）
    SENT_FOLDER_CANDIDATES = [
        "Sent",
        "Sent Messages",
        "Sent Items",
        "[Gmail]/Sent Mail",
        "[Gmail]/Sent",
        "Sent & Drafts",
        "INBOX.Sent",
        "INBOX.Sent Messages",
    ]

    # 常见 Drafts 文件夹候选名（按优先级排列）
    DRAFTS_FOLDER_CANDIDATES = [
        "Drafts",
        "Draft",
        "Draft Messages",
        "[Gmail]/Drafts",
        "INBOX.Drafts",
        "INBOX.Draft",
    ]

    # 常见 Junk/Spam 文件夹候选名（按优先级排列）
    JUNK_FOLDER_CANDIDATES = [
        "Junk",
        "Spam",
        "Junk E-mail",
        "Bulk Mail",
        "[Gmail]/Spam",
        "INBOX.Junk",
        "INBOX.Spam",
    ]

    # 需要同步的核心文件夹
    CORE_FOLDERS = ["INBOX"]

    @staticmethod
    def _test_folder(conn: imaplib.IMAP4, folder: str) -> bool:
        """
        用 SELECT 命令试探文件夹是否存在且可访问。
        SELECT 成功后立即 CLOSE，不影响后续操作。
        比 LIST 更可靠，兼容所有 IMAP 服务器。
        """
        try:
            status, _ = conn.select(folder)
            if status == "OK":
                conn.close()
                return True
        except Exception:
            pass
        return False

    @staticmethod
    def _test_folder_safe(conn: imaplib.IMAP4, folder: str) -> bool:
        """
        安全版本：用 NOOP 重置连接状态后再 SELECT，避免状态污染。
        用于 detect_sent_folder 中逐个探测候选文件夹。
        """
        try:
            # 先尝试 NOOP 重置状态
            try:
                conn.noop()
            except Exception:
                pass
            status, _ = conn.select(folder)
            if status == "OK":
                conn.close()
                return True
            else:
                # SELECT 失败也要 close，确保连接回到非选中状态
                try:
                    conn.close()
                except Exception:
                    pass
                return False
        except Exception:
            # 异常时也尝试 close 以重置状态
            try:
                conn.close()
            except Exception:
                pass
            return False

    @staticmethod
    def detect_sent_folder(conn: imaplib.IMAP4) -> str:
        """
        通过 SELECT 试探检测 Sent 文件夹的真实名称。
        逐个尝试候选名称，第一个 SELECT 成功的即为真实文件夹名。
        比 LIST 更可靠，兼容所有 IMAP 服务器。
        使用 _test_folder_safe 确保每次探测后连接状态被正确重置。
        """
        for candidate in IMAPMailService.SENT_FOLDER_CANDIDATES:
            try:
                if IMAPMailService._test_folder_safe(conn, candidate):
                    logger.info("Detected Sent folder: %s", candidate)
                    return candidate
            except Exception:
                continue

        logger.warning("No Sent folder detected via SELECT probe, falling back to 'Sent'")
        return "Sent"

    @staticmethod
    def detect_drafts_folder(conn: imaplib.IMAP4) -> str:
        """
        通过 SELECT 试探检测 Drafts 文件夹的真实名称。
        逐个尝试候选名称，第一个 SELECT 成功的即为真实文件夹名。
        """
        for candidate in IMAPMailService.DRAFTS_FOLDER_CANDIDATES:
            try:
                if IMAPMailService._test_folder_safe(conn, candidate):
                    logger.info("Detected Drafts folder: %s", candidate)
                    return candidate
            except Exception:
                continue

        logger.warning("No Drafts folder detected via SELECT probe, falling back to 'Drafts'")
        return "Drafts"

    @staticmethod
    def detect_junk_folder(conn: imaplib.IMAP4) -> str:
        """
        通过 SELECT 试探检测 Junk/Spam 文件夹的真实名称。
        逐个尝试候选名称，第一个 SELECT 成功的即为真实文件夹名。
        """
        for candidate in IMAPMailService.JUNK_FOLDER_CANDIDATES:
            try:
                if IMAPMailService._test_folder_safe(conn, candidate):
                    logger.info("Detected Junk folder: %s", candidate)
                    return candidate
            except Exception:
                continue

        logger.warning("No Junk folder detected via SELECT probe, falling back to 'Junk'")
        return "Junk"

    @staticmethod
    def _append_to_sent(email: str, password: str, msg) -> bool:
        """
        通过 IMAP APPEND 将邮件存入服务器端 Sent 文件夹。
        使用独立连接，避免连接池状态污染。
        仅设置 \Seen 标志，兼容所有 IMAP 服务器（部分服务器不支持 \Sent）。
        """
        cfg = get_mail_config(email)
        conn = None
        try:
            # 使用独立连接，而非连接池，确保干净的连接状态
            if cfg.imap_use_ssl:
                conn = imaplib.IMAP4_SSL(cfg.imap_host, cfg.imap_port)
            else:
                conn = imaplib.IMAP4(cfg.imap_host, cfg.imap_port)

            status, _ = conn.login(email, password)
            if status != "OK":
                logger.warning("IMAP login failed for APPEND to Sent: %s", email)
                return False

            sent_folder = IMAPMailService.detect_sent_folder(conn)
            logger.info("APPEND to Sent: folder='%s' for %s", sent_folder, email)

            # IMAP APPEND 命令：APPEND "folder" (FLAGS) {size}\r\n
            # Time2Internaldate 直接接受 datetime 对象（必须带时区）
            now = datetime.now(timezone.utc)

            raw_bytes = msg.as_bytes()
            # 标记为已读 (\Seen)，兼容所有 IMAP 服务器
            status, response = conn.append(
                sent_folder,
                "(\\Seen)",
                now,
                raw_bytes,
            )
            if status == "OK":
                logger.info("IMAP APPEND to '%s' succeeded for %s", sent_folder, email)
                return True
            else:
                logger.warning("IMAP APPEND to '%s' failed for %s: %s", sent_folder, email, response)
                return False
        except Exception as e:
            logger.warning("IMAP APPEND to Sent failed for %s: %s", email, str(e))
            return False
        finally:
            if conn:
                try:
                    conn.logout()
                except Exception:
                    pass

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
    def _sync_mails_to_db(email: str, conn: imaplib.IMAP4, folder: str = "INBOX", since_uid: str = None, user=None) -> int:
        """
        将指定 IMAP 文件夹的邮件同步到本地数据库。
        返回同步的邮件数量。
        """
        status, _ = conn.select(folder)
        if status != "OK":
            logger.warning("Could not select folder %s for %s", folder, email)
            return 0

        # 获取所有 UID
        status, data = conn.uid("SEARCH", None, "ALL")
        if status != "OK":
            logger.warning("SEARCH failed for %s in folder %s: %s", email, folder, data)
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
        account, _ = UserMailAccount.objects.get_or_create(email=email, defaults={"user": user} if user else {})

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

                # 解析 Date 头为 datetime 对象
                parsed_date = None
                if date_str:
                    try:
                        parsed_date = parsedate_to_datetime(date_str)
                    except Exception:
                        pass
                if not parsed_date:
                    parsed_date = datetime.now(timezone.utc)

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
                    date=parsed_date,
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

    # -------------------------------------------------------------------
    # 通用同步接口
    # -------------------------------------------------------------------

    @staticmethod
    def _get_sync_folders(email: str, password: str) -> List[str]:
        """
        获取需要同步的文件夹列表：INBOX + 检测到的 Sent / Drafts / Junk 文件夹。
        使用独立连接做 SELECT 探测，避免污染连接池状态。
        """
        folders = list(IMAPMailService.CORE_FOLDERS)

        # 用独立连接探测各种文件夹
        cfg = get_mail_config(email)
        probe_conn = None
        try:
            if cfg.imap_use_ssl:
                probe_conn = imaplib.IMAP4_SSL(cfg.imap_host, cfg.imap_port)
            else:
                probe_conn = imaplib.IMAP4(cfg.imap_host, cfg.imap_port)

            status, _ = probe_conn.login(email, password)
            if status == "OK":
                sent_folder = IMAPMailService.detect_sent_folder(probe_conn)
                if sent_folder not in folders:
                    folders.append(sent_folder)

                drafts_folder = IMAPMailService.detect_drafts_folder(probe_conn)
                if drafts_folder not in folders:
                    folders.append(drafts_folder)

                junk_folder = IMAPMailService.detect_junk_folder(probe_conn)
                if junk_folder not in folders:
                    folders.append(junk_folder)
            else:
                logger.warning("IMAP login failed during folder detection for %s", email)
                folders.extend(["Sent", "Drafts", "Junk"])
        except Exception as e:
            logger.warning("Failed to detect folders for %s: %s", email, str(e))
            folders.extend(["Sent", "Drafts", "Junk"])
        finally:
            if probe_conn:
                try:
                    probe_conn.logout()
                except Exception:
                    pass

        return folders

    @staticmethod
    def _sync_single_folder(email: str, password: str, folder: str, since_uid: str = None, user=None) -> int:
        """
        安全地同步单个文件夹：独立连接 → 同步 → 关闭。
        """
        conn = IMAPConnectionPool.get_connection(email, password)
        try:
            return IMAPMailService._sync_mails_to_db(email, conn, folder=folder, since_uid=since_uid, user=user)
        finally:
            try:
                conn.close()
            except Exception:
                pass

    @staticmethod
    def sync_all(email: str, password: str, full: bool = False, user=None) -> int:
        """
        统一同步入口：自动检测所有文件夹并同步。
        full=True  全量同步（首次登录 / 手动全量刷新）
        full=False 增量同步（每次访问邮件列表时自动触发）
        """
        account = UserMailAccount.objects.filter(email=email).first()
        if not full and not account:
            full = True

        folders = IMAPMailService._get_sync_folders(email, password)
        total_synced = 0

        for folder in folders:
            try:
                if full:
                    count = IMAPMailService._sync_single_folder(email, password, folder, user=user)
                else:
                    last_mail = (
                        SyncedMail.objects.filter(user_account=account, folder=folder)
                        .order_by("-imap_uid")
                        .first()
                    )
                    since_uid = last_mail.imap_uid if last_mail else None
                    count = IMAPMailService._sync_single_folder(email, password, folder, since_uid=since_uid, user=user)
                total_synced += count
                logger.info("Sync folder '%s' for %s: %d new mails (full=%s)", folder, email, count, full)
            except Exception as e:
                logger.warning("Failed to sync folder '%s' for %s: %s", folder, email, str(e))
                continue

        # 更新账号状态
        account, _ = UserMailAccount.objects.get_or_create(email=email, defaults={"user": user} if user else {})
        account.is_first_synced = True
        account.last_synced_at = datetime.now(timezone.utc)
        account.save()

        logger.info("Sync completed for %s: %d total new mails (full=%s)", email, total_synced, full)
        return total_synced

    # -------------------------------------------------------------------
    # 通用邮件列表接口
    # -------------------------------------------------------------------

    @staticmethod
    def list_mails(email: str, password: str, folder: str, page: int = 1, page_size: int = 20, user=None) -> List[MailMessage]:
        """
        获取指定文件夹的邮件列表（通用接口，替代 list_inbox）。
        优先从数据库读取；如果数据库为空且是 INBOX，则回退到直接 IMAP 读取。
        每次访问自动触发增量同步。
        """
        account = UserMailAccount.objects.filter(email=email).first()

        # 自动触发同步
        if not account or not account.is_first_synced:
            IMAPMailService.sync_all(email, password, full=True, user=user)
            account = UserMailAccount.objects.filter(email=email).first()
        else:
            # 增量同步（静默执行，失败不影响列表读取）
            try:
                IMAPMailService.sync_all(email, password, full=False, user=user)
            except Exception as e:
                logger.warning("Incremental sync failed for %s: %s", email, str(e))

        if account:
            synced_mails = (
                SyncedMail.objects.filter(user_account=account, folder=folder, is_deleted=False)
                .order_by("-date")
            )

            start = (page - 1) * page_size
            end = start + page_size
            paginated = synced_mails[start:end]

            from django.utils import timezone as dj_tz
            return [
                MailMessage(
                    id=str(mail.id),
                    subject=mail.subject,
                    sender=mail.sender,
                    date=mail.date.isoformat() if mail.date else dj_tz.now().isoformat(),
                    preview=mail.body_preview,
                    is_read=mail.is_read,
                )
                for mail in paginated
            ]

        # fallback：直接从 IMAP 读取（仅 INBOX）
        if folder == "INBOX":
            logger.warning("No local cache for %s, falling back to direct IMAP read.", email)
            return IMAPMailService._list_from_imap(email, password, folder, page, page_size)

        return []

    @staticmethod
    def _list_from_imap(email: str, password: str, folder: str, page: int = 1, page_size: int = 20) -> List[MailMessage]:
        """直接从 IMAP 读取邮件（fallback，仅用于 INBOX）"""
        conn = IMAPConnectionPool.get_connection(email, password)
        try:
            conn.select(folder)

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

                    _, flag_data = conn.fetch(msg_id, "(FLAGS)")
                    is_read = b"\\Seen" in flag_data[0]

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
