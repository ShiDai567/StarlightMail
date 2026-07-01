"use client"

import { useState } from "react"
import { motion, AnimatePresence } from "motion/react"
import {
  Archive,
  PencilSimpleLine,
  PaperPlaneTilt,
  Star,
  Trash,
  File,
  PenNib,
  X,
  ShieldSlash,
} from "@phosphor-icons/react"
import type { FolderId, LabelId } from "../data"
import { labels } from "../data"
import type { MailFolder, FolderKind } from "@/lib/mailApi"
import { folderKindLabel } from "@/lib/mailApi"

interface Props {
  folder: FolderId
  activeLabel: LabelId | null
  counts: { inbox: number; starred: number; drafts: number; junk: number; trash: number; archive: number; sent: number }
  folders: MailFolder[]
  onFolder: (id: FolderId) => void
  onLabel: (id: LabelId | null) => void
  onCompose: () => void
  composing: boolean
  mobileOpen?: boolean
  onMobileOpenChange?: (v: boolean) => void
}

const folderIconMap: Record<FolderKind, typeof File> = {
  inbox: File,
  sent: PaperPlaneTilt,
  drafts: PencilSimpleLine,
  junk: ShieldSlash,
  trash: Trash,
  archive: Archive,
  custom: File,
}

export function MailSidebar({
  folder,
  activeLabel,
  counts,
  folders,
  onFolder,
  onLabel,
  onCompose,
  composing,
  mobileOpen: externalMobileOpen,
  onMobileOpenChange,
}: Props) {
  const [internalMobileOpen, setInternalMobileOpen] = useState(false)
  const mobileOpen = externalMobileOpen ?? internalMobileOpen
  const setMobileOpen = onMobileOpenChange ?? setInternalMobileOpen

  const labelCounts = labelsList.map((id) => ({
    id,
    n: 0,
  }))

  const totalEmails = folders.reduce((sum, f) => sum + f.total_count, 0)

  // 真实 folders + 几个固定入口
  const realFolderEntries: { id: FolderId; name: string; kind: FolderKind; Icon: typeof File; unread: number; total: number }[] = [
    ...folders.map((f) => ({
      id: f.kind as FolderId,
      name: f.name || folderKindLabel[f.kind],
      kind: f.kind,
      Icon: folderIconMap[f.kind] ?? File,
      unread: f.unread_count,
      total: f.total_count,
    })),
  ]

  // 固定把 starred 排到最前
  const orderedEntries = [
    {
      id: "starred" as FolderId,
      name: "已加星标",
      kind: "starred" as never,
      Icon: Star,
      unread: counts.starred,
      total: 0,
    },
    ...realFolderEntries,
  ]

  const sidebarProps = {
    folder,
    activeLabel,
    counts,
    folders,
    orderedEntries,
    labelCounts,
    totalEmails,
    onFolder,
    onLabel,
    onCompose,
    composing,
  }

  return (
    <>
      <div className="md:hidden absolute top-4 left-4 z-50">
        <button
          onClick={() => setMobileOpen(true)}
          aria-label="打开侧边栏"
          className="w-10 h-10 rounded-full border border-white/[0.06] bg-white/[0.02] text-bone/60 flex items-center justify-center"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 12h18M3 6h18M3 18h18"/>
          </svg>
        </button>
      </div>

      <div className="hidden md:block h-full">
        <SidebarPanel {...sidebarProps} />
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-40 bg-black/50 md:hidden"
            />
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed top-0 left-0 bottom-0 z-50 w-[280px] md:hidden"
            >
              <div className="absolute top-4 right-4 z-10">
                <button
                  onClick={() => setMobileOpen(false)}
                  aria-label="关闭侧边栏"
                  className="w-8 h-8 rounded-full border border-white/[0.06] bg-white/[0.02] text-bone/60 flex items-center justify-center"
                >
                  <X size={14} weight="bold" />
                </button>
              </div>
              <SidebarPanel {...sidebarProps} />
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  )
}

const labelsList: LabelId[] = ["cosmology", "astrometry", "optics", "field-notes", "club"]

interface PanelProps {
  folder: FolderId
  activeLabel: LabelId | null
  counts: { inbox: number; starred: number; drafts: number; junk: number; trash: number; archive: number; sent: number }
  folders: MailFolder[]
  orderedEntries: { id: FolderId; name: string; kind: FolderKind; Icon: typeof File; unread: number; total: number }[]
  labelCounts: { id: LabelId; n: number }[]
  totalEmails: number
  onFolder: (id: FolderId) => void
  onLabel: (id: LabelId | null) => void
  onCompose: () => void
  composing: boolean
}

function SidebarPanel({
  folder,
  activeLabel,
  counts,
  folders,
  orderedEntries,
  labelCounts,
  totalEmails,
  onFolder,
  onLabel,
  onCompose,
  composing,
}: PanelProps) {
  return (
    <aside className="relative h-full flex flex-col border-r border-white/[0.06] bg-void/30 backdrop-blur-sm w-full">
      <div className="p-5 md:p-6">
        <motion.button
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          onClick={onCompose}
          aria-pressed={composing}
          className={`group relative w-full inline-flex items-center justify-center gap-2.5 h-11 rounded-full text-[13px] font-medium tracking-wide overflow-hidden transition-all duration-500 hover:scale-[1.01] active:scale-[0.99] border ${
            composing
              ? "bg-starlight text-void border-starlight"
              : "bg-bone text-void border-transparent"
          }`}
        >
          <PenNib size={14} weight="light" className="relative z-10" />
          <span className="relative z-10">{composing ? "正在书写" : "新邮件"}</span>
          <span
            className={`absolute inset-0 bg-starlight transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              composing
                ? "translate-y-0"
                : "translate-y-full group-hover:translate-y-0"
            }`}
          />
        </motion.button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-6 space-y-7">
        <div>
          <div className="px-3 mb-3 text-mono-cosmic text-bone/30">邮箱</div>
          <ul className="space-y-0.5">
            {orderedEntries.map((f) => {
              const isActive = folder === f.id && !activeLabel
              const count =
                f.id === "inbox"
                  ? counts.inbox
                  : f.id === "starred"
                  ? counts.starred
                  : f.id === "drafts"
                  ? counts.drafts
                  : f.id === "junk"
                  ? counts.junk
                  : f.id === "trash"
                  ? counts.trash
                  : f.id === "archive"
                  ? counts.archive
                  : f.id === "sent"
                  ? counts.sent
                  : f.unread
              return (
                <li key={String(f.id)}>
                  <button
                    onClick={() => onFolder(f.id)}
                    aria-current={isActive ? "page" : undefined}
                    className={`group relative w-full flex items-center gap-3 h-10 md:h-9 px-3 rounded-lg text-[13px] transition-all duration-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-starlight/50 focus-visible:ring-offset-1 focus-visible:ring-offset-void ${
                      isActive
                        ? "bg-white/[0.05] text-bone border border-white/[0.08]"
                        : "text-bone/60 hover:text-bone hover:bg-white/[0.03] border border-transparent"
                    }`}
                  >
                    <f.Icon
                      size={15}
                      weight="light"
                      className={`transition-colors duration-500 ${
                        isActive ? "text-starlight" : "text-bone/45 group-hover:text-bone/70"
                      }`}
                    />
                    <span
                      className={`flex-1 text-left tracking-wide ${
                        isActive ? "font-medium" : "font-light"
                      }`}
                    >
                      {f.name}
                    </span>
                    {count !== null && count > 0 && (
                      <span
                        className={`text-mono-cosmic text-[10px] ${
                          isActive ? "text-starlight/80" : "text-bone/35"
                        }`}
                      >
                        {String(count).padStart(2, "0")}
                      </span>
                    )}
                    {isActive && (
                      <motion.span
                        layoutId="folder-pill"
                        className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-4 rounded-full bg-starlight"
                        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                      />
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>

        <div>
          <div className="px-3 mb-3 text-mono-cosmic text-bone/30 flex items-center justify-between">
            <span>标签</span>
            <button
              className="text-bone/40 hover:text-starlight transition-colors duration-500 cursor-not-allowed"
              title="标签功能即将上线"
              disabled
              aria-label="新建标签（即将上线）"
            >
              +
            </button>
          </div>
          <ul className="space-y-0.5">
            {labelCounts.map(({ id, n }) => {
              const isActive = activeLabel === id
              const meta = labels[id]
              return (
                <li key={id}>
                  <button
                    onClick={() => onLabel(isActive ? null : id)}
                    className={`group relative w-full flex items-center gap-3 h-10 md:h-9 px-3 rounded-lg text-[13px] transition-all duration-500 ${
                      isActive
                        ? "bg-white/[0.05] text-bone border border-white/[0.08]"
                        : "text-bone/60 hover:text-bone hover:bg-white/[0.03] border border-transparent"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${meta.tone} ${
                        isActive ? "" : "opacity-60"
                      }`}
                    />
                    <span className="flex-1 text-left tracking-wide font-light">
                      {meta.name}
                    </span>
                    {n > 0 && (
                      <span
                        className={`text-mono-cosmic text-[10px] ${
                          isActive ? "text-bone/55" : "text-bone/30"
                        }`}
                      >
                        {String(n).padStart(2, "0")}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      </nav>

      <div className="p-5 border-t border-white/[0.04]">
        <div className="flex items-center justify-between text-mono-cosmic text-bone/35 mb-2">
          <span>存储</span>
          <span>{totalEmails} 封邮件</span>
        </div>
        <div className="h-0.5 rounded-full bg-white/[0.05] overflow-hidden" />
      </div>
    </aside>
  )
}
