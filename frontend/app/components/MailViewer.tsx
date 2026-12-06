"use client"

import { useEffect, useMemo, useRef, useState, useCallback } from "react"
import DOMPurify from "dompurify"
import { motion } from "motion/react"
import {
  Star,
  PaperPlaneTilt,
  ArrowBendUpLeft,
  ArrowBendDownRight,
  Archive,
  Trash,
  Printer,
  Paperclip,
  DownloadSimple,
  ArrowLeft,
  ArrowsClockwise,
  Code,
  TextT,
} from "@phosphor-icons/react"
import type { Email } from "../data"
import { labels } from "../data"
import { mailApi } from "@/lib/mailApi"

interface Props {
  email: Email
  onStar: (id: string) => void
  onBack?: () => void
  onReply?: (email: Email) => void
  onReplyAll?: (email: Email) => void
  onForward?: (email: Email) => void
  onArchive?: (id: string) => void
  onDelete?: (id: string) => void
  loading?: boolean
  loadError?: string | null
}

type BodyMode = "html" | "text"

export function MailViewer({ email, onStar, onBack, onReply, onReplyAll, onForward, onArchive, onDelete, loading, loadError }: Props) {
  // 默认 HTML；若没有 HTML，则自动退化为 text
  const initialMode: BodyMode = email.bodyHtml && hasHtmlContent(email.bodyHtml) ? "html" : "text"
  const [mode, setMode] = useState<BodyMode>(initialMode)

  // 切换邮件时重置模式
  useEffect(() => {
    setMode(initialMode)
  }, [email.id, initialMode])

  const sanitizedHtml = useMemo(() => {
    if (!email.bodyHtml || !hasHtmlContent(email.bodyHtml)) return ""
    return DOMPurify.sanitize(email.bodyHtml, {
      USE_PROFILES: { html: true },
      ADD_ATTR: ["target", "rel"],
      ADD_TAGS: ["style"],
    })
  }, [email.bodyHtml])

  const hasHtml = sanitizedHtml.length > 0
  const hasText = !!(email.bodyText && email.bodyText.trim().length > 0) || (email.body && email.body.length > 0)
  // 用于禁用切换按钮：检查后端原始数据是否存在且有效
  const rawHasHtml = !!(email.bodyHtml && email.bodyHtml.trim().length > 0 && hasHtmlContent(email.bodyHtml))
  const rawHasText = !!(email.bodyText && email.bodyText.trim().length > 0)

  return (
    <div className="px-5 md:px-12 lg:px-16 py-6 md:py-12 max-w-[820px] mx-auto">
      {/* Top toolbar */}
      <div className="flex items-center justify-between mb-6 md:mb-8">
        <div className="flex items-center gap-1">
          {onBack && (
            <button
              onClick={onBack}
              className="md:hidden w-9 h-9 rounded-full border border-transparent hover:border-white/[0.08] hover:bg-white/[0.02] text-bone/50 hover:text-bone flex items-center justify-center transition-all duration-500 mr-1"
              aria-label="返回列表"
            >
              <ArrowLeft size={16} weight="light" />
            </button>
          )}
          <ToolbarButton Icon={ArrowBendUpLeft} label="回复" onClick={() => onReply?.(email)} />
          <ToolbarButton Icon={ArrowBendDownRight} label="全部回复" onClick={() => onReplyAll?.(email)} />
          <ToolbarButton Icon={PaperPlaneTilt} label="转发" onClick={() => onForward?.(email)} />
          <span className="hidden md:block w-px h-4 bg-white/10 mx-2" />
          <ToolbarButton Icon={Archive} label="归档" onClick={() => onArchive?.(email.id)} />
          <ToolbarButton Icon={Trash} label="删除" onClick={() => onDelete?.(email.id)} />
          <ToolbarButton Icon={Printer} label="打印" onClick={() => window.print()} />
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onStar(email.id)}
            className={`w-9 h-9 rounded-full border border-white/[0.06] bg-white/[0.02] flex items-center justify-center transition-[color,border-color,background-color] duration-300 hover:bg-white/[0.05] active:scale-90 ${
              email.starred
                ? "text-starlight border-starlight/30"
                : "text-bone/40 hover:text-bone"
            }`}
            aria-label="加星标"
            aria-pressed={email.starred}
          >
            <motion.span
              key={email.starred ? "starred" : "plain"}
              initial={email.starred ? { scale: 0.5, opacity: 0.4 } : false}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 500, damping: 16 }}
              className="inline-flex"
            >
              <Star size={14} weight={email.starred ? "fill" : "light"} />
            </motion.span>
          </button>
        </div>
      </div>

      {/* Subject */}
      <motion.h1
        key={`s-${email.id}`}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="text-display text-[clamp(1.5rem,3.6vw,2.625rem)] leading-[1.15] tracking-[-0.025em] text-bone mb-6 md:mb-8"
      >
        {email.subject}
      </motion.h1>

      {/* Sender block */}
      <div className="flex items-start gap-3 md:gap-4 mb-6 md:mb-8">
        <div className="relative flex-shrink-0 w-10 h-10 md:w-12 md:h-12 rounded-full overflow-hidden border border-white/[0.08]">
          <span
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(135deg, #1a1428 0%, #0F0F22 50%, #0A0A1A 100%)",
            }}
          />
          <span className="absolute inset-0 flex items-center justify-center text-display italic font-light text-bone text-[13px] md:text-[15px]">
            {email.from.initials}
          </span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex flex-col md:flex-row md:items-baseline justify-between gap-1 md:gap-3">
            <div className="min-w-0">
              <div className="text-display italic font-light text-bone text-[0.9375rem] md:text-[1.0625rem] leading-tight">
                {email.from.name}
              </div>
              {email.from.email && (
                <div className="text-mono-cosmic text-bone/35 mt-0.5 text-[12px] md:text-[13px]">
                  {email.from.email}
                </div>
              )}
            </div>
            <div className="text-mono-cosmic text-bone/35 text-right text-[12px] md:text-[13px]">
              {email.date}
            </div>
          </div>
          {email.to && (
            <div className="mt-2 text-[11px] md:text-[12.5px] text-bone/45">
              收件人 <span className="text-bone/65">{email.to}</span>
            </div>
          )}
        </div>
      </div>

      <div className="editorial-divider mb-5 md:mb-6" />

      {/* Body mode toggle */}
      {(hasHtml || hasText) && (
        <div className="flex items-center justify-between mb-5">
          <div className="inline-flex items-center rounded-full border border-white/[0.08] bg-white/[0.02] p-0.5">
            <ModeButton
              active={mode === "html"}
              disabled={!rawHasHtml}
              onClick={() => setMode("html")}
              icon={<Code size={12} weight={mode === "html" ? "bold" : "light"} />}
              label="HTML"
            />
            <ModeButton
              active={mode === "text"}
              disabled={!rawHasText}
              onClick={() => setMode("text")}
              icon={<TextT size={12} weight={mode === "text" ? "bold" : "light"} />}
              label="纯文本"
            />
          </div>
          {mode === "html" && hasHtml && (
            <span className="text-mono-cosmic text-bone/30 hidden md:inline">
              已净化渲染
            </span>
          )}
        </div>
      )}

      {/* Body */}
      {loadError ? (
        <div role="alert" className="rounded-xl border border-starlight/25 bg-starlight/[0.04] p-5 text-[13px] text-bone/70 leading-[1.7] font-light">
          {loadError}
        </div>
      ) : !hasHtml && !hasText ? (
        loading ? (
          <div className="space-y-4">
            <div className="h-3.5 w-full bg-white/[0.04] rounded animate-pulse" />
            <div className="h-3.5 w-11/12 bg-white/[0.04] rounded animate-pulse" />
            <div className="h-3.5 w-10/12 bg-white/[0.04] rounded animate-pulse" />
            <div className="flex items-center gap-2 text-mono-cosmic text-bone/35 mt-2">
              <ArrowsClockwise size={11} weight="light" className="animate-spin" />
              <span>正在取信 ……</span>
            </div>
          </div>
        ) : (
          <p className="text-bone/45 text-[13.5px] font-light italic">（此信无正文）</p>
        )
      ) : mode === "html" && hasHtml ? (
        <HtmlBody html={sanitizedHtml} />
      ) : (
        <TextBody paragraphs={email.body} text={email.bodyText} loading={loading} />
      )}

      {/* Embedded card — 仅 mock 数据兼容（后端不返回 .card 字段） */}
      {email.card === "sky-report" && <SkyReportCard />}
      {email.card === "salon-invite" && <SalonInviteCard />}
      {email.card === "expedition" && <ExpeditionCard />}

      {/* Attachments */}
      {email.attachments && email.attachments.length > 0 && (
        <div className="mt-8 md:mt-10">
          <div className="text-mono-cosmic text-bone/30 mb-4 flex items-center gap-2 text-[12px] md:text-[13px]">
            <Paperclip size={11} weight="light" />
            <span>{email.attachments.length} 个附件</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {email.attachments.map((a) => (
              <AttachmentButton key={a.id ?? a.name} emailId={email.id} attachment={a} />
            ))}
          </div>
        </div>
      )}

      {/* Labels */}
      {email.labels.length > 0 && (
        <div className="mt-8 md:mt-10 pt-6 md:pt-8 border-t border-white/[0.06] flex items-center gap-2 flex-wrap">
          <span className="text-mono-cosmic text-bone/30 mr-1">标签</span>
          {email.labels.map((id) => (
            <span
              key={id}
              className="inline-flex items-center gap-1.5 text-[11.5px] px-2.5 py-1 rounded-full border border-white/10 text-bone/70 bg-white/[0.02]"
            >
              <span className={`w-1 h-1 rounded-full ${labels[id].tone}`} />
              {labels[id].name}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function AttachmentButton({ emailId, attachment }: { emailId: string; attachment: NonNullable<Email["attachments"]>[number] }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const download = async () => {
    if (attachment.id == null) return
    setLoading(true)
    setError(null)
    try {
      const url = URL.createObjectURL(await mailApi.getAttachment(Number(emailId), attachment.id))
      const link = document.createElement("a")
      link.href = url
      link.download = attachment.name
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      setError(e instanceof Error ? e.message : "下载失败")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-w-0">
      <button type="button" onClick={download} disabled={loading || attachment.id == null}
        className="group w-full text-left glass rounded-xl p-4 flex items-center gap-3 hover:border-starlight/30 disabled:opacity-60">
        <Paperclip size={15} weight="light" className="shrink-0 text-bone/60" />
        <span className="flex-1 min-w-0">
          <span className="block text-[13px] text-bone truncate">{attachment.name}</span>
          <span className="block text-[11px] text-bone/55">{loading ? "下载中…" : error ? "重试下载" : attachment.size}</span>
        </span>
        <DownloadSimple size={15} weight="light" className="shrink-0 text-bone/60" />
      </button>
      {error && <p role="alert" className="mt-2 text-[12px] text-starlight">{error}</p>}
    </div>
  )
}

// ─── 子组件 ───────────────────────────────────────────────────

function ModeButton({
  active,
  disabled,
  onClick,
  icon,
  label,
}: {
  active: boolean
  disabled?: boolean
  onClick: () => void
  icon: React.ReactNode
  label: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`relative inline-flex items-center gap-1.5 h-7 px-3 rounded-full text-[11.5px] tracking-wide ${
        active
          ? "text-starlight"
          : "text-bone/50 hover:text-bone/80"
      } ${disabled ? "opacity-30 cursor-not-allowed" : ""}`}
    >
      {active && (
        <motion.span
          layoutId="mail-mode-pill"
          className="absolute inset-0 rounded-full bg-starlight/15"
          transition={{ type: "spring", duration: 0.45, bounce: 0.15 }}
        />
      )}
      <span className={`relative z-10 inline-flex items-center gap-1.5 transition-colors duration-300`}>
        {icon}
        <span>{label}</span>
      </span>
    </button>
  )
}

/**
 * HTML 正文渲染（iframe 隔离）。
 * - 用 srcdoc 将邮件 HTML 放入独立 iframe，避免标签冲突和样式泄漏
 * - 自动注入深色主题基础样式，确保邮件在深色背景下可读
 * - 根据内容高度自动调整 iframe 高度
 *
 * 安全说明：sandbox="allow-same-origin" 仅放开父页面读取文档以测量高度，
 * 脚本（allow-scripts）与表单（allow-forms）仍然被禁用——邮件内容无法执行
 * JS，也就无法触碰父页面的 localStorage / Cookie，这是 webmail 的标准做法。
 */
function HtmlBody({ html }: { html: string }) {
  const iframeRef = useRef<HTMLIFrameElement>(null)

  const adjustHeight = useCallback(() => {
    const iframe = iframeRef.current
    if (!iframe) return
    try {
      const doc = iframe.contentDocument
      if (doc && doc.body) {
        const h = Math.max(
          doc.body.scrollHeight,
          doc.documentElement?.scrollHeight ?? 0,
        )
        if (h > 0) {
          // 测量成功：精确自适应高度
          iframe.style.overflow = "hidden"
          iframe.style.height = `${h}px`
          return
        }
      }
    } catch {
      // 沙箱策略导致不可访问时走下方兜底
    }
    // 兜底：给固定可视高度 + 内部滚动，保证内容永远可见而非空白
    iframe.style.height = "480px"
    iframe.style.overflow = "auto"
  }, [])

  useEffect(() => {
    const iframe = iframeRef.current
    if (!iframe) return
    const timer = window.setTimeout(adjustHeight, 50)

    let resizeObserver: ResizeObserver | null = null
    try {
      const doc = iframe.contentDocument
      if (doc && doc.body) {
        resizeObserver = new ResizeObserver(() => adjustHeight())
        resizeObserver.observe(doc.body)
      }
    } catch {}

    return () => {
      window.clearTimeout(timer)
      resizeObserver?.disconnect()
    }
  }, [html, adjustHeight])

  return (
    <iframe
      ref={iframeRef}
      srcDoc={html}
      sandbox="allow-same-origin"
      className="w-full border-0"
      style={{ height: 0, overflow: "hidden" }}
      title="邮件正文"
      onLoad={adjustHeight}
    />
  )
}

function TextBody({
  paragraphs,
  text,
  loading,
}: {
  paragraphs: string[]
  text?: string
  loading?: boolean
}) {
  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-3.5 w-full bg-white/[0.04] rounded animate-pulse" />
        <div className="h-3.5 w-11/12 bg-white/[0.04] rounded animate-pulse" />
        <div className="h-3.5 w-10/12 bg-white/[0.04] rounded animate-pulse" />
        <div className="h-3.5 w-9/12 bg-white/[0.04] rounded animate-pulse" />
        <div className="flex items-center gap-2 text-mono-cosmic text-bone/35 mt-2">
          <ArrowsClockwise size={11} weight="light" className="animate-spin" />
          <span>正在取信 ……</span>
        </div>
      </div>
    )
  }

  const list =
    paragraphs && paragraphs.length > 0
      ? paragraphs
      : (text ?? "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)

  if (list.length === 0) {
    return <p className="text-bone/45 text-[13.5px] font-light italic">（此信无正文）</p>
  }
  return (
    <div className="space-y-4 md:space-y-5">
      {list.map((p, i) => (
        <p
          key={i}
          className="text-bone/80 text-[14px] md:text-[15px] leading-[1.7] md:leading-[1.78] font-light whitespace-pre-wrap"
        >
          {p}
        </p>
      ))}
    </div>
  )
}

function ToolbarButton({
  Icon,
  label,
  disabled,
  onClick,
}: {
  Icon: typeof Star
  label: string
  disabled?: boolean
  onClick?: () => void
}) {
  return (
    <button
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="w-9 h-9 rounded-full border border-transparent hover:border-white/[0.08] hover:bg-white/[0.02] text-bone/50 hover:text-bone flex items-center justify-center transition-[color,border-color,background-color,transform] duration-200 ease-out active:scale-[0.94] disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:border-transparent disabled:hover:bg-transparent disabled:hover:text-bone/50 focus-visible:ring-2 focus-visible:ring-starlight/50 focus-visible:ring-offset-1 focus-visible:ring-offset-void"
    >
      <Icon size={15} weight="light" />
    </button>
  )
}

// ─── 辅助 ─────────────────────────────────────────────────────

function hasHtmlContent(html: string): boolean {
  // 至少包含一个常见的 HTML 标签才算 HTML
  return /<\s*(p|div|br|table|ul|ol|h[1-6]|blockquote|a|img|span|html|body|font|td|tr|th|li|strong|em|b|i|u|pre|code|hr|section|article|header|footer|main)\b/i.test(
    html
  )
}

// ─── 旧版 mock 内嵌卡片（保留兼容 data.ts） ───────────────────

function SkyReportCard() {
  return (
    <div className="mt-8 md:mt-10 glass rounded-2xl p-5 md:p-8 card-noise">
      <div className="flex items-center justify-between mb-6">
        <span className="text-mono-cosmic text-bone/40 text-[12px] md:text-[13px]">今夜 · 莫纳克亚</span>
        <span className="text-mono-cosmic text-starlight/70 flex items-center gap-1.5 text-[12px] md:text-[13px]">
          <span className="w-1.5 h-1.5 rounded-full bg-starlight animate-pulse" />
          实时
        </span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div>
          <div className="text-mono-cosmic text-bone/30 mb-1.5">月相</div>
          <div className="text-display text-2xl text-bone italic font-light">
            残月
          </div>
          <div className="text-[12px] text-bone/50 mt-1">照明率 14.2%</div>
        </div>
        <div className="md:col-span-2 grid grid-cols-2 gap-6">
          <div>
            <div className="text-mono-cosmic text-bone/30 mb-1.5">月落</div>
            <div className="text-display text-xl text-bone">04:12</div>
          </div>
          <div>
            <div className="text-mono-cosmic text-bone/30 mb-1.5">月升</div>
            <div className="text-display text-xl text-bone">22:48</div>
          </div>
        </div>
      </div>
      <div className="editorial-divider my-6" />
      <div>
        <div className="text-mono-cosmic text-bone/30 mb-2">可见</div>
        <div className="flex flex-wrap gap-1.5">
          {["仙女座", "英仙座", "仙后座", "天琴座"].map((c) => (
            <span
              key={c}
              className="text-[11px] px-2.5 py-1 rounded-full border border-white/10 text-bone/70 bg-white/[0.02]"
            >
              {c}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

function SalonInviteCard() {
  return (
    <div className="mt-8 md:mt-10 glass-strong rounded-2xl p-5 md:p-8 relative overflow-hidden">
      <div
        className="absolute inset-0 pointer-events-none opacity-50"
        style={{
          background:
            "radial-gradient(ellipse 80% 60% at 0% 0%, rgba(184, 168, 217, 0.18) 0%, transparent 50%), radial-gradient(ellipse 60% 60% at 100% 100%, rgba(212, 182, 140, 0.12) 0%, transparent 50%)",
        }}
      />
      <div className="relative">
        <div className="text-mono-cosmic text-starlight/70 mb-3 text-[12px] md:text-[13px]">
          会员之约 · 秋分
        </div>
        <h3 className="text-display text-[clamp(1.25rem,2.6vw,2rem)] leading-[1.15] text-bone italic font-light tracking-[-0.015em] mb-5">
          余 88 席。
        </h3>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="group inline-flex items-center gap-2 h-10 px-5 rounded-full bg-bone text-void text-[12.5px] font-medium tracking-wide overflow-hidden transition-transform duration-500 hover:scale-[1.02] active:scale-[0.98]"
          >
            <span className="relative z-10">申请入会</span>
            <span className="absolute inset-0 bg-starlight translate-y-full group-hover:translate-y-0 transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]" />
          </button>
          <button
            type="button"
            className="group inline-flex items-center gap-2 h-10 px-2 text-[12.5px] text-bone/60 hover:text-bone transition-colors duration-500"
          >
            <span>阅读招募章程</span>
            <span className="w-6 h-px bg-bone/30 group-hover:w-10 group-hover:bg-starlight transition-all duration-500" />
          </button>
        </div>
      </div>
    </div>
  )
}

function ExpeditionCard() {
  return (
    <div className="mt-8 md:mt-10 glass rounded-2xl p-5 md:p-8">
      <div className="text-mono-cosmic text-bone/30 mb-5 text-[12px] md:text-[13px]">行程 · v2</div>
      <div className="space-y-4">
        {[
          { d: "01", t: "卡拉马 → 圣佩德罗", m: "抵达，整理器材" },
          { d: "02", t: "ALMA 访客台地", m: "半晚观测，南天窗口" },
          { d: "03", t: "月亮谷", m: "广域拍摄，黎明残月" },
          { d: "04", t: "返程", m: "午餐，转运" },
        ].map((row) => (
          <div
            key={row.d}
            className="grid grid-cols-[auto_1fr_auto] items-center gap-3 md:gap-5 py-2 border-b border-white/[0.04] last:border-0"
          >
            <span className="text-mono-cosmic text-bone/30 text-[11px] md:text-[13px]">第 {row.d} 日</span>
            <div>
              <div className="text-display italic font-light text-bone text-[14px] md:text-[15px]">
                {row.t}
              </div>
              <div className="text-[11px] md:text-[12px] text-bone/45 mt-0.5">{row.m}</div>
            </div>
            <span className="text-mono-cosmic text-bone/25">→</span>
          </div>
        ))}
      </div>
    </div>
  )
}
