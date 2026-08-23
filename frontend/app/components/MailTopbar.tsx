"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { MagnifyingGlass, Bell, PenNib, ArrowsClockwise, X } from "@phosphor-icons/react"
import { mediaUrl } from "@/lib/api"

interface Props {
  query: string
  onQuery: (v: string) => void
  onCompose: () => void
  composing: boolean
  onSync?: () => void
  syncing?: boolean
  onSettings?: () => void
  avatarUrl?: string
  nickname?: string
  hasNotifications?: boolean
}

export function MailTopbar({ query, onQuery, onCompose, composing, onSync, syncing, onSettings, avatarUrl, nickname, hasNotifications }: Props) {
  const reduce = useReducedMotion()
  const searchRef = useRef<HTMLInputElement>(null)
  const notifRef = useRef<HTMLDivElement>(null)
  const [notifOpen, setNotifOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // 通知弹层：点击外部 / Esc 关闭（与登录页域名下拉同一套交互契约）
  useEffect(() => {
    if (!notifOpen) return
    const onClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false)
      }
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNotifOpen(false)
    }
    document.addEventListener("mousedown", onClick)
    document.addEventListener("keydown", onEsc)
    return () => {
      document.removeEventListener("mousedown", onClick)
      document.removeEventListener("keydown", onEsc)
    }
  }, [notifOpen])
  return (
    <motion.header
      initial={reduce ? false : { y: -16, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
      className="relative z-10 h-14 md:h-[68px] flex-shrink-0 backdrop-blur-xl bg-void/50 border-b border-white/[0.06]"
    >
      <div className="h-full px-4 md:px-8 flex items-center gap-4 md:gap-6">
        {/* Wordmark */}
        <Link href="/" className="flex items-center gap-2.5 group">
          <span className="relative w-6 h-6 flex items-center justify-center">
            <span className="absolute inset-0 rounded-full bg-starlight/20 blur-md group-hover:bg-starlight/40 transition-all duration-700" />
            <svg viewBox="0 0 24 24" className="relative w-4 h-4 text-starlight" aria-label="StarlightMail 星标">
              <path
                d="M12 2 L13.5 9 L20 10.5 L13.5 12 L12 19 L10.5 12 L4 10.5 L10.5 9 Z"
                fill="currentColor"
                opacity="0.9"
              />
            </svg>
          </span>
          <span className="text-display text-lg text-bone tracking-tight hidden md:block">StarlightMail</span>
        </Link>

        {/* Search */}
        <div className="flex-1 max-w-[640px] mx-auto">
          <div className="group relative h-10 rounded-full border border-white/[0.08] bg-white/[0.02] focus-within:border-starlight/30 focus-within:bg-white/[0.04] transition-all duration-500">
            <MagnifyingGlass
              size={14}
              weight="light"
              className="absolute left-4 top-1/2 -translate-y-1/2 text-bone/40 group-focus-within:text-starlight transition-colors duration-500"
            />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder="搜索档案..."
              className="w-full h-full pl-11 pr-10 md:pr-24 bg-transparent text-[13.5px] text-bone placeholder:text-bone/30 focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => {
                  onQuery("")
                  searchRef.current?.focus()
                }}
                aria-label="清空搜索"
                className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center text-bone/40 hover:text-bone hover:bg-white/[0.06] transition-colors duration-200"
              >
                <X size={11} weight="bold" />
              </button>
            ) : (
              <span className="hidden md:flex absolute right-3 top-1/2 -translate-y-1/2 items-center gap-1.5 text-mono-cosmic text-bone/30">
                <kbd className="px-1.5 py-0.5 rounded border border-white/10 bg-white/[0.02]">⌘</kbd>
                <kbd className="px-1.5 py-0.5 rounded border border-white/10 bg-white/[0.02]">K</kbd>
              </span>
            )}
          </div>
        </div>

        {/* Right cluster */}
        <div className="flex items-center gap-1.5">
          {onSync && (
            <button
              onClick={onSync}
              disabled={syncing}
              aria-label="同步"
              className="w-9 h-9 rounded-full border border-white/[0.06] bg-white/[0.02] text-bone/60 hover:text-bone hover:border-white/[0.16] hover:bg-white/[0.04] transition-[color,border-color,background-color] duration-300 flex items-center justify-center disabled:opacity-50"
            >
              <ArrowsClockwise
                size={15}
                weight="light"
                className={syncing ? "animate-spin" : ""}
              />
            </button>
          )}

          <button
            onClick={onCompose}
            aria-pressed={composing}
            className={`group relative inline-flex items-center gap-2 h-9 px-4 rounded-full text-[12.5px] font-medium tracking-wide overflow-hidden transition-[transform,background-color,border-color] duration-200 ease-out active:scale-[0.97] active:duration-100 hover:scale-[1.02] ${
              composing
                ? "bg-starlight text-void border border-starlight"
                : "bg-bone text-void border border-transparent hover:scale-[1.02]"
            }`}
          >
            <PenNib size={13} weight="light" className="relative z-10" />
            <span className="relative z-10 hidden md:inline">写信</span>
            <span
              className={`absolute inset-0 bg-starlight transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                composing ? "translate-y-0" : "translate-y-full group-hover:translate-y-0"
              }`}
            />
          </button>

          <div className="hidden md:block relative" ref={notifRef}>
            <IconButton
              aria-label="通知"
              aria-haspopup="true"
              aria-expanded={notifOpen}
              onClick={() => setNotifOpen((v) => !v)}
            >
              <Bell size={15} weight="light" />
              {hasNotifications && (
                <span className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)]" />
              )}
            </IconButton>
            <AnimatePresence>
              {notifOpen && (
                <motion.div
                  initial={reduce ? false : { opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.12 } }}
                  transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                  style={{ transformOrigin: "top right" }}
                  className="absolute right-0 top-full mt-2 w-72 glass-strong rounded-xl p-4 card-noise z-50"
                >
                  <div className="text-mono-cosmic text-bone/40 mb-2">通知</div>
                  <p className="text-bone/50 text-[13px] font-light leading-[1.7]">暂无新通知</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <Avatar onClick={onSettings} avatarUrl={avatarUrl} nickname={nickname} />
        </div>
      </div>
    </motion.header>
  )
}

function IconButton({
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      className="relative w-9 h-9 rounded-full border border-white/[0.06] bg-white/[0.02] text-bone/60 hover:text-bone hover:border-white/[0.16] hover:bg-white/[0.04] transition-[color,border-color,background-color] duration-300 flex items-center justify-center"
    >
      {children}
    </button>
  )
}

function Avatar({ onClick, avatarUrl, nickname }: { onClick?: () => void; avatarUrl?: string; nickname?: string }) {
  const initials = (() => {
    const name = nickname || "?"
    const cleaned = name.replace(/[「」『』《》（）()<>"']/g, "").trim()
    if (!cleaned) return "?"
    if (/[一-龥]/.test(cleaned)) {
      return (cleaned[0] + (cleaned.length > 1 ? cleaned[cleaned.length - 1] : "")).toUpperCase()
    }
    const parts = cleaned.split(/\s+/).filter(Boolean)
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  })()

  return (
    <button onClick={onClick} className="ml-0 md:ml-2 relative w-9 h-9 rounded-full overflow-hidden border border-starlight/30 group">
      {avatarUrl ? (
        <img
          src={mediaUrl(avatarUrl)}
          alt="头像"
          className="w-full h-full object-cover"
        />
      ) : (
        <>
          <span
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(135deg, #1a1428 0%, #0F0F22 50%, #0A0A1A 100%)",
            }}
          />
          <span className="absolute inset-0 flex items-center justify-center text-display italic font-light text-bone/80 text-[13px]">
            {initials}
          </span>
        </>
      )}
      <span className="absolute inset-0 border border-transparent group-hover:border-starlight/50 rounded-full transition-colors duration-500" />
    </button>
  )
}
