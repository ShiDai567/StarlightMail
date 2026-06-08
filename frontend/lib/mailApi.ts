/**
 * 邮件模块 API 封装。
 *
 * 后端契约（apps/mail/urls.py + views.py）：
 *  - GET   /api/v1/mail/domains                 → { domains: [{label, value}] }
 *  - GET   /api/v1/mail/inbox?page&page_size    → { results: MailSummary[] }
 *  - GET   /api/v1/mail/sent?page&page_size     → { results: MailSummary[] }
 *  - GET   /api/v1/mail/drafts?page&page_size   → { results: MailSummary[] }
 *  - GET   /api/v1/mail/junk?page&page_size     → { results: MailSummary[] }
 *  - GET   /api/v1/mail/<msg_id>                → MailDetail
 *  - POST  /api/v1/mail/send   {to, subject, body}  → { message, message_id, ... }
 *  - POST  /api/v1/mail/sync                       → { sync_type, synced_count }
 *
 * 列表摘要字段：{ id, subject, from, date(ISO), preview, is_read }
 * 详情字段：    { id, subject, from, to, date(ISO), body(string), is_read }
 *
 * 客户端需要把 list 端点的 from 字符串解析成 { name, email, initials }，
 * 并把 detail 的 body 拆段、把 ISO 日期格式化成「5月21日 周三 · 09:14」/「09:14」。
 */

import { request } from "./api"
import type { Email, FolderId } from "@/app/data"

export interface MailSummary {
  id: string
  subject: string
  from: string
  date: string
  preview: string
  is_read: boolean
}

export interface MailDetail extends MailSummary {
  to: string
  body: string
}

export interface SendResult {
  message: string
  message_id: string
  to: string
  subject: string
}

export interface SyncResult {
  sync_type: "full" | "incremental"
  synced_count: number
  message: string
}

export const mailApi = {
  listDomains() {
    return request<{ domains: { label: string; value: string }[] }>("/mail/domains")
  },

  listInbox(opts: { page?: number; pageSize?: number } = {}) {
    return request<{ results: MailSummary[] }>("/mail/inbox", {
      query: { page: opts.page ?? 1, page_size: opts.pageSize ?? 50 },
    })
  },

  listSent(opts: { page?: number; pageSize?: number } = {}) {
    return request<{ results: MailSummary[] }>("/mail/sent", {
      query: { page: opts.page ?? 1, page_size: opts.pageSize ?? 50 },
    })
  },

  listDrafts(opts: { page?: number; pageSize?: number } = {}) {
    return request<{ results: MailSummary[] }>("/mail/drafts", {
      query: { page: opts.page ?? 1, page_size: opts.pageSize ?? 50 },
    })
  },

  listJunk(opts: { page?: number; pageSize?: number } = {}) {
    return request<{ results: MailSummary[] }>("/mail/junk", {
      query: { page: opts.page ?? 1, page_size: opts.pageSize ?? 50 },
    })
  },

  getMessage(id: string) {
    return request<MailDetail>(`/mail/${encodeURIComponent(id)}`)
  },

  send(payload: { to: string; subject: string; body: string }) {
    return request<SendResult>("/mail/send", { method: "POST", body: payload })
  },

  sync() {
    return request<SyncResult>("/mail/sync", { method: "POST" })
  },
}

// ─── 后端 → 前端适配 ──────────────────────────────────────────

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
  else if (d.getFullYear() === now.getFullYear()) stamp = `${d.getMonth() + 1}/${d.getDate()}`
  else stamp = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`
  return { date: fullDate, stamp }
}

function initialsFrom(name: string): string {
  // 取名字里前两个有效字符，转大写
  const cleaned = name.replace(/[「」『』《》（）()<>"']/g, "").trim()
  if (!cleaned) return "?"
  // 中文：取首末字；英文：取每个单词首字母
  if (/[一-龥]/.test(cleaned)) {
    const first = cleaned[0]
    const last = cleaned.length > 1 ? cleaned[cleaned.length - 1] : ""
    return (first + last).toUpperCase()
  }
  const parts = cleaned.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function parseSender(sender: string): { name: string; email: string; initials: string } {
  const s = (sender ?? "").trim()
  // "Name <email@x>" / "Name<email@x>"
  const m = s.match(/^(?:"?([^"<]*?)"?\s*)?<([^>]+@[^>]+)>\s*$/)
  if (m) {
    const name = (m[1] ?? "").trim() || m[2]
    return { name, email: m[2].trim(), initials: initialsFrom(name) }
  }
  // 仅有 email
  if (/^[^\s<>@]+@[^\s<>@]+$/.test(s)) {
    const local = s.split("@")[0]
    return { name: s, email: s, initials: initialsFrom(local) }
  }
  return { name: s || "未知发件人", email: "", initials: initialsFrom(s || "?") }
}

function splitBody(body: string | undefined): string[] {
  if (!body) return []
  // 优先按段落分隔（\n\n 或 \r\n\r\n）
  const paragraphs = body
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
  if (paragraphs.length > 1) return paragraphs
  // 退路：按单换行切
  return body
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
}

/**
 * 把后端摘要适配成前端 Email 形状。
 *
 * 后端 list 端点只返回预览摘要（无 body），所以这一步不携带 bodyHtml。
 * 详情会在 useEmailDetail 中通过 detailToEmail 注入。
 */
export function summaryToEmail(
  s: MailSummary,
  folder: FolderId,
  overrides: Partial<Email> = {}
): Email {
  const { name, email, initials } = parseSender(s.from)
  const { date, stamp } = formatMailDate(s.date)
  return {
    id: s.id,
    folder: folder === "starred" ? "inbox" : (folder as Exclude<FolderId, "starred">),
    starred: false,
    unread: !s.is_read,
    labels: [],
    from: { name, email, initials },
    to: overrides.to ?? "",
    subject: s.subject || "(无主题)",
    preview: s.preview || "",
    body: overrides.body ?? [],
    date,
    stamp,
  }
}

/**
 * 把后端详情适配成前端 Email 形状（带 HTML 正文）。
 *
 * 后端 detail 端点：
 *   { id, subject, from, to, date, body, is_read }
 * 其中 `body` 字段优先取 body_html，否则取 body_text。
 * 我们把原始字符串视作 HTML 保留到 bodyHtml，并去标签得到 bodyText 与段落数组。
 */
export function detailToEmail(d: MailDetail, folder: FolderId): Email {
  const base = summaryToEmail(d, folder, { to: d.to ?? "" })
  const rawHtml = (d.body ?? "").trim()
  const text = stripHtml(rawHtml)
  return {
    ...base,
    to: d.to ?? "",
    bodyHtml: rawHtml,
    bodyText: text,
    body: splitTextIntoParagraphs(text),
  }
}

// ─── 文本处理 ─────────────────────────────────────────────────

/** 去 HTML 标签，解码常见实体，按行整理空白。 */
function stripHtml(html: string): string {
  if (!html) return ""
  let s = html
  // 去掉 <script> / <style> 整段
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
  // 块级标签转为换行
  s = s.replace(/<\/(p|div|li|h[1-6]|blockquote|tr|br)>/gi, "\n")
  s = s.replace(/<br\s*\/?>/gi, "\n")
  s = s.replace(/<hr\s*\/?>/gi, "\n---\n")
  // 去剩余标签
  s = s.replace(/<[^>]+>/g, "")
  // 解码常见 HTML 实体（覆盖大多数邮件场景）
  s = s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  // 合并空行
  s = s
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  return s
}

function splitTextIntoParagraphs(text: string): string[] {
  if (!text) return []
  return text
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n/g, " ").trim())
    .filter(Boolean)
}
