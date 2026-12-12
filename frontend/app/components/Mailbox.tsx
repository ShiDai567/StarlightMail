"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { ArrowsClockwise, X } from "@phosphor-icons/react"
import type { Email, FolderId, LabelId } from "../data"
import { MailTopbar } from "./MailTopbar"
import { MailSidebar } from "./MailSidebar"
import { MailList } from "./MailList"
import { MailViewer } from "./MailViewer"
import { ComposeView } from "./ComposeView"
import { SettingsView } from "./SettingsView"
import { useAuth } from "@/hooks/useAuth"
import { useMailbox } from "@/hooks/useMailbox"
import { useEmailDetail } from "@/hooks/useEmailDetail"
import { authApi, mailApi } from "@/lib/mailApi"
import { loginHref } from "@/lib/accountNavigation"
import { DEMO_MODE } from "@/lib/demoMode"

type RightPane = "viewer" | "compose" | "settings"
type MobileView = "list" | "viewer"

type MoveKind = Parameters<typeof mailApi.move>[1]

/** 撤销 toast 状态：记录被移动的邮件与恢复方式 */
interface UndoState {
  key: number
  message: string
  /** null 表示 API 不支持移回原文件夹（sent/drafts），仅展示结果不提供撤销 */
  restoreKind: MoveKind | null
  emailId: string
}

const UNDO_WINDOW_MS = 7000

export function Mailbox() {
  const reduce = useReducedMotion()
  const router = useRouter()
  const startComposing = useSearchParams().get("compose") === "1"
  const { isAuthenticated, hydrated, logout, email: ownAddress } = useAuth()
  const [activeLabel, setActiveLabel] = useState<LabelId | null>(null)
  const [filter, setFilter] = useState<"all" | "unread" | "starred">("all")
  const [query, setQuery] = useState("")
  const [debouncedQuery, setDebouncedQuery] = useState("")
  const mailbox = useMailbox(debouncedQuery.trim(), activeLabel ? "all" : filter)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [openedSummary, setOpenedSummary] = useState<Email | null>(null)
  const [pane, setPane] = useState<RightPane>(startComposing ? "compose" : "viewer")
  const [mobileView, setMobileView] = useState<MobileView>("list")
  const [avatarUrl, setAvatarUrl] = useState("")
  const [nickname, setNickname] = useState("")
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [undoState, setUndoState] = useState<UndoState | null>(null)
  const undoTimerRef = useRef<number | null>(null)
  const composeRef = useRef<{ saveAndClose: (then?: () => void) => void }>(null)
  const openingDraft = useRef(0)
  const [draftEdit, setDraftEdit] = useState<{
    draftId: string
    to: string
    subject: string
    body: string
    cc?: string
    bcc?: string
    attachments?: File[]
  } | null>(null)

  // 加载用户资料（头像、昵称）
  useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    ;(async () => {
      try {
        const p = await authApi.getProfile()
        if (!cancelled) {
          setAvatarUrl(p.avatar_url)
          setNickname(p.nickname)
        }
      } catch {
        // 静默失败，使用默认头像
      }
    })()
    return () => { cancelled = true }
  }, [isAuthenticated])

  // 未登录保护
  useEffect(() => {
    if (hydrated && !isAuthenticated) {
      router.replace(loginHref(startComposing ? "/mail?compose=1" : "/mail"))
    }
  }, [hydrated, isAuthenticated, router, startComposing])

  // 切文件夹时清空选中（避免新文件夹中残留上次的邮件）
  useEffect(() => {
    setSelectedId(null)
    setOpenedSummary(null)
  }, [mailbox.folder])

  // 搜索防抖：输入即时回显，过滤延迟生效，避免每键全量扫描
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query), 180)
    return () => window.clearTimeout(t)
  }, [query])

  const showActionError = (message: string) => {
    setActionError(message)
    window.setTimeout(() => setActionError((cur) => (cur === message ? null : cur)), 6000)
  }

  const visible = activeLabel ? mailbox.emails.filter((e) => e.labels.includes(activeLabel)) : mailbox.emails
  const liveSummary = mailbox.emails.find((e) => e.id === selectedId)
  const summarySelected = liveSummary ?? (openedSummary?.id === selectedId ? openedSummary : null)

  // 详情：选中后拉正文
  const { email: detailed, loading: detailLoading, error: detailError } = useEmailDetail(
    selectedId,
    mailbox.folder
  )

  const selected: Email | null = useMemo(() => {
    if (!summarySelected) return null
    if (detailed && detailed.id === summarySelected.id) {
      return {
        ...summarySelected,
        ...detailed,
        starred: summarySelected.starred,
        unread: liveSummary?.unread ?? detailed.unread,
      }
    }
    return summarySelected
  }, [summarySelected, detailed, liveSummary])

  const counts: {
    inbox: number
    starred: number
    drafts: number
    sent: number
    junk: number
    trash: number
    archive: number
  } = useMemo(() => {
    const c = {
      inbox: 0,
      starred: 0,
      drafts: 0,
      sent: 0,
      junk: 0,
      trash: 0,
      archive: 0,
    }
    for (const entry of mailbox.folders) {
      if (entry.kind === "inbox") c.inbox += entry.unread_count
      else if (entry.kind in c) c[entry.kind as Exclude<FolderId, "inbox" | "starred">] += entry.total_count
    }
    c.starred = mailbox.starredCount
    return c
  }, [mailbox.folders, mailbox.starredCount])

  const onSelect = async (id: string) => {
    const summary = mailbox.emails.find((item) => item.id === id)
    if (summary?.folder === "drafts") {
      const request = ++openingDraft.current
      try {
        const detail = await mailApi.getMessage(Number(id))
        const attachments = await Promise.all((detail.attachments ?? []).map(async (item) => (
          new File([await mailApi.getAttachment(Number(id), item.id)], item.filename, { type: item.content_type })
        )))
        if (request !== openingDraft.current) return
        setDraftEdit({
          draftId: id,
          to: detail.to_recipients?.join(", ") ?? detail.to ?? "",
          subject: detail.draft_subject ?? detail.subject ?? "",
          body: detail.body_text ?? detail.body_html ?? "",
          cc: detail.cc_recipients?.join(", ") ?? detail.cc ?? "",
          bcc: detail.bcc_recipients?.join(", "),
          attachments,
        })
        setPane("compose")
        setMobileView("viewer")
      } catch {
        // 打开失败必须可见，否则用户会以为"点了没反应"
        if (request === openingDraft.current) showActionError("草稿或附件加载失败，请重新打开草稿重试。")
      }
      return
    }
    openingDraft.current++
    setOpenedSummary(summary ?? null)
    setSelectedId(id)
    mailbox.markRead(id)
    setPane("viewer")
    setMobileView("viewer")
  }

  /**
   * 乐观移动 + 撤销。
   * - moveTo 内部已做乐观移除与失败回滚
   * - 成功后弹出底部 toast，窗口期内可移回原文件夹
   * - sent/drafts 来源的邮件 API 不支持移回（仅 trash/archive/inbox/junk），只展示结果
   */
  const moveWithUndo = async (id: string, kind: "trash" | "archive") => {
    const source = mailbox.emails.find((e) => e.id === id)
    const restoreKind = toRestoreKind(source?.folder ?? selected?.folder ?? mailbox.folder)
    try {
      await mailbox.moveTo(id, kind)
      if (selectedId === id) closePane()
    } catch {
      showActionError(kind === "trash" ? "删除失败，请稍后重试。" : "归档失败，请稍后重试。")
      return
    }
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current)
    const key = Date.now()
    setUndoState({
      key,
      message:
        (kind === "trash" ? "已移入废纸篓" : "已归档") +
        (source?.subject ? ` · ${truncate(source.subject, 24)}` : ""),
      restoreKind,
      emailId: id,
    })
    undoTimerRef.current = window.setTimeout(() => setUndoState(null), UNDO_WINDOW_MS)
  }

  const performUndo = async () => {
    if (!undoState) return
    const { emailId, restoreKind } = undoState
    setUndoState(null)
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current)
      undoTimerRef.current = null
    }
    if (!restoreKind) return
    try {
      await mailApi.move(Number(emailId), restoreKind)
      await mailbox.refresh()
    } catch {
      showActionError("恢复失败，请到废纸篓中手动移回。")
    }
  }

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current)
    }
  }, [])

  const closePane = () => {
    setDraftEdit(null)
    setPane("viewer")
    setMobileView("list")
  }

  const navigate = (next: () => void) => {
    openingDraft.current++
    setMobileSidebarOpen(false)
    if (pane === "compose") composeRef.current?.saveAndClose(next)
    else next()
  }

  const switchFolder = (next: FolderId) => navigate(() => {
    closePane()
    mailbox.setFolder(next)
    setActiveLabel(null)
    setFilter("all")
  })

  const switchLabel = (id: LabelId | null) => navigate(() => {
    closePane()
    setActiveLabel(id)
    if (id) mailbox.setFolder("inbox")
  })

  const toggleCompose = () => navigate(() => {
    if (pane === "compose") closePane()
    else {
      setDraftEdit(null)
      setPane("compose")
    }
  })

  const reply = (message: Email, all: boolean) => {
    const senders = message.replyToRecipients?.length ? message.replyToRecipients : [message.from.email]
    const seen = new Set([(ownAddress ?? "").toLowerCase()])
    const unique = (addresses: string[]) => addresses.filter((address) => {
      const key = address.toLowerCase()
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
    const to = unique(all ? [...senders, ...(message.toRecipients ?? [])] : senders)
    const cc = all ? unique(message.ccRecipients ?? []) : []
    setDraftEdit({ draftId: "", to: to.join(", "), cc: cc.join(", "), body: "", subject: /^re:/i.test(message.subject) ? message.subject : `Re: ${message.subject}` })
    setPane("compose")
  }

  const toggleStar = (id: string, starred: boolean) => mailbox.toggleStar(id, starred, () => {
    setOpenedSummary((current) => current?.id === id ? { ...current, starred: !starred } : current)
  })

  if (!hydrated || !isAuthenticated) {
    return <MailGate />
  }

  return (
    <div className="relative z-10 h-dvh flex flex-col text-bone overflow-hidden">
      {DEMO_MODE && <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 rounded-full border border-starlight/25 bg-[#11101b]/90 px-3 py-1 text-[10px] tracking-[0.14em] text-starlight backdrop-blur-xl">演示模式 · 数据仅保存在当前页面</div>}
      <MailTopbar
        query={query}
        onQuery={setQuery}
        onCompose={toggleCompose}
        composing={pane === "compose"}
        onSync={mailbox.sync}
        syncing={mailbox.syncing}
        onSettings={() => navigate(() => setPane("settings"))}
        avatarUrl={avatarUrl}
        nickname={nickname}
        hasNotifications={false}
      />

      {mailbox.error && (
        <div role="alert" className="px-5 md:px-8 py-2.5 border-b border-starlight/20 bg-starlight/[0.04] text-[12px] text-bone/70 flex items-center gap-3">
          <span className="w-1.5 h-1.5 rounded-full bg-starlight" />
          <span className="flex-1">{mailbox.error}</span>
          <button
            onClick={mailbox.refresh}
            className="inline-flex items-center gap-1.5 text-bone/55 hover:text-bone transition-colors duration-300"
          >
            <ArrowsClockwise size={12} weight="light" />
            <span>重试</span>
          </button>
        </div>
      )}

      {mailbox.actionFailure && (
        <div role="alert" className="px-5 py-2.5 flex items-center gap-3 text-[12px] text-bone/80">
          <span className="flex-1">{mailbox.actionFailure.message}</span>
          <button onClick={mailbox.actionFailure.retry}>重试操作</button>
          <button onClick={mailbox.dismissActionFailure} aria-label="关闭操作提示"><X size={12} /></button>
        </div>
      )}

      {actionError && (
        <div role="alert" className="px-5 md:px-8 py-2.5 border-b border-white/[0.08] bg-white/[0.03] text-[12px] text-bone/70 flex items-center gap-3">
          <span className="w-1.5 h-1.5 rounded-full bg-bone/50" />
          <span className="flex-1">{actionError}</span>
          <button
            onClick={() => setActionError(null)}
            aria-label="关闭提示"
            className="text-bone/40 hover:text-bone transition-colors duration-200"
          >
            <X size={11} weight="bold" />
          </button>
        </div>
      )}

      <div
        className={`flex-1 min-h-0 grid grid-cols-1 ${
          pane === "compose" || pane === "settings"
            ? "md:grid-cols-[260px_1fr] xl:grid-cols-[280px_1fr]"
            : "md:grid-cols-[260px_350px_1fr] xl:grid-cols-[280px_400px_1fr] 2xl:grid-cols-[280px_440px_1fr]"
        }`}
        style={{ gridTemplateRows: "minmax(0, 1fr)" }}
      >
          <MailSidebar
            folder={mailbox.folder}
            activeLabel={activeLabel}
            counts={counts}
            folders={mailbox.folders}
            onFolder={switchFolder}
            onLabel={switchLabel}
            onCompose={toggleCompose}
            composing={pane === "compose"}
            mobileOpen={mobileSidebarOpen}
            onMobileOpenChange={setMobileSidebarOpen}
          />

        <div
          className={`flex-col h-full ${
            pane === "compose" || pane === "settings"
              ? "hidden"
              : mobileView === "list"
                ? "flex md:flex"
                : "hidden md:flex"
          }`}
        >
          <MailList
            items={visible}
            selectedId={selectedId}
            filter={filter}
            onFilter={setFilter}
            onSelect={onSelect}
            onStar={(id) => {
              const item = mailbox.emails.find((email) => email.id === id)
              if (item) toggleStar(id, item.starred)
            }}
            folder={mailbox.folder}
            activeLabel={activeLabel}
            loading={mailbox.loading}
            error={Boolean(mailbox.error)}
            searching={Boolean(debouncedQuery.trim())}
            loadingMore={mailbox.loadingMore}
            hasMore={mailbox.hasMore}
            total={mailbox.total}
            onRefresh={mailbox.refresh}
            onLoadMore={mailbox.loadMore}
          />
        </div>

        <div
          className={`relative min-w-0 border-l border-white/[0.06] bg-void/30 backdrop-blur-sm ${
            pane !== "viewer" || mobileView === "viewer" ? "flex" : "hidden md:flex"
          } flex-col h-full`}
        >
          <AnimatePresence mode="wait" initial={false}>
            {pane === "compose" ? (
              <ComposeView
                ref={composeRef}
                key={draftEdit ? `draft-${draftEdit.draftId}` : "compose"}
                onClose={closePane}
                onSent={() => {
                  if (mailbox.folder === "sent") mailbox.refresh()
                  if (mailbox.folder === "drafts") mailbox.refresh()
                }}
                initialTo={draftEdit?.to ?? ""}
                initialSubject={draftEdit?.subject ?? ""}
                initialBody={draftEdit?.body ?? ""}
                initialCc={draftEdit?.cc}
                initialBcc={draftEdit?.bcc}
                initialAttachments={draftEdit?.attachments}
                draftId={draftEdit?.draftId || undefined}
              />
            ) : pane === "settings" ? (
              <SettingsView
                key="settings"
                onClose={closePane}
                onLogout={async () => {
                  await logout()
                  router.replace("/auth/login")
                }}
                onProfileUpdate={(data) => {
                  setAvatarUrl(data.avatar_url)
                  setNickname(data.nickname)
                }}
              />
            ) : selected ? (
              <motion.div
                key={selected.id}
                initial={reduce ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                className="h-full overflow-y-auto"
              >
                <MailViewer
                  email={selected}
                  onStar={(id) => toggleStar(id, selected.starred)}
                  onBack={() => setMobileView("list")}
                  onReply={(em) => reply(em, false)}
                  onReplyAll={(em) => reply(em, true)}
                  onForward={(em) => {
                    setDraftEdit({ draftId: "", to: "", subject: `Fwd: ${em.subject}`, body: em.bodyText || "" })
                    setPane("compose")
                    setMobileView("viewer")
                  }}
                  onArchive={(id) => { void moveWithUndo(id, "archive") }}
                  onDelete={(id) => { void moveWithUndo(id, "trash") }}
                  loading={detailLoading}
                  loadError={detailError}
                />
              </motion.div>
            ) : (
              <EmptyPane key="empty" folder={mailbox.folder} loading={mailbox.loading} />
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Undo toast —— 撤销窗口期内固定于底部，读屏用户通过 role=status 获知 */}
      <AnimatePresence>
        {undoState && (
          <motion.div
            key={undoState.key}
            role="status"
            initial={reduce ? false : { opacity: 0, y: 16, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, y: 8, x: "-50%", transition: { duration: 0.15 } }}
            transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
            className="fixed bottom-20 md:bottom-8 left-1/2 z-[80] glass-strong rounded-full pl-5 pr-2 py-2 flex items-center gap-4 card-noise max-w-[calc(100vw-2rem)]"
          >
            <span className="text-[12.5px] text-bone/75 font-light truncate">{undoState.message}</span>
            {undoState.restoreKind ? (
              <button
                onClick={() => { void performUndo() }}
                className="flex-shrink-0 h-8 px-4 rounded-full bg-bone text-void text-[12px] font-medium tracking-wide transition-transform duration-150 ease-out active:scale-[0.97]"
              >
                撤销
              </button>
            ) : (
              <button
                onClick={() => setUndoState(null)}
                aria-label="关闭提示"
                className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-bone/40 hover:text-bone transition-colors duration-200"
              >
                <X size={11} weight="bold" />
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden flex-shrink-0 h-16 bg-void/60 backdrop-blur-xl border-t border-white/[0.06] flex items-center justify-around px-2" aria-label="底部导航">
        <MobileNavButton
          active={pane === "viewer" && mobileView === "list"}
          onClick={() => navigate(closePane)}
          icon={
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />
            </svg>
          }
          label="列表"
        />
        <MobileNavButton
          active={pane === "viewer" && mobileView === "viewer" && !!selectedId}
          onClick={() => selectedId && navigate(() => { closePane(); setMobileView("viewer") })}
          icon={
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 4h16v16H4z" />
              <path d="M4 8h16" />
            </svg>
          }
          label="阅读"
          disabled={!selected}
        />
        <MobileNavButton
          active={pane === "compose"}
          onClick={toggleCompose}
          icon={
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          }
          label="写信"
        />
        <MobileNavButton
          active={false}
          onClick={() => setMobileSidebarOpen(true)}
          icon={
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 12h18M3 6h18M3 18h18" />
            </svg>
          }
          label="菜单"
        />
      </nav>
    </div>
  )
}

function MobileNavButton({
  active,
  onClick,
  icon,
  label,
  disabled,
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  label: string
  disabled?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={`flex flex-col items-center justify-center gap-0.5 min-w-[44px] min-h-[44px] w-16 h-full transition-colors duration-300 ${
        active ? "text-starlight" : "text-bone/50"
      } ${disabled ? "opacity-30 cursor-not-allowed" : ""}`}
    >
      {icon}
      <span className="text-[10px] font-medium">{label}</span>
    </button>
  )
}

function MailGate() {
  return (
    <div className="h-full flex items-center justify-center text-bone/50 text-[13px]">
      <span className="inline-flex items-center gap-2">
        <ArrowsClockwise size={13} weight="light" className="animate-spin text-starlight" />
        <span>回到信箱 …</span>
      </span>
    </div>
  )
}

/**
 * 撤销恢复目标：把当前视图文件夹映射回 move API 支持的 kind。
 * - starred 是 inbox 的前端过滤视图 → 移回 inbox
 * - sent/drafts 来源的邮件 API 无法移回 → 返回 null（toast 不显示撤销按钮）
 */
function toRestoreKind(folder: FolderId): MoveKind | null {
  switch (folder) {
    case "inbox":
    case "starred":
      return "inbox"
    case "junk":
      return "junk"
    case "archive":
    case "trash":
      return folder
    default:
      return null
  }
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text
}

function EmptyPane({ folder, loading }: { folder: FolderId; loading: boolean }) {
  const reduce = useReducedMotion()
  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center px-10 text-center">
        <ArrowsClockwise size={18} weight="light" className="text-starlight animate-spin mb-4" />
        <div className="text-display italic font-light text-bone/70 text-lg">取信中</div>
      </div>
    )
  }
  return (
    <motion.div
      key={folder}
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.6 }}
      className="h-full flex flex-col items-center justify-center px-10 text-center"
    >
      <div className="relative w-16 h-16 mb-7 flex items-center justify-center">
        <span className="absolute inset-0 rounded-full bg-starlight/10 blur-xl" />
        <span className="absolute inset-2 rounded-full border border-white/10" />
        <span className="absolute inset-5 rounded-full border border-starlight/30" />
        <span className="relative w-1.5 h-1.5 rounded-full bg-starlight" />
      </div>
      <div className="text-display italic font-light text-2xl text-bone/85 mb-3">
        这里暂时空着。
      </div>
      <p className="text-bone/50 text-[13.5px] leading-[1.7] max-w-[28ch]">
        归档或删除的邮件会在此停留。
        <br />
        夜，是耐心的。
      </p>
    </motion.div>
  )
}
