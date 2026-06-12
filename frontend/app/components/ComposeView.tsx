"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { motion, useReducedMotion } from "motion/react"
import { PaperPlaneTilt, X, Paperclip, TextT, Warning, ArrowsClockwise } from "@phosphor-icons/react"
import { mailApi } from "@/lib/mailApi"
import { ApiError } from "@/lib/api"

interface Props {
  onClose: () => void
  onSent?: () => void
  initialTo?: string
  initialSubject?: string
  initialBody?: string
  draftId?: string
}

export function ComposeView({
  onClose,
  onSent,
  initialTo = "",
  initialSubject = "",
  initialBody = "",
  draftId,
}: Props) {
  const reduce = useReducedMotion()
  const [to, setTo] = useState(initialTo)
  const [subject, setSubject] = useState(initialSubject)
  const [body, setBody] = useState(initialBody)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const toRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    toRef.current?.focus()
  }, [])

  // 用 ref 保持最新回调，避免 effect 重挂载
  const handleSendRef = useRef<() => void>(() => {})
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // 关闭时保存草稿（静默，不阻塞关闭）
  const saveDraftAndClose = useRef<() => void>(() => {})
  saveDraftAndClose.current = () => {
    // 已发送或内容为空则不保存
    if (sent) {
      onCloseRef.current()
      return
    }
    const hasContent = to.trim() || subject.trim() || body.trim()
    if (hasContent) {
      mailApi.saveDraft({
        to: to.trim(),
        subject: subject.trim(),
        body: body.trim(),
      }).catch(() => {})
    }
    onCloseRef.current()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !sending) saveDraftAndClose.current()
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault()
        handleSendRef.current()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [sending])

  const doSend = async () => {
    if (sending || sent) return
    if (!to.trim()) {
      setError("请填写收件人")
      return
    }
    if (!subject.trim() || !body.trim()) {
      setError("主题与正文不能为空")
      return
    }
    setSending(true)
    setError(null)
    try {
      await mailApi.send({ to: to.trim(), subject: subject.trim(), body })
      // 发送成功后删除原草稿
      if (draftId) {
        mailApi.move(Number(draftId), "trash").catch(() => {})
      }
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
  handleSendRef.current = doSend

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    doSend()
  }

  const btnDisabled = sending || sent

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="relative z-10 h-full flex flex-col"
    >
      {/* ── 固定工具栏 ── */}
      <div className="flex-shrink-0 flex items-center justify-between px-8 md:px-12 lg:px-16 py-5 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() => saveDraftAndClose.current()}
          disabled={sending}
          className="inline-flex items-center gap-2 text-[12.5px] text-bone/55 hover:text-bone transition-colors duration-500 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <span className="w-7 h-7 rounded-full border border-white/[0.06] bg-white/[0.02] flex items-center justify-center">
            <X size={12} weight="bold" />
          </span>
          <span>存为草稿</span>
        </button>

        <div className="flex items-center gap-3">
          <span className="text-mono-cosmic text-bone/30 hidden md:inline">
            {sent ? "✓ 已送达" : "⌘ + Enter 发送"}
          </span>
          <button
            type="button"
            onClick={doSend}
            disabled={btnDisabled}
            className="relative inline-flex items-center gap-2 h-9 px-5 rounded-full bg-bone text-void text-[13px] font-medium tracking-wide transition-all duration-300 hover:brightness-110 active:scale-[0.97] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {sending ? (
              <ArrowsClockwise size={14} weight="light" className="animate-spin" />
            ) : (
              <PaperPlaneTilt size={14} weight="light" />
            )}
            <span>
              {sending ? "发送中……" : sent ? "已发送" : "发送"}
            </span>
          </button>
        </div>
      </div>

      {/* ── 可滚动表单区 ── */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="flex-1 overflow-y-auto px-8 md:px-12 lg:px-16 py-8 max-w-[820px] mx-auto w-full"
      >
        {/* 主题 */}
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="新邮件"
          disabled={sent}
          className="w-full bg-transparent text-display italic font-light text-bone placeholder:text-bone/25 focus:outline-none text-[clamp(1.75rem,3.6vw,2.625rem)] leading-[1.15] tracking-[-0.025em] mb-8 disabled:opacity-60"
          style={{ fontWeight: 300 }}
        />

        {/* 收件人 */}
        <div className="space-y-3 mb-6">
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

        {/* 正文 */}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="开始书写……"
          disabled={sent}
          className="w-full min-h-[50vh] bg-transparent text-bone/85 placeholder:text-bone/25 focus:outline-none resize-none text-[15px] leading-[1.78] font-light disabled:opacity-60"
        />

        {/* 错误提示 */}
        {error && (
          <div className="mt-6 flex items-start gap-2.5 px-3.5 py-3 rounded-xl border border-starlight/25 bg-starlight/[0.05]">
            <Warning size={13} weight="light" className="text-starlight flex-shrink-0 mt-0.5" />
            <span className="text-[12.5px] text-bone/75 leading-[1.6] font-light">
              {error}
            </span>
          </div>
        )}

        {/* 底部信息 */}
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
      </form>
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
