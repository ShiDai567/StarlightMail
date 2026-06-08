"use client"

import { useEffect, useRef, useState } from "react"
import { motion, useReducedMotion } from "motion/react"
import { PaperPlaneTilt, X, Paperclip, TextT, Warning, ArrowsClockwise } from "@phosphor-icons/react"
import { mailApi } from "@/lib/mailApi"
import { ApiError } from "@/lib/api"
import { useAuth } from "@/hooks/useAuth"

interface Props {
  onClose: () => void
  onSent?: () => void
}

export function ComposeView({ onClose, onSent }: Props) {
  const reduce = useReducedMotion()
  const { email: fromEmail } = useAuth()
  const [to, setTo] = useState("")
  const [subject, setSubject] = useState("")
  const [body, setBody] = useState("")
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const toRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    toRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !sending) onClose()
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") handleSend()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, sending, to, subject, body])

  const handleSend = async () => {
    if (!to.trim() || sending || sent) return
    if (!subject.trim() || !body.trim()) {
      setError("主题与正文不能为空")
      return
    }
    setSending(true)
    setError(null)
    try {
      await mailApi.send({ to: to.trim(), subject: subject.trim(), body })
      setSent(true)
      onSent?.()
      window.setTimeout(onClose, 900)
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.code === "INVALID_TOKEN" || e.code === "AUTH_FAILED") {
          setError("登录已过期，请重新登录后再试")
        } else {
          setError(e.message)
        }
      } else {
        setError("发送失败，请稍后重试")
      }
    } finally {
      setSending(false)
    }
  }

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="h-full overflow-y-auto"
    >
      <div className="px-8 md:px-12 lg:px-16 py-10 md:py-12 max-w-[820px] mx-auto">
        {/* Top toolbar */}
        <div className="flex items-center justify-between mb-8">
          <button
            onClick={onClose}
            disabled={sending}
            className="group inline-flex items-center gap-2 text-[12.5px] text-bone/55 hover:text-bone transition-colors duration-500 disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label="放弃"
          >
            <span className="w-7 h-7 rounded-full border border-white/[0.06] bg-white/[0.02] group-hover:border-white/[0.16] group-hover:bg-white/[0.04] flex items-center justify-center transition-all duration-500">
              <X size={12} weight="bold" />
            </span>
            <span>放弃</span>
          </button>

          <div className="flex items-center gap-3">
            <span className="text-mono-cosmic text-bone/30 hidden md:inline">
              {sent ? "✓ 已送达" : "⌘ + Enter 发送"}
            </span>
            <button
              onClick={handleSend}
              disabled={!to.trim() || sending || sent}
              className="group relative inline-flex items-center gap-2 h-10 px-5 rounded-full bg-bone text-void text-[13px] font-medium tracking-wide overflow-hidden transition-transform duration-500 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {sending ? (
                <ArrowsClockwise size={14} weight="light" className="relative z-10 animate-spin" />
              ) : (
                <PaperPlaneTilt size={14} weight="light" className="relative z-10" />
              )}
              <span className="relative z-10">
                {sending ? "发送中……" : sent ? "已发送" : "发送"}
              </span>
              <span className="absolute inset-0 bg-starlight translate-y-full group-hover:translate-y-0 transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]" />
            </button>
          </div>
        </div>

        {/* Subject — display italic, large */}
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="新邮件"
          disabled={sent}
          className="w-full bg-transparent text-display italic font-light text-bone placeholder:text-bone/25 focus:outline-none text-[clamp(1.75rem,3.6vw,2.625rem)] leading-[1.15] tracking-[-0.025em] mb-8 disabled:opacity-60"
          style={{ fontWeight: 300 }}
        />

        {/* From / To row */}
        <div className="space-y-3 mb-6">
          <Field
            label="发件人"
            value={fromEmail ?? "you@starlightmail.app"}
            readOnly
            mono
          />
          <Field
            label="收件人"
            value={to}
            onChange={setTo}
            placeholder="name@…"
            inputRef={toRef}
            mono
            disabled={sent}
          />
        </div>

        <div className="editorial-divider mb-8" />

        {/* Body */}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="开始书写……"
          disabled={sent}
          className="w-full min-h-[60vh] bg-transparent text-bone/85 placeholder:text-bone/25 focus:outline-none resize-none text-[15px] leading-[1.78] font-light disabled:opacity-60"
        />

        {error && (
          <div className="mt-6 flex items-start gap-2.5 px-3.5 py-3 rounded-xl border border-starlight/25 bg-starlight/[0.05]">
            <Warning size={13} weight="light" className="text-starlight flex-shrink-0 mt-0.5" />
            <span className="text-[12.5px] text-bone/75 leading-[1.6] font-light">
              {error}
            </span>
          </div>
        )}

        {/* Footer meta */}
        <div className="mt-12 pt-6 border-t border-white/[0.06] flex items-center justify-between text-mono-cosmic text-bone/30">
          <span className="inline-flex items-center gap-2">
            <Paperclip size={11} weight="light" />
            <span>0 个附件</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <TextT size={11} weight="light" />
            <span>{body.length} 字</span>
          </span>
        </div>
      </div>
    </motion.div>
  )
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  readOnly,
  inputRef,
  mono,
  disabled,
}: {
  label: string
  value: string
  onChange?: (v: string) => void
  placeholder?: string
  readOnly?: boolean
  inputRef?: React.RefObject<HTMLInputElement | null>
  mono?: boolean
  disabled?: boolean
}) {
  return (
    <div className="flex items-baseline gap-6 border-b border-white/[0.04] pb-2 focus-within:border-starlight/30 transition-colors duration-500">
      <span className="text-mono-cosmic text-bone/35 w-16 flex-shrink-0">
        {label}
      </span>
      {readOnly ? (
        <span
          className={`flex-1 text-[14px] text-bone/45 ${
            mono ? "font-mono" : ""
          }`}
        >
          {value}
        </span>
      ) : (
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          className={`flex-1 bg-transparent text-[14px] text-bone placeholder:text-bone/25 focus:outline-none disabled:opacity-50 ${
            mono ? "font-mono" : ""
          }`}
        />
      )}
    </div>
  )
}
