"""
邮件服务核心

按 doc/pro.md §6 的设计重写：
- 配置来源：YAML（与之前一致；不再依赖 mail_domains 表）
- IMAP 文件夹 → mail_folders 表，每用户每文件夹维护 (uid_validity, uid_next)
- 增量同步：FETCH uid_next:* 范围 → 写 emails + email_contents
- 全量同步：uid_validity 变化时清空后重拉
- 邮件正文独立存 email_contents 表（按需懒加载）

公共入口：
- IMAPConnectionPool   连接池
- SMTPMailService      发送
- IMAPMailService      读取 / 同步 / 探测
"""

from __future__ import annotations

import email as emaillib
import imaplib
import logging
import re
import smtplib
import threading
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from email.header import decode_header
from email.message import Message
from email.parser import BytesParser
from email.utils import parsedate_to_datetime, parseaddr
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Tuple

from django.conf import settings
from django.db import transaction
from django.utils import timezone as dj_tz

from apps.accounts.models import User
from apps.mail.models import (
    Attachment,
    Email,
    EmailContent,
    MailFolder,
    RetiredDraftRevision,
)
from core.config_loader import config

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# 配置：Domain → MailServerConfig
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class MailServerConfig:
    domain: str
    smtp_host: str
    smtp_port: int
    smtp_use_tls: bool
    imap_host: str
    imap_port: int
    imap_use_ssl: bool


def _load_mail_configs() -> Dict[str, MailServerConfig]:
    raw = config.mail_domains
    if not raw:
        return {}
    out: Dict[str, MailServerConfig] = {}
    for domain, cfg in raw.to_dict().items():
        out[domain] = MailServerConfig(
            domain=domain,
            smtp_host=cfg.get("smtp_host", ""),
            smtp_port=int(cfg.get("smtp_port", 587)),
            smtp_use_tls=bool(cfg.get("smtp_use_tls", True)),
            imap_host=cfg.get("imap_host", ""),
            imap_port=int(cfg.get("imap_port", 993)),
            imap_use_ssl=bool(cfg.get("imap_use_ssl", True)),
        )
    return out


_MAIL_SERVER_CONFIGS: Dict[str, MailServerConfig] = _load_mail_configs()


def get_mail_config(email: str) -> MailServerConfig:
    if "@" not in email:
        raise ValueError(f"Invalid email: {email}")
    domain = email.split("@", 1)[1].lower()
    cfg = _MAIL_SERVER_CONFIGS.get(domain)
    if cfg is None:
        raise ValueError(f"Domain '{domain}' is not configured.")
    return cfg


# ---------------------------------------------------------------------------
# IMAP 连接池
# ---------------------------------------------------------------------------

class IMAPConnectionPool:
    """线程安全的 IMAP 连接池，带健康检查 + 滑动过期。"""

    _pool: Dict[str, imaplib.IMAP4] = {}
    _timestamps: Dict[str, float] = {}
    _lock = threading.Lock()
    MAX_IDLE_SECONDS = 300

    @classmethod
    def get_connection(cls, email: str, password: str, *, fresh: bool = False) -> imaplib.IMAP4:
        cfg = get_mail_config(email)
        if fresh:
            return cls._connect(cfg, email, password)
        key = f"{email}|{cfg.imap_host}|{cfg.imap_port}"
        with cls._lock:
            conn = cls._pool.get(key)
            last_used = cls._timestamps.get(key, 0)
            if conn is not None:
                try:
                    conn.noop()
                    if time.time() - last_used > cls.MAX_IDLE_SECONDS:
                        raise RuntimeError("idle too long")
                    cls._timestamps[key] = time.time()
                    return conn
                except Exception:
                    try:
                        conn.logout()
                    except Exception:
                        pass
                    cls._pool.pop(key, None)
                    cls._timestamps.pop(key, None)

            new_conn = cls._connect(cfg, email, password)
            cls._pool[key] = new_conn
            cls._timestamps[key] = time.time()
            logger.info("IMAP connection established for %s", email)
            return new_conn

    @staticmethod
    def _connect(cfg, email: str, password: str) -> imaplib.IMAP4:
        factory = imaplib.IMAP4_SSL if cfg.imap_use_ssl else imaplib.IMAP4
        conn = factory(cfg.imap_host, cfg.imap_port, timeout=15)
        try:
            status, _ = conn.login(email, password)
            if status != "OK":
                raise PermissionError("IMAP login failed")
        except Exception:
            conn.shutdown()
            raise
        return conn

    @classmethod
    def close_all(cls) -> None:
        with cls._lock:
            for conn in list(cls._pool.values()):
                try:
                    conn.logout()
                except Exception:
                    pass
            cls._pool.clear()
            cls._timestamps.clear()

    @classmethod
    def close_connection(cls, email: str) -> None:
        cfg = get_mail_config(email)
        key = f"{email}|{cfg.imap_host}|{cfg.imap_port}"
        with cls._lock:
            conn = cls._pool.pop(key, None)
            if conn:
                try:
                    conn.logout()
                except Exception:
                    pass
                cls._timestamps.pop(key, None)


# ---------------------------------------------------------------------------
# SMTP 发送
# ---------------------------------------------------------------------------

class SMTPMailService:
    """通过 SMTP 发送邮件，发送后 IMAP APPEND 到 Sent 文件夹。"""

    @staticmethod
    def send_email(
        from_email: str,
        password: str,
        to_emails: List[str],
        subject: str,
        body: str,
        cc_emails: Optional[List[str]] = None,
        bcc_emails: Optional[List[str]] = None,
        attachments=None,
    ) -> str:
        from email.mime.multipart import MIMEMultipart
        from email.mime.text import MIMEText
        from email.utils import make_msgid

        cfg = get_mail_config(from_email)

        msg = MIMEMultipart()
        msg["From"] = from_email
        msg["To"] = ", ".join(to_emails)
        if cc_emails:
            msg["Cc"] = ", ".join(cc_emails)
        msg["Subject"] = subject
        msg["Message-ID"] = make_msgid()
        msg["Date"] = datetime.now(timezone.utc).strftime(
            "%a, %d %b %Y %H:%M:%S +0000"
        )
        msg.attach(MIMEText(body, "html", "utf-8"))
        _attach_files(msg, attachments)

        server = None
        try:
            server = smtplib.SMTP(cfg.smtp_host, cfg.smtp_port, timeout=15)
            if cfg.smtp_use_tls:
                server.starttls()
            server.login(from_email, password)
            all_rcpts = list(to_emails)
            if cc_emails:
                all_rcpts.extend(cc_emails)
            if bcc_emails:
                all_rcpts.extend(bcc_emails)
            server.sendmail(from_email, all_rcpts, msg.as_string())
        except Exception as e:
            logger.error("SMTP send failed: %s", e)
            raise
        finally:
            if server is not None:
                try:
                    server.quit()
                except (OSError, smtplib.SMTPException):
                    # A dropped QUIT response does not undo successful delivery to SMTP.
                    try:
                        server.close()
                    except OSError:
                        pass

        # APPEND to Sent
        try:
            IMAPMailService._append_to_sent(from_email, password, msg)
        except Exception as e:
            logger.warning("APPEND to Sent failed (non-fatal): %s", e)

        return msg["Message-ID"]


def _attach_files(message, attachments):
    from email import encoders
    from email.mime.base import MIMEBase
    for filename, content_type, data in attachments or []:
        if not content_type or not re.fullmatch(r"[\w.+-]+/[\w.+-]+", content_type, re.ASCII):
            content_type = "application/octet-stream"
        part = MIMEBase(*content_type.lower().split("/"))
        part.set_payload(data)
        encoders.encode_base64(part)
        part.add_header("Content-Disposition", "attachment", filename=filename)
        part["Content-ID"] = f"<{uuid.uuid4().hex}@attachment>"
        message.attach(part)


# ---------------------------------------------------------------------------
# IMAP 文件夹探测（候选名 → SELECT 测试）
# ---------------------------------------------------------------------------

FOLDER_CANDIDATES: Dict[str, List[str]] = {
    MailFolder.KIND_INBOX: ["INBOX"],
    MailFolder.KIND_SENT: [
        "Sent", "Sent Messages", "Sent Items",
        "[Gmail]/Sent Mail", "[Gmail]/Sent",
        "INBOX.Sent", "INBOX.Sent Messages",
    ],
    MailFolder.KIND_DRAFTS: [
        "Drafts", "Draft", "Draft Messages",
        "[Gmail]/Drafts", "INBOX.Drafts", "INBOX.Draft",
    ],
    MailFolder.KIND_JUNK: [
        "Junk", "Spam", "Junk E-mail", "Bulk Mail",
        "[Gmail]/Spam", "INBOX.Junk", "INBOX.Spam",
    ],
    MailFolder.KIND_TRASH: [
        "Trash", "Deleted", "Deleted Messages",
        "[Gmail]/Trash", "INBOX.Trash",
    ],
}


# ---------------------------------------------------------------------------
# IMAP 同步服务
# ---------------------------------------------------------------------------

class IMAPMailService:
    """
    IMAP 邮件服务。

    主要能力：
      - bootstrap_for_user: 首次登录全量探测 + 拉取
      - sync_user: 增量同步（仅取 uid_next 之后的新邮件）
      - list_mails / get_message: 从本地 DB 读取（带自动同步）
    """

    # ── 入口：首次登录全量初始化 ─────────────────────────────────

    @staticmethod
    def bootstrap_for_user(user: User, password: str) -> int:
        """
        首次登录：
          1. 预创建 5 个标准文件夹占位（侧边栏立即可见）
          2. 探测真实 IMAP 文件夹
          3. 对探测到的文件夹回填 path + uid_validity + uid_next 并拉邮件
        返回新入库邮件数。
        """
        # 1. 预占位
        IMAPMailService._ensure_default_folders(user)

        conn = IMAPConnectionPool.get_connection(user.email_address, password)
        try:
            # 2. 探测
            folder_specs = IMAPMailService._probe_folders(conn)

            # 3. 同步每个找到的文件夹
            total_new = 0
            for kind, path in folder_specs.items():
                # 探测到真实路径：把默认占位记录的 path 改成真实路径
                MailFolder.objects.filter(user=user, kind=kind).update(path=path)
                total_new += IMAPMailService._sync_folder_full(
                    user=user, password=password,
                    kind=kind, path=path,
                )
            return total_new
        finally:
            try:
                conn.close()
            except Exception:
                pass
            IMAPConnectionPool.close_connection(user.email_address)

    # ── 入口：增量同步 ───────────────────────────────────────────

    @staticmethod
    def sync_user(user: User, password: str) -> Dict[str, int]:
        """
        增量同步所有已知文件夹。返回 {folder_path: 新增数, ...}。
        若 uid_validity 变化，触发全量重拉。
        """
        folders = list(
            MailFolder.objects.filter(user=user).order_by("kind", "path")
        )
        result: Dict[str, int] = {}
        for folder in folders:
            try:
                new_count = IMAPMailService._sync_folder_incremental(
                    user=user, password=password, folder=folder,
                )
                result[folder.path] = new_count
            except Exception as e:
                logger.warning("Sync folder %s failed: %s", folder.path, e)
                result[folder.path] = 0
        return result

    # ── 入口：列表（带自动同步） ─────────────────────────────────

    @staticmethod
    def list_mails(
        user: User,
        password: str,
        folder_id: Optional[int],
        page: int = 1,
        page_size: int = 50,
        auto_sync: bool = True,
        query: str = "",
        filter_by: str = "all",
        starred_only: bool = False,
    ) -> Tuple[List[Email], int, bool]:
        """
        读取某文件夹下邮件列表（带分页）。
        返回 (mails, total, has_more)。
        """
        from django.db.models import Q

        qs = Email.objects.filter(user=user)
        if folder_id is not None:
            qs = qs.filter(folder_id=folder_id)
        folders = MailFolder.objects.filter(user=user)
        if folder_id is not None:
            folders = folders.filter(pk=folder_id)
        for folder in folders if auto_sync and page == 1 else []:
            try:
                IMAPMailService._sync_folder_incremental(user, password, folder)
            except Exception as e:
                logger.warning("Auto sync failed for folder %s: %s", folder.path, e)

        if query:
            qs = qs.filter(
                Q(subject__icontains=query) | Q(from_address__icontains=query)
                | Q(from_name__icontains=query) | Q(content__body_text__icontains=query)
                | Q(content__body_html__icontains=query)
            )
        if starred_only or filter_by == "starred":
            qs = qs.filter(is_flagged=True)
        if filter_by == "unread":
            qs = qs.filter(is_read=False)
        qs = qs.select_related("content", "folder").order_by("-mail_date", "-id")
        total = qs.count()
        start = max(0, (page - 1) * page_size)
        end = start + page_size
        mails = list(qs[start:end])
        return mails, total, end < total

    # ── 入口：单封详情 ───────────────────────────────────────────

    @staticmethod
    def get_message_with_attachments(
        user: User, email_id: int,
    ) -> Tuple[Optional[Email], Optional[EmailContent], List[Attachment]]:
        """读取单封邮件 + 正文 + 附件列表。"""
        try:
            email_obj = Email.objects.select_related("folder").get(
                pk=email_id, user=user
            )
        except Email.DoesNotExist:
            return None, None, []
        try:
            content = email_obj.content
        except EmailContent.DoesNotExist:
            content = None
        attachments = list(
            Attachment.objects.filter(email=email_obj).order_by("filename")
        )
        return email_obj, content, attachments

    # ── 入口：附件下载（磁盘未命中时回源 IMAP） ──────────────────

    @staticmethod
    def fetch_attachment(
        user: User,
        password: str,
        email_id: int,
        attachment_id: int,
    ) -> Optional[bytes]:
        """
        获取附件二进制内容，找不到返回 None。

        顺序：
          1. 本地磁盘（MEDIA_ROOT/<storage_path>）
          2. 回源 IMAP：重新拉取整封邮件（BODY.PEEK[]，不改变已读状态），
             按与 _extract_attachments 一致的规则匹配部件
          3. 命中后顺手落盘，后续下载直接走本地
        """
        try:
            email_obj = Email.objects.select_related("folder").get(
                pk=email_id, user=user,
            )
            att = Attachment.objects.get(pk=attachment_id, email=email_obj)
        except (Email.DoesNotExist, Attachment.DoesNotExist):
            return None

        # 1) 本地文件
        local = IMAPMailService._attachment_disk_path(att.storage_path)
        if local is not None:
            try:
                if local.exists():
                    return local.read_bytes()
            except OSError as e:
                logger.warning("Read attachment %s failed: %s", att.id, e)

        # 2) 回源 IMAP
        folder = email_obj.folder
        if not folder or not folder.path:
            return None
        conn = None
        try:
            conn = IMAPConnectionPool.get_connection(user.email_address, password)
            status, _ = conn.select(folder.path)
            if status != "OK":
                return None
            status, data = conn.uid("FETCH", str(email_obj.msg_uid), "(BODY.PEEK[])")
            if status != "OK" or not data or not data[0]:
                return None
            raw_email = data[0][1]
            msg = BytesParser().parsebytes(raw_email)

            payload = IMAPMailService._find_attachment_payload(msg, att)
            if payload is None:
                logger.info(
                    "Attachment %s not found in remote message uid=%s",
                    att.id, email_obj.msg_uid,
                )
                return None

            # 3) 落盘缓存
            IMAPMailService._persist_attachment(att, payload)
            return payload
        except Exception as e:
            logger.warning("Fetch attachment %s from IMAP failed: %s", att.id, e)
            return None
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass
                IMAPConnectionPool.close_connection(user.email_address)

    @staticmethod
    def _attachment_disk_path(storage_path: Optional[str]):
        """
        解析附件的本地绝对路径。
        为空或越出 MEDIA_ROOT（防路径穿越，storage_path 里含用户可控的文件名）
        返回 None。
        """
        if not storage_path:
            return None
        base = Path(settings.MEDIA_ROOT).resolve()
        target = (base / storage_path).resolve()
        try:
            target.relative_to(base)
        except ValueError:
            logger.warning("Attachment path escapes MEDIA_ROOT: %s", storage_path)
            return None
        return target

    @staticmethod
    def _persist_attachment(att: Attachment, payload: bytes) -> None:
        """把回源拿到的附件写入本地磁盘（失败仅告警，不影响本次响应）。"""
        target = IMAPMailService._attachment_disk_path(att.storage_path)
        if target is None:
            return
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(payload)
        except OSError as e:
            logger.warning("Persist attachment %s failed: %s", att.id, e)

    @staticmethod
    def _find_attachment_payload(msg: Message, att: Attachment) -> Optional[bytes]:
        """
        在已解析邮件中定位附件部件。
        匹配规则与 _extract_attachments 的识别逻辑保持一致：
          - 有 Content-ID 时按其精确匹配（内嵌图片场景）
          - 否则按解码后的文件名匹配
        """
        if not msg.is_multipart():
            return None
        for part in msg.walk():
            disp = (part.get("Content-Disposition") or "").lower()
            ctype = part.get_content_type()
            filename = part.get_filename()
            content_id = (part.get("Content-ID") or "").strip("<>") or None

            is_attachment = "attachment" in disp or (
                filename and "inline" not in disp
            )
            is_inline_image = (
                "inline" in disp and filename and ctype.startswith("image/")
            )
            if not (is_attachment or is_inline_image):
                continue
            payload = part.get_payload(decode=True)
            if payload is None:
                continue
            if att.content_id:
                if content_id == att.content_id:
                    return payload
            elif filename and _decode_mime_header(filename) == att.filename:
                return payload
        return None

    # ── 文件夹探测 ───────────────────────────────────────────────

    # 标准文件夹预占位（登录时立即写入 DB，确保侧边栏至少有 5 个固定入口）
    DEFAULT_FOLDERS: List[Tuple[str, str, str]] = [
        (MailFolder.KIND_INBOX, "INBOX", "收件箱"),
        (MailFolder.KIND_SENT, "Sent", "已发送"),
        (MailFolder.KIND_DRAFTS, "Drafts", "草稿箱"),
        (MailFolder.KIND_JUNK, "Junk", "垃圾邮件"),
        (MailFolder.KIND_TRASH, "Trash", "已删除"),
    ]

    @staticmethod
    def _ensure_default_folders(user: User) -> List[MailFolder]:
        """
        预创建 5 个标准文件夹占位记录（idempotent）。
        即使 IMAP 探测没找到，也保证前端侧边栏始终有 5 个固定入口。
        真实 path / uid_validity / uid_next 会在后续 IMAP 探测后回填。
        """
        result: List[MailFolder] = []
        for kind, path, name in IMAPMailService.DEFAULT_FOLDERS:
            folder, _ = MailFolder.objects.get_or_create(
                user=user, kind=kind,
                defaults={
                    "path": path,
                    "name": name,
                    "uid_validity": 0,
                    "uid_next": 1,
                },
            )
            result.append(folder)
        return result

    @staticmethod
    def _probe_folders(conn: imaplib.IMAP4) -> Dict[str, str]:
        """
        用 SELECT 试探候选文件夹，返回 {kind: path}。
        不存在的 kind 不会出现在结果里。
        """
        found: Dict[str, str] = {}
        for kind, candidates in FOLDER_CANDIDATES.items():
            for cand in candidates:
                if IMAPMailService._test_folder(conn, cand):
                    found[kind] = cand
                    break
        return found

    @staticmethod
    def _test_folder(conn: imaplib.IMAP4, folder: str) -> bool:
        """
        用 SELECT 命令试探文件夹是否存在且可访问。
        成功 SELECT 后立刻 CLOSE，不影响后续操作。
        注意：CLOSE 会清掉当前选中状态，因此调用方应在调用之间
        重新 SELECT，或使用 _select_and_get_state 拿到状态。
        """
        try:
            status, _ = conn.select(folder)
            if status == "OK":
                try:
                    conn.close()
                except Exception:
                    pass
                return True
        except Exception:
            pass
        try:
            conn.close()
        except Exception:
            pass
        return False

    # ── 单文件夹全量同步（首次） ─────────────────────────────────

    @staticmethod
    @transaction.atomic
    def _sync_folder_full(
        user: User, password: str, kind: str, path: str,
    ) -> int:
        """拉取整个文件夹的邮件，本地 DB 写入。返回新入库数。"""
        existing_folder = MailFolder.objects.select_for_update().filter(user=user, path=path).first()
        conn = IMAPConnectionPool.get_connection(user.email_address, password)
        try:
            # SELECT 并立即拿到 UIDVALIDITY/UIDNEXT（共用 _select_and_get_state）
            ok, uid_validity, uid_next = IMAPMailService._select_and_get_state(conn, path)
            if not ok:
                return 0
            if uid_validity == 0:
                # 兜底：服务器没返回 UIDVALIDITY 也允许同步，但同步游标会重置
                logger.info(
                    "UIDVALIDITY unavailable for %s; proceeding with uid_validity=0",
                    path,
                )

            if existing_folder and kind == MailFolder.KIND_DRAFTS:
                IMAPMailService._retire_draft_revisions(conn, existing_folder, uid_validity)

            status, data = conn.uid("SEARCH", None, "UNDELETED")
            if status != "OK" or not data or not data[0]:
                # 即使空也要写 folder 记录（保持前端可见）
                MailFolder.objects.update_or_create(
                    user=user, path=path,
                    defaults={
                        "name": IMAPMailService._display_name_for(kind, path),
                        "kind": kind,
                        "uid_validity": uid_validity,
                        "uid_next": uid_next,
                        "last_synced_at": dj_tz.now(),
                    },
                )
                return 0

            uid_list = [u.decode() for u in data[0].split()]

            folder, _ = MailFolder.objects.update_or_create(
                user=user, path=path,
                defaults={
                    "name": IMAPMailService._display_name_for(kind, path),
                    "kind": kind,
                    "uid_validity": uid_validity,
                    "uid_next": uid_next,
                    "last_synced_at": dj_tz.now(),
                },
            )

            if not uid_list:
                return 0

            return IMAPMailService._fetch_and_store(
                user, conn, folder, uid_list, full=True,
            )
        finally:
            try:
                conn.close()
            except Exception:
                pass

    # ── IMAP 移动邮件 ────────────────────────────────────────────

    @staticmethod
    def set_flag_imap(user: User, password: str, msg_uid: int, folder_path: str, flag: str, value: bool):
        conn = IMAPConnectionPool.get_connection(user.email_address, password)
        try:
            status, _ = conn.select(folder_path)
            if status != "OK":
                raise RuntimeError("无法打开邮件文件夹")
            operation = "+FLAGS.SILENT" if value else "-FLAGS.SILENT"
            status, _ = conn.uid("STORE", str(msg_uid), operation, f"({flag})")
            if status != "OK":
                raise RuntimeError("邮件服务器未保存标记")
        finally:
            if conn.state == "SELECTED":
                conn.unselect()

    @staticmethod
    def move_email(
        user: User,
        password: str,
        msg_uid: int,
        source_path: str,
        target_path: str,
    ) -> bool:
        """
        IMAP MOVE: COPY → STORE \\Deleted → EXPUNGE
        将邮件从 source_path 移动到 target_path。
        返回 True 表示 IMAP 操作成功。
        """
        conn = IMAPConnectionPool.get_connection(user.email_address, password)
        try:
            conn.select(source_path)
            status, _ = conn.uid("COPY", str(msg_uid), target_path)
            if status != "OK":
                logger.warning("IMAP COPY failed for uid=%s", msg_uid)
                return False
            conn.uid("STORE", str(msg_uid), "+FLAGS", "(\\Deleted)")
            conn.expunge()
            return True
        except Exception as e:
            logger.warning("IMAP move failed uid=%s: %s", msg_uid, e)
            return False
        finally:
            try:
                conn.close()
            except Exception:
                pass

    # ── 单文件夹增量同步 ─────────────────────────────────────────

    @staticmethod
    def _sync_folder_incremental(
        user: User, password: str, folder: MailFolder,
    ) -> int:
        if folder.kind == MailFolder.KIND_DRAFTS:
            # Do not import an APPEND while a concurrent draft edit is still committing.
            with transaction.atomic():
                folder = MailFolder.objects.select_for_update().get(pk=folder.pk)
                return IMAPMailService._sync_folder_incremental_locked(user, password, folder)
        return IMAPMailService._sync_folder_incremental_locked(user, password, folder)

    @staticmethod
    def _sync_folder_incremental_locked(user: User, password: str, folder: MailFolder) -> int:
        conn = IMAPConnectionPool.get_connection(user.email_address, password)
        try:
            ok, uid_validity, uid_next = IMAPMailService._select_and_get_state(
                conn, folder.path,
            )
            if not ok:
                return 0

            if folder.kind == MailFolder.KIND_DRAFTS:
                IMAPMailService._retire_draft_revisions(conn, folder, uid_validity)

            # UIDVALIDITY 变化 → 本地缓存失效 → 触发全量
            if (
                uid_validity != 0
                and folder.uid_validity != 0
                and uid_validity != folder.uid_validity
            ):
                logger.warning(
                    "UIDVALIDITY changed for %s (%d -> %d); re-syncing",
                    folder.path, folder.uid_validity, uid_validity,
                )
                if folder.kind == MailFolder.KIND_DRAFTS:
                    RetiredDraftRevision.objects.filter(folder=folder).exclude(uid_validity=uid_validity).delete()
                Email.objects.filter(folder=folder).delete()
                folder.uid_validity = uid_validity
                folder.uid_next = 1
                folder.save(update_fields=["uid_validity", "uid_next"])
                return IMAPMailService._sync_folder_full(
                    user, password, folder.kind, folder.path,
                )

            # 取 uid_next 之后的所有 UID
            start_uid = max(1, folder.uid_next)
            try:
                status, data = conn.uid("SEARCH", None, "UNDELETED", "UID", f"{start_uid}:*")
            except Exception:
                status, data = conn.uid("SEARCH", None, "UNDELETED")
            if status != "OK" or not data or not data[0]:
                folder.uid_next = max(folder.uid_next, uid_next)
                folder.last_synced_at = dj_tz.now()
                folder.save(update_fields=["uid_next", "last_synced_at"])
                return 0

            uid_list = [u.decode() for u in data[0].split()]
            new_count = IMAPMailService._fetch_and_store(
                user, conn, folder, uid_list, full=False,
            )

            # 检测服务器端已删除/移动的邮件（孤儿清理）
            try:
                status, all_data = conn.uid("SEARCH", None, "UNDELETED")
                if status == "OK" and all_data:
                    server_uids = set(int(u) for u in (all_data[0] or b"").split())
                    local_uids = set(
                        Email.objects.filter(folder=folder)
                        .values_list("msg_uid", flat=True)
                    )
                    orphan_uids = local_uids - server_uids
                    if orphan_uids:
                        logger.info(
                            "Cleaning %d orphan UIDs from %s: %s",
                            len(orphan_uids), folder.path, orphan_uids,
                        )
                        Email.objects.filter(
                            folder=folder, msg_uid__in=orphan_uids,
                        ).delete()
            except Exception as e:
                logger.warning(
                    "Orphan detection failed for %s: %s", folder.path, e,
                )

            folder.uid_next = max(folder.uid_next, uid_next)
            folder.last_synced_at = dj_tz.now()
            folder.unread_count = Email.objects.filter(
                folder=folder, is_read=False,
            ).count()
            folder.total_count = Email.objects.filter(folder=folder).count()
            folder.save(update_fields=[
                "uid_next", "last_synced_at",
                "unread_count", "total_count",
            ])
            return new_count
        finally:
            try:
                conn.close()
            except Exception:
                pass

    # ── 拉取邮件 + 入库 ──────────────────────────────────────────

    @staticmethod
    def _fetch_and_store(
        user: User,
        conn: imaplib.IMAP4,
        folder: MailFolder,
        uid_list: List[str],
        full: bool,
    ) -> int:
        """
        批量拉取邮件并写入 emails + email_contents。
        返回新写入的邮件数（按 (folder, msg_uid) 去重）。
        """
        if not uid_list:
            return 0

        if folder.kind == MailFolder.KIND_DRAFTS:
            retired_uids = set(RetiredDraftRevision.objects.filter(
                folder=folder, uid_validity=folder.uid_validity,
            ).values_list("uid", flat=True))
            uid_list = [uid for uid in uid_list if int(uid) not in retired_uids]

        # 已存在的 UID 集合
        existing_uids = set(
            Email.objects.filter(folder=folder, msg_uid__in=uid_list)
            .values_list("msg_uid", flat=True)
        )

        new_count = 0
        for uid in uid_list:
            uid_int = int(uid)
            if uid_int in existing_uids:
                try:
                    status, flag_data = conn.uid("FETCH", uid, "(FLAGS)")
                    if status == "OK" and flag_data and flag_data[0]:
                        flags_blob = flag_data[0]
                        is_read = b"\\Seen" in flags_blob if isinstance(flags_blob, bytes) else False
                        is_flagged = b"\\Flagged" in flags_blob if isinstance(flags_blob, bytes) else False
                        Email.objects.filter(folder=folder, msg_uid=uid_int).update(
                            is_read=is_read, is_flagged=is_flagged,
                        )
                except Exception:
                    pass
                continue
            try:
                status, msg_data = conn.uid("FETCH", uid, "(BODY.PEEK[] FLAGS)")
                if status != "OK" or not msg_data or not msg_data[0]:
                    continue
                raw_email = msg_data[0][1]
                msg = BytesParser().parsebytes(raw_email)

                with transaction.atomic():
                    email_obj = IMAPMailService._build_email_from_msg(
                        user=user, folder=folder, msg=msg, msg_uid=uid_int,
                        flags_blob=b" ".join(
                            part[0] if isinstance(part, tuple) else part
                            for part in msg_data if part
                        ),
                    )
                    # 正文
                    html, text = IMAPMailService._extract_body(msg)
                    EmailContent.objects.create(
                        email=email_obj,
                        body_html=html or None,
                        body_text=text or None,
                    )
                    # 附件
                    IMAPMailService._extract_attachments(email_obj, msg)
                new_count += 1
            except Exception as e:
                logger.warning("Fetch uid=%s failed: %s", uid, e)
                continue
        return new_count

    @staticmethod
    def _build_email_from_msg(
        user: User,
        folder: MailFolder,
        msg: Message,
        msg_uid: int,
        flags_blob: Optional[bytes],
    ) -> Email:
        from_addr, from_name = _parseaddr_with_name(msg.get("From", ""))
        to_raw = msg.get("To", "")
        cc_raw = msg.get("Cc", "")
        bcc_raw = msg.get("Bcc", "")

        subject = _decode_mime_header(msg.get("Subject", ""))
        message_id = (msg.get("Message-ID") or "").strip() or None

        # date
        date_str = msg.get("Date", "")
        mail_date = None
        if date_str:
            try:
                mail_date = parsedate_to_datetime(date_str)
                if mail_date and mail_date.tzinfo is None:
                    mail_date = mail_date.replace(tzinfo=timezone.utc)
            except Exception:
                mail_date = None
        if mail_date is None:
            mail_date = dj_tz.now()

        # flags
        is_read = False
        if isinstance(flags_blob, bytes):
            is_read = b"\\Seen" in flags_blob

        # size (rough): sum of payload sizes
        size = 0
        if msg.is_multipart():
            for part in msg.walk():
                payload = part.get_payload(decode=False)
                if isinstance(payload, bytes):
                    size += len(payload)
        else:
            payload = msg.get_payload(decode=False)
            if isinstance(payload, bytes):
                size += len(payload)

        # has_attachments (we'll refine after walking the message; placeholder)
        has_attachments = False

        return Email.objects.create(
            user=user,
            folder=folder,
            msg_uid=msg_uid,
            message_id=message_id,
            from_address=(from_addr or ""),
            from_name=from_name or "",
            to_addresses=to_raw,
            cc_addresses=cc_raw or None,
            bcc_addresses=bcc_raw or None,
            reply_to_addresses=msg.get("Reply-To", ""),
            subject=subject or "",
            mail_date=mail_date,
            is_read=is_read,
            is_flagged=isinstance(flags_blob, bytes) and b"\\Flagged" in flags_blob,
            has_attachments=has_attachments,
            size=size,
        )

    @staticmethod
    def _extract_body(msg: Message) -> Tuple[str, str]:
        """返回 (html, text)。优先 HTML，其次 text。"""
        html = ""
        text = ""
        if msg.is_multipart():
            for part in msg.walk():
                ctype = part.get_content_type()
                disp = (part.get("Content-Disposition") or "").lower()
                if "attachment" in disp:
                    continue
                payload = part.get_payload(decode=True)
                if payload is None:
                    continue
                # 声明 charset 解不出来时按 utf-8/gb18030/big5 顺序回退
                decoded = _decode_bytes_best_effort(payload, part.get_content_charset())
                if ctype == "text/html" and not html:
                    html = sanitize_email_html(decoded)
                elif ctype == "text/plain" and not text:
                    text = decoded
        else:
            payload = msg.get_payload(decode=True)
            if payload:
                decoded = _decode_bytes_best_effort(payload, msg.get_content_charset())
            else:
                decoded = ""
            if (msg.get_content_type() or "").startswith("text/html"):
                html = sanitize_email_html(decoded)
            else:
                text = decoded
        return html, text

    @staticmethod
    def _extract_attachments(email_obj: Email, msg: Message) -> None:
        """提取附件并写入 attachments 表。"""
        if not msg.is_multipart():
            return

        for part in msg.walk():
            disp = (part.get("Content-Disposition") or "").lower()
            ctype = part.get_content_type()
            filename = part.get_filename()
            content_id = (part.get("Content-ID") or "").strip("<>") or None

            is_attachment = "attachment" in disp or (
                filename and "inline" not in disp
            )
            is_inline_image = (
                "inline" in disp
                and filename
                and ctype.startswith("image/")
            )
            if not (is_attachment or is_inline_image):
                continue

            payload = part.get_payload(decode=True)
            if payload is None:
                continue
            filename = _decode_mime_header(filename) or "unnamed"
            # storage_path：占位（实际项目里应该把 payload 写到对象存储）
            storage_path = f"mail/{email_obj.user_id}/{email_obj.id}/{uuid.uuid4().hex}-{filename}"

            Attachment.objects.create(
                email=email_obj,
                filename=filename,
                content_type=ctype or "application/octet-stream",
                file_size=len(payload),
                storage_path=storage_path,
                content_id=content_id,
            )

            # 反向修正 has_attachments
            if not email_obj.has_attachments:
                email_obj.has_attachments = True
                email_obj.save(update_fields=["has_attachments"])

    # ── UIDVALIDITY / UIDNEXT ─────────────────────────────────────

    @staticmethod
    def _select_and_get_state(
        conn: imaplib.IMAP4, folder: str,
    ) -> Tuple[bool, int, int]:
        """
        SELECT 一个文件夹并立即读取 UIDVALIDITY / UIDNEXT。
        成功 SELECT 后保持选中状态（不 close），由调用方决定是否 close。
        返回 (success, uid_validity, uid_next)。
        """
        try:
            status, _ = conn.select(folder)
            if status != "OK":
                return False, 0, 1
            uv, un = IMAPMailService._extract_uid_state(conn)
            return True, uv, un
        except Exception as e:
            logger.debug("select_and_get_state(%s) failed: %s", folder, e)
            return False, 0, 1

    @staticmethod
    def _extract_uid_state(conn: imaplib.IMAP4) -> Tuple[int, int]:
        """
        从 imaplib 内部的 untagged_responses 解析 UIDVALIDITY / UIDNEXT。
        兼容两种 imaplib 版本：
          - 老版本：键是 b'OK'，值是 [b'[UIDVALIDITY 12345] ...', b'[UIDNEXT 100] ...']
          - 新版本：键直接是 b'UIDVALIDITY' / b'UIDNEXT'，值是 [b'12345']
        """
        uid_validity = 0
        uid_next = 1
        try:
            responses = getattr(conn, "untagged_responses", {}) or {}

            # 模式 A：直接顶层 key
            for key in (b"UIDVALIDITY", "UIDVALIDITY"):
                vals = responses.get(key)
                if vals:
                    try:
                        last = vals[-1]
                        uid_validity = int(last.decode() if isinstance(last, bytes) else last)
                        break
                    except (ValueError, TypeError):
                        pass
            for key in (b"UIDNEXT", "UIDNEXT"):
                vals = responses.get(key)
                if vals:
                    try:
                        last = vals[-1]
                        uid_next = int(last.decode() if isinstance(last, bytes) else last)
                        break
                    except (ValueError, TypeError):
                        pass

            # 模式 B：兜底从 OK 响应里 regex
            if uid_validity == 0 or uid_next == 1:
                oks = responses.get(b"OK", []) or responses.get("OK", []) or []
                for line in oks:
                    s = line.decode("utf-8", errors="replace") if isinstance(line, bytes) else str(line)
                    if uid_validity == 0:
                        m = re.search(r"UIDVALIDITY\s+(\d+)", s)
                        if m:
                            uid_validity = int(m.group(1))
                    if uid_next == 1:
                        m = re.search(r"UIDNEXT\s+(\d+)", s)
                        if m:
                            uid_next = int(m.group(1))
        except Exception as e:
            logger.debug("_extract_uid_state failed: %s", e)
        return uid_validity, uid_next

    @staticmethod
    def _read_uid_state(conn: imaplib.IMAP4) -> Tuple[int, int]:
        """
        兼容旧接口。直接委托给 _extract_uid_state。
        调用前提：conn 当前已处于「已 SELECT」状态。
        """
        return IMAPMailService._extract_uid_state(conn)

    # ── APPEND to Sent（发送后落库） ─────────────────────────────

    @staticmethod
    def _append_to_sent(email: str, password: str, msg) -> bool:
        cfg = get_mail_config(email)
        conn = None
        try:
            conn = (
                imaplib.IMAP4_SSL(cfg.imap_host, cfg.imap_port)
                if cfg.imap_use_ssl
                else imaplib.IMAP4(cfg.imap_host, cfg.imap_port)
            )
            conn.login(email, password)

            # 探测 Sent 文件夹
            sent_folder = "Sent"
            for cand in FOLDER_CANDIDATES[MailFolder.KIND_SENT]:
                if IMAPMailService._test_folder(conn, cand):
                    sent_folder = cand
                    break

            now = datetime.now(timezone.utc)
            status, _ = conn.append(
                sent_folder, "(\\Seen)", now, msg.as_bytes(),
            )
            return status == "OK"
        except Exception as e:
            logger.warning("APPEND to Sent failed: %s", e)
            return False
        finally:
            if conn:
                try:
                    conn.logout()
                except Exception:
                    pass

    @staticmethod
    def _retire_draft_revisions(conn: imaplib.IMAP4, folder: MailFolder, validity: int) -> None:
        # UID reuse after UIDVALIDITY changes must never delete an unrelated message.
        if not validity:
            return
        try:
            revisions = RetiredDraftRevision.objects.filter(folder=folder, uid_validity=validity)
            for revision in revisions:
                status, _ = conn.uid("STORE", str(revision.uid), "+FLAGS.SILENT", "(\\Deleted)")
                if status == "OK":
                    revision.delete()
                else:
                    logger.warning("Could not retire draft UID %s in folder %s", revision.uid, folder.pk)
        except Exception:
            logger.warning("Draft revision cleanup failed for folder %s", folder.pk, exc_info=True)

    @staticmethod
    def save_draft(
        user: User,
        password: str,
        to: str,
        subject: str,
        body: str,
        cc=None,
        bcc=None,
        attachments=None,
        draft: Optional[Email] = None,
    ) -> Optional[Email]:
        """APPEND the new revision before retiring the old UID; keep the local draft ID."""
        from email.mime.multipart import MIMEMultipart
        from email.mime.text import MIMEText

        from email.utils import make_msgid

        email = user.email_address
        cfg = get_mail_config(email)

        msg = MIMEMultipart()
        msg["From"] = email
        if to:
            msg["To"] = to
        if cc:
            msg["Cc"] = ", ".join(cc)
        if bcc:
            msg["Bcc"] = ", ".join(bcc)
        msg["Subject"] = subject
        msg["Message-ID"] = make_msgid()
        msg["Date"] = datetime.now(timezone.utc).strftime(
            "%a, %d %b %Y %H:%M:%S +0000"
        )
        msg.attach(MIMEText(body, "plain", "utf-8"))
        _attach_files(msg, attachments)
        message_bytes = msg.as_bytes()

        conn = None
        new_uid = None
        try:
            conn = IMAPConnectionPool._connect(cfg, email, password)

            with transaction.atomic(durable=True):
                if draft is not None:
                    folder = MailFolder.objects.select_for_update().get(
                        pk=draft.folder_id, user=user, kind=MailFolder.KIND_DRAFTS,
                    )
                    draft = Email.objects.select_for_update().get(pk=draft.pk, folder=folder, user=user)
                    drafts_path = folder.path
                else:
                    folder = MailFolder.objects.select_for_update().filter(
                        user=user, kind=MailFolder.KIND_DRAFTS,
                    ).order_by("id").first()
                    candidates = FOLDER_CANDIDATES[MailFolder.KIND_DRAFTS]
                    if folder:
                        candidates = list(dict.fromkeys([folder.path, *candidates]))
                    drafts_path = next((path for path in dict.fromkeys(candidates)
                                        if IMAPMailService._test_folder(conn, path)), None)
                    if drafts_path is None:
                        return None
                    folder, _ = MailFolder.objects.get_or_create(
                        user=user, path=drafts_path,
                        defaults={"kind": MailFolder.KIND_DRAFTS, "name": "草稿箱"},
                    )

                ok, validity, _ = IMAPMailService._select_and_get_state(conn, drafts_path)
                if not ok or not validity or (folder.uid_validity and validity != folder.uid_validity):
                    return None
                previous_draft_uid = None
                if draft:
                    status, data = conn.uid("SEARCH", None, "UNDELETED", "UID", str(draft.msg_uid))
                    if status != "OK" or not data or not data[0]:
                        return None
                    previous_draft_uid = draft.msg_uid

                status, response = conn.append(drafts_path, "(\\Draft)", dj_tz.now(), message_bytes)
                if status != "OK":
                    return None

                match = re.search(rb"APPENDUID (\d+) (\d+)", b" ".join(part for part in response or [] if part))
                if match:
                    if int(match[1]) != validity:
                        raise RuntimeError("Draft mailbox UIDVALIDITY changed during APPEND")
                    new_uid = int(match[2])
                else:
                    status, data = conn.uid("SEARCH", None, "UNDELETED", "HEADER", "Message-ID", msg["Message-ID"])
                    if status != "OK" or not data or not data[0] or len(data[0].split()) != 1:
                        raise RuntimeError("Could not resolve appended draft UID")
                    new_uid = int(data[0])

                if not folder.uid_validity:
                    folder.uid_validity = validity
                    folder.save(update_fields=["uid_validity"])

                saved = IMAPMailService._build_email_from_msg(user, folder, msg, new_uid, b"")
                EmailContent.objects.create(email=saved, body_text=body)
                IMAPMailService._extract_attachments(saved, msg)
                if draft:
                    EmailContent.objects.filter(email=draft).delete()
                    draft.attachments.all().delete()
                    EmailContent.objects.filter(email=saved).update(email=draft)
                    Attachment.objects.filter(email=saved).update(email=draft)
                    saved.delete()
                    draft.msg_uid = new_uid
                    draft.message_id = msg["Message-ID"]
                    draft.to_addresses = to
                    draft.cc_addresses = msg.get("Cc")
                    draft.bcc_addresses = msg.get("Bcc")
                    draft.subject = subject
                    draft.mail_date = dj_tz.now()
                    draft.has_attachments = bool(attachments)
                    draft.size = len(message_bytes)
                    draft.save()
                    RetiredDraftRevision.objects.create(
                        folder=folder, uid_validity=validity, uid=previous_draft_uid,
                    )
        except Exception as e:
            logger.warning("Saving draft failed: %s", e)
            if new_uid is not None:
                try:
                    status, _ = conn.uid("STORE", str(new_uid), "+FLAGS.SILENT", "(\\Deleted)")
                    if status != "OK":
                        raise RuntimeError("IMAP rejected deletion")
                except Exception:
                    logger.warning("Could not clean up uncommitted draft UID %s", new_uid, exc_info=True)
            return None
        else:
            if draft:
                IMAPMailService._retire_draft_revisions(conn, folder, validity)
            return draft or saved
        finally:
            if conn:
                try:
                    conn.logout()
                except Exception:
                    pass

    # ── 内部小工具 ──────────────────────────────────────────────

    @staticmethod
    def _display_name_for(kind: str, path: str) -> str:
        return {
            MailFolder.KIND_INBOX: "收件箱",
            MailFolder.KIND_SENT: "已发送",
            MailFolder.KIND_DRAFTS: "草稿箱",
            MailFolder.KIND_JUNK: "垃圾邮件",
            MailFolder.KIND_TRASH: "已删除",
            MailFolder.KIND_ARCHIVE: "已归档",
            MailFolder.KIND_CUSTOM: path,
        }.get(kind, path)


# ---------------------------------------------------------------------------
# 工具
# ---------------------------------------------------------------------------

# 邮件头 / 正文字节流的解码回退序列：先信声明的 charset，再按常见中文编码兜底
_CHARSET_ALIASES = {
    "gb2312": "gb18030",
    "gbk": "gb18030",
}
_FALLBACK_CHARSETS = ("utf-8", "gb18030", "big5", "cp949", "latin-1")


# ---------------------------------------------------------------------------
# HTML 邮件正文的入库级清洗
# ---------------------------------------------------------------------------

# <script> 成对标签或自闭合/残留开标签
_SCRIPT_TAG_RE = re.compile(
    r"<script\b[^>]*>[\s\S]*?</script\s*>|<script\b[^>]*/?>",
    re.IGNORECASE,
)
# on* 事件属性：onclick="…" / onload='…' / onerror=alert(1)
_EVENT_ATTR_RE = re.compile(
    r"\son[a-zA-Z]+\s*=\s*(?:\"[^\"]*\"|'[^']*'|[^\s>]+)",
    re.IGNORECASE,
)
# javascript: / vbscript: 伪协议链接
_JS_PROTO_RE = re.compile(
    r"(\shref\s*=\s*|\ssrc\s*=\s*)(\"|')?\s*(?:javascript|vbscript)\s*:",
    re.IGNORECASE,
)


def sanitize_email_html(html: str) -> str:
    """
    入库级清洗（纵深防御第一层）：
      - 移除 <script> 块与残留开标签
      - 移除 on* 内联事件属性
      - 中和 javascript:/vbscript: 伪协议
    渲染侧另有 DOMPurify + iframe 沙箱双保险；这里保证 API 的任何消费方
    （以及被 DOMPurify 规则遗漏的边角）拿到的都是无脚本 HTML。
    """
    if not html:
        return html
    cleaned = _SCRIPT_TAG_RE.sub("", html)
    cleaned = _EVENT_ATTR_RE.sub("", cleaned)
    cleaned = _JS_PROTO_RE.sub(lambda m: f"{m.group(1)}=#", cleaned)
    return cleaned


def _decode_bytes_best_effort(data: bytes, charset: Optional[str] = None) -> str:
    """
    多编码候选的字节流解码。
    - 声明的 charset 不认识或解不出来时，依次回退 utf-8 / gb18030 / big5 …
    - 全部失败才用 utf-8 + replace 兜底（此时已尽力保留可读性）
    """
    tried: list = []
    if charset:
        cs = charset.strip().strip("'\"").lower()
        cs = _CHARSET_ALIASES.get(cs, cs)
        if cs and cs not in ("unknown-8bit", "unknown8bit", "x-unknown"):
            tried.append(cs)
    for cand in _FALLBACK_CHARSETS:
        if cand not in tried:
            tried.append(cand)
    for cs in tried:
        try:
            return data.decode(cs)
        except (UnicodeDecodeError, LookupError):
            continue
    return data.decode("utf-8", errors="replace")


def _has_surrogates(s: str) -> bool:
    """compat32 解析器对原始 8-bit 头使用 surrogateescape，检测这类残留。"""
    return any("\udc80" <= ch <= "\udcff" for ch in s)


def _recover_surrogates(s: str, charset: Optional[str]) -> Optional[str]:
    """把 surrogateescape 字符串还原为原始字节并正确解码；失败返回 None。"""
    try:
        raw = s.encode("ascii", "surrogateescape")
    except UnicodeEncodeError:
        # 已混入真实非 ASCII 字符，无法整体还原
        return None
    return _decode_bytes_best_effort(raw, charset)


def _decode_mime_header(value: Optional[str]) -> str:
    """
    解码 MIME 编码头（RFC 2047），兼容三类现实情况：
      1. 标准编码词：=?utf-8?B?...?= / =?gbk?B?...?= 等
      2. 未编码的原始 8-bit 头（部分国内服务商违反 RFC 直接写 UTF-8/GBK 字节）
         —— compat32 解析后是带 surrogate 的字符串，这里还原字节再解码
      3. 声明了错误 / 未知 charset 的编码词 —— 走多编码回退
    """
    if not value:
        return ""
    try:
        parts = decode_header(value)
    except Exception:
        parts = None

    chunks: list = []
    if parts is not None:
        for content, charset in parts:
            if isinstance(content, bytes):
                chunks.append(_decode_bytes_best_effort(content, charset))
            elif _has_surrogates(content):
                recovered = _recover_surrogates(content, charset)
                chunks.append(recovered if recovered is not None else content)
            else:
                chunks.append(content)

        result = "".join(chunks)
        # 整体仍残留 surrogate（混合了无法还原的内容）时做一次清洗，
        # 避免 Django / PostgreSQL 因非法代理对直接报错
        if _has_surrogates(result):
            result = result.encode("utf-8", "replace").decode("utf-8")
        return result

    # decode_header 自身失败：尝试把整个值当原始字节恢复
    recovered = _recover_surrogates(value, None)
    if recovered is not None:
        return recovered
    return str(value)


def _parseaddr_with_name(raw: str) -> Tuple[str, str]:
    """parseaddr 的扩展：拆出 (email, display_name)。"""
    if not raw:
        return "", ""
    name, addr = parseaddr(raw)
    name = _decode_mime_header(name) if name else ""
    return addr, name
