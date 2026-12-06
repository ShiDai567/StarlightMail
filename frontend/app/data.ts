export type FolderId =
  | "inbox"
  | "starred"
  | "sent"
  | "drafts"
  | "junk"
  | "archive"
  | "trash"

export type LabelId = "cosmology" | "astrometry" | "optics" | "field-notes" | "club"

export interface Attachment {
  id: number
  name: string
  size: string
  contentType?: string
}

export interface Email {
  toRecipients?: string[]
  ccRecipients?: string[]
  replyToRecipients?: string[]
  id: string
  folder: Exclude<FolderId, "starred">
  /** 后端 folder.id（用于精确定位） */
  folderId?: number
  starred: boolean
  unread: boolean
  labels: LabelId[]
  from: { name: string; email: string; initials: string }
  to: string
  subject: string
  preview: string
  /**
   * 正文段落（从纯文本切分而来）。
   * 用途：搜索索引、纯文本预览视图。
   */
  body: string[]
  /**
   * 原始 HTML（来自后端 detail 端点的 body_html 字段）。
   * 仅在详情拉取后存在；用于默认的「HTML 视图」。
   */
  bodyHtml?: string
  /**
   * 纯文本（从 bodyHtml 去除标签得到）。
   * 与 body 等价但保留为字符串，方便按行渲染。
   */
  bodyText?: string
  /** 列表与读信页显示的完整日期 */
  date: string
  /** 列表列上使用的简短时间戳 */
  stamp: string
  card?: "sky-report" | "salon-invite" | "expedition"
  hasAttachments?: boolean
  attachmentCount?: number
  attachments?: Attachment[]
}

export const labels: Record<LabelId, { name: string; tone: string }> = {
  cosmology: { name: "宇宙学", tone: "bg-starlight" },
  astrometry: { name: "天体测量", tone: "bg-aurora" },
  optics: { name: "光学", tone: "bg-nebula" },
  "field-notes": { name: "野外科考", tone: "bg-bone-dim" },
  club: { name: "会员之约", tone: "bg-starlight-soft" },
}
