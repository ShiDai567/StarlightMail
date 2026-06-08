"use client"

import { useMemo, useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { emails as allEmails, type Email, type FolderId, type LabelId } from "../data"
import { MailTopbar } from "./MailTopbar"
import { MailSidebar } from "./MailSidebar"
import { MailList } from "./MailList"
import { MailViewer } from "./MailViewer"
import { ComposeView } from "./ComposeView"

type RightPane = "viewer" | "compose"
type MobileView = "list" | "viewer"

export function Mailbox() {
  const reduce = useReducedMotion()
  const [folder, setFolder] = useState<FolderId>("inbox")
  const [activeLabel, setActiveLabel] = useState<LabelId | null>(null)
  const [filter, setFilter] = useState<"all" | "unread" | "starred">("all")
  const [query, setQuery] = useState("")
  const [selectedId, setSelectedId] = useState<string>("m-001")
  const [pane, setPane] = useState<RightPane>("viewer")
  const [emails, setEmails] = useState<Email[]>(allEmails)
  const [mobileView, setMobileView] = useState<MobileView>("list")

  const counts: { inbox: number; starred: number; drafts: number } = useMemo(() => {
    const c = { inbox: 0, starred: 0, drafts: 0 }
    for (const e of emails) {
      if (e.unread && e.folder === "inbox") c.inbox++
      if (e.starred) c.starred++
      if (e.folder === "drafts") c.drafts++
    }
    return c
  }, [emails])

  const visible = useMemo(() => {
    let list = emails

    if (folder === "starred") {
      list = list.filter((e) => e.starred)
    } else if (folder === "archive") {
      list = list.filter((e) => e.folder === "archive")
    } else if (folder === "trash") {
      list = list.filter((e) => e.folder === "trash")
    } else if (folder === "sent") {
      list = list.filter((e) => e.folder === "sent")
    } else if (folder === "drafts") {
      list = list.filter((e) => e.folder === "drafts")
    } else {
      list = list.filter((e) => e.folder === "inbox")
    }

    if (activeLabel) {
      list = list.filter((e) => e.labels.includes(activeLabel))
    }

    if (filter === "unread") list = list.filter((e) => e.unread)
    if (filter === "starred") list = list.filter((e) => e.starred)

    if (query.trim()) {
      const q = query.toLowerCase()
      list = list.filter(
        (e) =>
          e.subject.toLowerCase().includes(q) ||
          e.from.name.toLowerCase().includes(q) ||
          e.preview.toLowerCase().includes(q) ||
          e.body.some((p) => p.toLowerCase().includes(q)),
      )
    }

    return list
  }, [emails, folder, activeLabel, filter, query])

  const selected = useMemo(
    () => visible.find((e) => e.id === selectedId) ?? emails.find((e) => e.id === selectedId) ?? null,
    [visible, selectedId, emails],
  )

  const markRead = (id: string) => {
    setEmails((prev) => prev.map((e) => (e.id === id ? { ...e, unread: false } : e)))
  }

  const toggleStar = (id: string) => {
    setEmails((prev) => prev.map((e) => (e.id === id ? { ...e, starred: !e.starred } : e)))
  }

  const onSelect = (id: string) => {
    setSelectedId(id)
    markRead(id)
    setPane("viewer")
    setMobileView("viewer")
  }

  const switchFolder = (next: FolderId) => {
    setFolder(next)
    setActiveLabel(null)
    setFilter("all")
    setMobileView("list")
  }

  const switchLabel = (id: LabelId | null) => {
    setActiveLabel(id)
    if (id) setFolder("inbox")
    setMobileView("list")
  }

  const toggleCompose = () => {
    setPane((p) => (p === "compose" ? "viewer" : "compose"))
  }

  return (
    <div className="relative z-10 h-screen flex flex-col text-bone overflow-hidden">
      <MailTopbar
        query={query}
        onQuery={setQuery}
        onCompose={toggleCompose}
        composing={pane === "compose"}
      />

      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[260px_350px_1fr] xl:grid-cols-[280px_400px_1fr] 2xl:grid-cols-[280px_440px_1fr]" style={{ gridTemplateRows: "minmax(0, 1fr)" }}>
        <div className="hidden md:block">
          <MailSidebar
            folder={folder}
            activeLabel={activeLabel}
            counts={counts}
            emails={emails}
            onFolder={switchFolder}
            onLabel={switchLabel}
            onCompose={toggleCompose}
            composing={pane === "compose"}
          />
        </div>

        <div className={`${mobileView === "list" ? "flex" : "hidden md:flex"} flex-col h-full`}>
          <MailList
            items={visible}
            selectedId={selectedId}
            filter={filter}
            onFilter={setFilter}
            onSelect={onSelect}
            onStar={toggleStar}
            folder={folder}
            activeLabel={activeLabel}
          />
        </div>

        <div className={`relative min-w-0 border-l border-white/[0.06] bg-void/30 backdrop-blur-sm ${mobileView === "viewer" ? "flex" : "hidden md:flex"} flex-col h-full`}>
          <AnimatePresence mode="wait" initial={false}>
            {pane === "compose" ? (
              <ComposeView key="compose" onClose={() => setPane("viewer")} />
            ) : selected ? (
              <motion.div
                key={selected.id}
                initial={reduce ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                className="h-full overflow-y-auto"
              >
                <MailViewer email={selected} onStar={toggleStar} onBack={() => setMobileView("list")} />
              </motion.div>
            ) : (
              <EmptyPane key="empty" folder={folder} />
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Mobile Bottom Navigation */}
      <div className="md:hidden flex-shrink-0 h-14 bg-void/60 backdrop-blur-xl border-t border-white/[0.06] flex items-center justify-around px-2">
        <MobileNavButton active={mobileView === "list"} onClick={() => setMobileView("list")} icon={<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/></svg>} label="列表" />
        <MobileNavButton active={mobileView === "viewer" && !!selectedId} onClick={() => selectedId && setMobileView("viewer")} icon={<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16v16H4z"/><path d="M4 8h16"/></svg>} label="阅读" disabled={!selected} />
        <MobileNavButton active={false} onClick={toggleCompose} icon={<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14"/></svg>} label="写信" />
        <MobileNavButton active={false} onClick={() => {}} icon={<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12h18M3 6h18M3 18h18"/></svg>} label="菜单" />
      </div>
    </div>
  )
}

function MobileNavButton({ active, onClick, icon, label, disabled }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; disabled?: boolean }) {
  return (
    <button 
      onClick={onClick} 
      disabled={disabled} 
      className={`flex flex-col items-center justify-center gap-0.5 w-16 h-full transition-colors duration-300 ${active ? "text-starlight" : "text-bone/50"} ${disabled ? "opacity-30 cursor-not-allowed" : ""}`}
    >
      {icon}
      <span className="text-[10px] font-medium">{label}</span>
    </button>
  )
}

function EmptyPane({ folder }: { folder: FolderId }) {
  const reduce = useReducedMotion()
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
