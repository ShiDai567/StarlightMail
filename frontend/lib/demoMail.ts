import type { Email } from "@/app/data"
import { DEMO_EMAIL } from "./demoMode"
import type {
  EmailDetail,
  EmailSummary,
  FolderKind,
  MailFolder,
} from "./mailApi"

const seedMessages = [
  { from: "Aurelia Observatory", address: "dispatch@aurelia.space", subject: "Tonight’s sky, reserved for you", preview: "The Perseid stream reaches its quiet brilliance just after midnight.", body: "The Perseid stream reaches its quiet brilliance just after midnight.\n\nWe have reserved a private viewing window for you at the northern observatory. The clearest skies are expected between 00:40 and 02:10 UTC.", unread: true, starred: true },
  { from: "Starlight Atelier", address: "atelier@starlightmail.demo", subject: "Your identity seal is ready", preview: "Your personal cryptographic identity has been issued and secured.", body: "Your personal cryptographic identity has been issued and secured.\n\nThis seal belongs only to you. Use it to carry your presence across the Starlight network.", unread: true, starred: false },
  { from: "The Meridian Society", address: "invitation@meridian.space", subject: "An invitation beyond the horizon", preview: "A private gathering for those who value the rare and the considered.", body: "A private gathering for those who value the rare and the considered.\n\nWe would be delighted to welcome you to the Meridian Society’s winter salon.", unread: false, starred: false },
  { from: "Nocturne Labs", address: "research@nocturne.io", subject: "Encrypted archive · Q4 edition", preview: "The latest research archive is now available in your private vault.", body: "The latest research archive is now available in your private vault.\n\nAll documents are encrypted for your account and ready to explore.", unread: false, starred: true },
  { from: "Celestial Navigation", address: "notes@celestial.guide", subject: "Field notes from the Atacama", preview: "A few observations from our latest expedition under the southern sky.", body: "A few observations from our latest expedition under the southern sky.\n\nThe air was impossibly still, and the Milky Way cast a faint shadow across the ridge.", unread: false, starred: false },
]

let messages: Email[] = seedMessages.map((item, index) => {
  const date = new Date(Date.now() - index * 3_600_000)
  const stamp = index === 0 ? "09:41" : `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
  const day = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][date.getDay()]
  const text = item.body
  return {
    id: String(index + 1), folder: "inbox", folderId: 1, starred: item.starred,
    unread: item.unread, labels: [], from: { name: item.from, email: item.address, initials: item.from.slice(0, 1) },
    to: DEMO_EMAIL, subject: item.subject, preview: item.preview, body: text.split("\n\n"),
    bodyText: text, bodyHtml: `<p>${text.replaceAll("\n\n", "</p><p>")}</p>`,
    date: `${date.getMonth() + 1}月${date.getDate()}日 ${day} · ${stamp}`, stamp,
    hasAttachments: false, attachmentCount: 0,
  }
})

const folderIds: Record<FolderKind, number> = { inbox: 1, sent: 2, drafts: 3, junk: 4, trash: 5, archive: 6, custom: 7 }

function visibleMessages(kind: FolderKind | "starred", q = "", filter = "all") {
  const normalized = q.toLocaleLowerCase()
  return messages.filter((email) => {
    const folderMatch = kind === "starred" ? email.starred : email.folder === kind
    const queryMatch = !normalized || `${email.from.name} ${email.subject} ${email.preview}`.toLocaleLowerCase().includes(normalized)
    const filterMatch = filter === "unread" ? email.unread : filter === "starred" ? email.starred : true
    return folderMatch && queryMatch && filterMatch
  })
}

function summary(email: Email): EmailSummary {
  const id = Number(email.id)
  return {
    id, folder_id: folderIds[email.folder], msg_uid: email.id, message_id: null,
    from: `${email.from.name} <${email.from.email}>`, from_address: email.from.email,
    from_name: email.from.name, to: email.to, cc: null, subject: email.subject, preview: email.preview,
    date: new Date().toISOString(), mail_date: new Date().toISOString(), is_read: !email.unread,
    is_flagged: email.starred, has_attachments: false, size: email.bodyText?.length ?? 0,
    folder_kind: email.folder,
  }
}

function detail(email: Email): EmailDetail {
  return { ...summary(email), body_html: email.bodyHtml ?? "", body_text: email.bodyText ?? "", attachments: [] }
}

export const demoMail = {
  folders(): { folders: MailFolder[]; starred_count: number } {
    const kinds: FolderKind[] = ["inbox", "sent", "drafts", "junk", "trash", "archive"]
    return {
      folders: kinds.map((kind) => {
        const found = messages.filter((email) => email.folder === kind)
        return { id: folderIds[kind], name: kind, path: kind, kind, parent_id: null, unread_count: found.filter((email) => email.unread).length, total_count: found.length, uid_validity: 1, uid_next: found.length + 1, last_synced_at: new Date().toISOString() }
      }),
      starred_count: messages.filter((email) => email.starred).length,
    }
  },
  list(folderId: number | "starred", opts: { page?: number; pageSize?: number; q?: string; filter?: string }) {
    const kind = folderId === "starred" ? "starred" : Object.entries(folderIds).find(([, id]) => id === folderId)?.[0] as FolderKind ?? "inbox"
    const all = visibleMessages(kind, opts.q, opts.filter)
    const page = opts.page ?? 1
    const pageSize = opts.pageSize ?? 50
    const emails = all.slice((page - 1) * pageSize, page * pageSize)
    return { emails: emails.map(summary), total: all.length, page, page_size: pageSize, has_more: page * pageSize < all.length }
  },
  get(id: number) { const email = messages.find((entry) => entry.id === String(id) || Number(entry.id) === id); if (!email) throw new Error("演示邮件不存在"); return detail(email) },
  markRead(id: number, value: boolean) { messages = messages.map((email) => email.id === String(id) ? { ...email, unread: !value } : email); return { ok: true, is_read: value } },
  flag(id: number, value: boolean) { messages = messages.map((email) => email.id === String(id) ? { ...email, starred: value } : email); return { ok: true, is_flagged: value } },
  move(id: number, kind: Exclude<FolderKind, "custom">) { messages = messages.map((email) => email.id === String(id) ? { ...email, folder: kind } : email); return { ok: true, folder_id: folderIds[kind] } },
  send(payload: { to: string; subject: string; body: string }) {
    const now = new Date()
    const id = now.getTime()
    messages = [{ id: String(id), folder: "sent", folderId: folderIds.sent, starred: false, unread: false, labels: [], from: { name: "Stargazer", email: DEMO_EMAIL, initials: "S" }, to: payload.to, subject: payload.subject || "(无主题)", preview: payload.body.slice(0, 140), body: [payload.body], bodyText: payload.body, date: "刚刚", stamp: "刚刚" }, ...messages]
    return { ok: true, message_id: String(id), to: payload.to, subject: payload.subject }
  },
  saveDraft(payload: { to: string; subject: string; body: string }) { return { ok: true, draft_id: Date.now() } },
  sync() { return { ok: true, synced_count: messages.length, by_folder: { inbox: messages.filter((email) => email.folder === "inbox").length } } },
}

export const isDemoEmail = (email: Email) => email.from.email.endsWith(".demo")

