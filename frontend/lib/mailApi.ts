/**
 * 邮件模块 API 封装（按 doc/pro.md 新 schema 适配）。
 *
 * 后端契约（apps/mail/urls.py + apps/accounts/urls.py）：
 *  - POST /api/v1/auth/login             { email, password }
 *      → 200 { status: "active", access_token, ... }
 *      → 200 { status: "pending", activation_token, next: "set_password", ... }
 *      → 401 { error: "authentication_failed" }
 *  - POST /api/v1/auth/activate          { activation_token, new_password }
 *      → 200 { status: "active", access_token, ... }
 *  - POST /api/v1/auth/logout            Bearer → 200 { ok }
 *  - GET  /api/v1/auth/me                Bearer → 200 { email, status, is_activated }
 *
 *  - GET  /api/v1/mail/folders           Bearer → { folders: [MailFolder] }
 *  - GET  /api/v1/mail/folders/<id>/emails?page&page_size
 *      → { emails: [EmailSummary], total, page, page_size, has_more }
 *  - GET  /api/v1/mail/emails/<id>       → EmailDetail (含 body_html/text + attachments)
 *  - GET  /api/v1/mail/emails/<id>/content
 *  - GET  /api/v1/mail/emails/<id>/attachments/<aid>
 *  - POST /api/v1/mail/send              { to, subject, body, cc?, bcc? }
 *  - POST /api/v1/mail/sync              → { ok, synced_count, by_folder }
 *  - POST /api/v1/mail/emails/<id>/read  { is_read: boolean }
 *  - POST /api/v1/mail/emails/<id>/flag  { flagged: boolean }
 *  - POST /api/v1/mail/emails/<id>/move  { kind: "trash"|"archive"|"inbox" }
 *
 * 形状：
 *  MailFolder    { id, name, path, kind, parent_id, unread_count, total_count,
 *                  uid_validity, uid_next, last_synced_at }
 *  EmailSummary  { id, folder_id, msg_uid, message_id, from, from_address, from_name,
 *                  to, cc, subject, preview, date, mail_date, is_read, is_flagged,
 *                  has_attachments, size }
 *  EmailDetail   EmailSummary + { body_html, body_text, attachments: [...] }
 *  Attachment    { id, filename, content_type, file_size, content_id }
 */

import { request, requestBlob, requestUpload } from "./api"
import { DEMO_MODE, DEMO_EMAIL, DEMO_TOKEN } from "./demoMode"
import { demoMail } from "./demoMail"
import type { Email, FolderId } from "@/app/data"

// ---------------------------------------------------------------------------
// 公共类型
// ---------------------------------------------------------------------------

export type FolderKind =
  | "inbox"
  | "sent"
  | "drafts"
  | "junk"
  | "trash"
  | "archive"
  | "custom"

export interface MailFolder {
  id: number
  name: string
  path: string
  kind: FolderKind
  parent_id: number | null
  unread_count: number
  total_count: number
  uid_validity: number
  uid_next: number
  last_synced_at: string | null
}

export interface EmailSummary {
  id: number
  folder_id: number
  msg_uid: string
  message_id: string | null
  from: string
  from_address: string
  from_name: string
  to: string
  cc: string | null
  to_recipients?: string[]
  cc_recipients?: string[]
  folder_kind?: FolderKind
  subject: string
  preview: string
  date: string
  mail_date: string
  is_read: boolean
  is_flagged: boolean
  has_attachments: boolean
  size: number
}

export interface Attachment {
  id: number
  filename: string
  content_type: string
  file_size: number
  content_id: string | null
}

export interface EmailDetail extends EmailSummary {
  body_html: string | null
  body_text: string | null
  attachments: Attachment[]
  reply_to_recipients?: string[]
  bcc_recipients?: string[]
  draft_subject?: string | null
}

export interface SendResult {
  ok: boolean
  message_id: string
  to: string
  subject: string
}

export interface SyncResult {
  ok: boolean
  synced_count: number
  by_folder: Record<string, number>
}

export interface FolderEmailsResult {
  emails: EmailSummary[]
  total: number
  page: number
  page_size: number
  has_more: boolean
}

// ---------------------------------------------------------------------------
// 鉴权
// ---------------------------------------------------------------------------

export interface LoginActiveResponse {
  status: "active"
  email: string
  access_token: string
  token_type: string
  expires_in: number
}

export interface LoginPendingResponse {
  status: "pending"
  email: string
  activation_token: string
  next: "set_password"
  expires_in: number
  expires_at?: string | null
}

export type LoginResponse = LoginActiveResponse | LoginPendingResponse

export const authApi = {
  login(payload: { email: string; password: string }) {
    if (DEMO_MODE) return Promise.resolve({ status: "active", email: DEMO_EMAIL, access_token: DEMO_TOKEN, token_type: "Bearer", expires_in: 86400 } satisfies LoginActiveResponse)
    return request<LoginResponse>("/auth/login", {
      method: "POST",
      body: payload,
      withAuth: false,
    })
  },
  activate(payload: { activation_token: string; new_password: string }) {
    if (DEMO_MODE) return Promise.resolve({ status: "active", email: DEMO_EMAIL, access_token: DEMO_TOKEN, token_type: "Bearer", expires_in: 86400 } satisfies LoginActiveResponse)
    return request<LoginActiveResponse>("/auth/activate", {
      method: "POST",
      body: payload,
      withAuth: false,
    })
  },
  logout() {
    if (DEMO_MODE) return Promise.resolve({ ok: true })
    return request<{ ok: boolean }>("/auth/logout", { method: "POST" })
  },
  me() {
    if (DEMO_MODE) return Promise.resolve({ email: DEMO_EMAIL, status: "active", is_activated: true, is_staff: false })
    return request<{ email: string; status: string; is_activated: boolean; is_staff: boolean }>(
      "/auth/me"
    )
  },
  getProfile() {
    if (DEMO_MODE) return Promise.resolve({ email: DEMO_EMAIL, nickname: "Stargazer", avatar_url: "", status: "active", is_activated: true, created_at: null })
    return request<{
      email: string
      nickname: string
      avatar_url: string
      status: string
      is_activated: boolean
      created_at: string | null
    }>("/auth/profile")
  },
  updateProfile(payload: { nickname: string }) {
    if (DEMO_MODE) return Promise.resolve({ ok: true, nickname: payload.nickname, display_name: payload.nickname })
    return request<{ ok: boolean; nickname: string; display_name: string }>(
      "/auth/profile",
      { method: "PUT", body: payload }
    )
  },
  uploadAvatar(file: File) {
    const formData = new FormData()
    formData.append("avatar", file)
    return requestUpload<{ ok: boolean; avatar_url: string }>(
      "/auth/avatar",
      formData
    )
  },
  changePassword(payload: { old_password: string; new_password: string }) {
    if (DEMO_MODE) return Promise.resolve({ ok: true })
    return request<{ ok: boolean }>("/auth/password", {
      method: "POST",
      body: payload,
    })
  },
}

// ---------------------------------------------------------------------------
// 邮件
// ---------------------------------------------------------------------------

export interface ComposePayload {
  to: string
  subject: string
  body: string
  cc?: string[]
  bcc?: string[]
  attachments?: File[]
}

function submitMessage<T>(path: string, { attachments, ...payload }: ComposePayload & { draft_id?: number }) {
  if (!attachments?.length) return request<T>(path, { method: "POST", body: payload })
  const form = new FormData()
  form.append("payload", JSON.stringify(payload))
  for (const file of attachments) form.append("attachments", file)
  return requestUpload<T>(path, form)
}

export const mailApi = {
  listFolders() {
    if (DEMO_MODE) return Promise.resolve(demoMail.folders())
    return request<{ folders: MailFolder[]; starred_count?: number }>("/mail/folders")
  },

  listFolderEmails(
    folderId: number | "starred",
    opts: { page?: number; pageSize?: number; q?: string; filter?: string } = {}
  ) {
    if (DEMO_MODE) return Promise.resolve(demoMail.list(folderId, opts))
    return request<FolderEmailsResult>(
      folderId === "starred" ? "/mail/emails/starred" : `/mail/folders/${folderId}/emails`,
      { query: { page: opts.page ?? 1, page_size: opts.pageSize ?? 50, q: opts.q || undefined, filter: opts.filter } }
    )
  },

  getMessage(id: number) {
    if (DEMO_MODE) return Promise.resolve(demoMail.get(id))
    return request<EmailDetail>(`/mail/emails/${id}`)
  },

  getAttachment(id: number, attachmentId: number) {
    return requestBlob(`/mail/emails/${id}/attachments/${attachmentId}`)
  },

  getMessageContent(id: number) {
    return request<{
      email_id: number
      body_html: string | null
      body_text: string | null
    }>(`/mail/emails/${id}/content`)
  },

  send(payload: ComposePayload) {
    if (DEMO_MODE) return Promise.resolve(demoMail.send(payload))
    return submitMessage<SendResult>("/mail/send", payload)
  },

  sync() {
    if (DEMO_MODE) return Promise.resolve(demoMail.sync())
    return request<SyncResult>("/mail/sync", { method: "POST" })
  },

  setRead(id: number, isRead: boolean) {
    if (DEMO_MODE) return Promise.resolve(demoMail.markRead(id, isRead))
    return request<{ ok: boolean; is_read: boolean }>(
      `/mail/emails/${id}/read`,
      { method: "POST", body: { is_read: isRead } }
    )
  },

  setFlagged(id: number, flagged: boolean) {
    if (DEMO_MODE) return Promise.resolve(demoMail.flag(id, flagged))
    return request<{ ok: boolean; is_flagged: boolean }>(
      `/mail/emails/${id}/flag`,
      { method: "POST", body: { flagged } }
    )
  },

  move(id: number, kind: "trash" | "archive" | "inbox" | "junk") {
    if (DEMO_MODE) return Promise.resolve(demoMail.move(id, kind))
    return request<{ ok: boolean; folder_id: number }>(
      `/mail/emails/${id}/move`,
      { method: "POST", body: { kind } }
    )
  },

  saveDraft(payload: ComposePayload & { draft_id?: number }) {
    if (DEMO_MODE) return Promise.resolve(demoMail.saveDraft(payload))
    return submitMessage<{ ok: boolean; draft_id: number }>("/mail/drafts", payload)
  },
}

// ---------------------------------------------------------------------------
// 后端 → 前端适配
// ---------------------------------------------------------------------------

const weekdayZh = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]

function formatMailDate(iso?: string): { date: string; stamp: string } {
  if (!iso) return { date: "—", stamp: "—" }
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return { date: "—", stamp: "—" }
  const now = new Date()
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()

  const hh = String(d.getHours()).padStart(2, "0")
  const mm = String(d.getMinutes()).padStart(2, "0")
  const fullDate = `${d.getMonth() + 1}月${d.getDate()}日 ${weekdayZh[d.getDay()]} · ${hh}:${mm}`
  let stamp: string
  if (sameDay) stamp = `${hh}:${mm}`
  else if (isYesterday) stamp = "昨日"
  else if (d.getFullYear() === now.getFullYear())
    stamp = `${d.getMonth() + 1}/${d.getDate()}`
  else stamp = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`
  return { date: fullDate, stamp }
}

function initialsFrom(name: string): string {
  const cleaned = name.replace(/[「」『』《》（）()<>"']/g, "").trim()
  if (!cleaned) return "?"
  if (/[一-龥]/.test(cleaned)) {
    const first = cleaned[0]
    const last = cleaned.length > 1 ? cleaned[cleaned.length - 1] : ""
    return (first + last).toUpperCase()
  }
  const parts = cleaned.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function parseSender(sender: string): {
  name: string
  email: string
  initials: string
} {
  const s = (sender ?? "").trim()
  const m = s.match(/^(?:"?([^"<]*?)"?\s*)?<([^>]+@[^>]+)>\s*$/)
  if (m) {
    const name = (m[1] ?? "").trim() || m[2]
    return { name, email: m[2].trim(), initials: initialsFrom(name) }
  }
  if (/^[^\s<>@]+@[^\s<>@]+$/.test(s)) {
    const local = s.split("@")[0]
    return { name: s, email: s, initials: initialsFrom(local) }
  }
  return { name: s || "未知发件人", email: "", initials: initialsFrom(s || "?") }
}

function splitTextIntoParagraphs(text: string): string[] {
  if (!text) return []
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n/g, " ").trim())
    .filter(Boolean)
}

export function summaryToEmail(
  s: EmailSummary,
  folder: FolderId
): Email {
  const senderStr =
    s.from_name && s.from_name.length > 0
      ? `${s.from_name} <${s.from_address}>`
      : s.from_address || s.from || ""
  const { name, email, initials } = parseSender(senderStr)
  const { date, stamp } = formatMailDate(s.mail_date || s.date)
  return {
    id: String(s.id),
    folder: s.folder_kind ? folderKindToFolderId(s.folder_kind) as Email["folder"] : folder === "starred" ? "inbox" : folder,
    folderId: s.folder_id,
    starred: s.is_flagged,
    unread: !s.is_read,
    labels: [],
    from: { name, email, initials },
    to: s.to ?? "",
    toRecipients: s.to_recipients,
    ccRecipients: s.cc_recipients,
    subject: s.subject || "(无主题)",
    preview: s.preview || "",
    body: [],
    bodyHtml: s.preview ? `<p>${s.preview}</p>` : "",
    bodyText: s.preview || "",
    date,
    stamp,
    hasAttachments: s.has_attachments,
    attachmentCount: 0, // 列表接口不返回 attachments；详情才补齐
  }
}

export function detailToEmail(d: EmailDetail, folder: FolderId): Email {
  const base = summaryToEmail(d, folder)
  const html = (d.body_html ?? "").trim()
  const text = (d.body_text ?? "").trim() || stripHtml(html)
  return {
    ...base,
    replyToRecipients: d.reply_to_recipients,
    to: d.to ?? "",
    bodyHtml: html,
    bodyText: text,
    body: splitTextIntoParagraphs(text),
    attachmentCount: d.attachments?.length ?? 0,
    attachments: (d.attachments ?? []).map((a) => ({
      id: a.id,
      name: a.filename,
      size: formatFileSize(a.file_size),
      contentType: a.content_type,
    })),
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`
}

function stripHtml(html: string): string {
  if (!html) return ""
  let s = html
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
  s = s.replace(/<\/(p|div|li|h[1-6]|blockquote|tr|br)>/gi, "\n")
  s = s.replace(/<br\s*\/?>/gi, "\n")
  s = s.replace(/<hr\s*\/?>/gi, "\n---\n")
  s = s.replace(/<[^>]+>/g, "")
  s = s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  s = s.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim()
  return s
}

// ---------------------------------------------------------------------------
// Folder 适配
// ---------------------------------------------------------------------------

/**
 * 把后端 folder 映射到前端 FolderId。
 * - "inbox"  → "inbox"
 * - "sent"   → "sent"
 * - "drafts" → "drafts"
 * - "junk"   → "junk"
 * - "trash"  → "trash"（前端用 kind 直接筛选）
 * - "archive"→ "archive"
 * - "custom" → "archive"（兜底，前端只在「已加星标」/「已归档」/「已删除」三种过滤态切换）
 */
export function folderKindToFolderId(kind: FolderKind): FolderId {
  switch (kind) {
    case "inbox":
      return "inbox"
    case "sent":
      return "sent"
    case "drafts":
      return "drafts"
    case "junk":
      return "junk"
    case "trash":
      return "trash"
    case "archive":
      return "archive"
    default:
      return "inbox"
  }
}

export const folderKindLabel: Record<FolderKind, string> = {
  inbox: "收件箱",
  sent: "已发送",
  drafts: "草稿箱",
  junk: "垃圾邮件",
  trash: "已删除",
  archive: "已归档",
  custom: "其他",
}
