"use client"

import { useEffect, useImperativeHandle, useRef, useState, type FormEvent, type Ref } from "react"
import { motion, useReducedMotion } from "motion/react"
import { PaperPlaneTilt, X, Paperclip, TextT, Warning, ArrowsClockwise, CaretDown, CaretUp } from "@phosphor-icons/react"
import { mailApi } from "@/lib/mailApi"
import { ApiError } from "@/lib/api"

interface Props {
  onClose: () => void
  onSent?: () => void
  initialTo?: string
  initialSubject?: string
  initialBody?: string
  initialCc?: string
  initialBcc?: string
  initialAttachments?: File[]
  draftId?: string
  ref?: Ref<{ saveAndClose: (then?: () => void) => void }>
}

export function ComposeView({
  onClose,
  onSent,
  initialTo = "",
  initialSubject = "",
  initialBody = "",
  initialCc = "",
  initialBcc = "",
  initialAttachments = [],
  draftId,
  ref,
}: Props) {
  const reduce = useReducedMotion()
  const [to, setTo] = useState(initialTo)
  const [subject, setSubject] = useState(initialSubject)
  const [body, setBody] = useState(initialBody)
  const [cc, setCc] = useState(initialCc)
  const [bcc, setBcc] = useState(initialBcc)
  const [showCcBcc, setShowCcBcc] = useState(Boolean(initialCc || initialBcc))
  const [attachments, setAttachments] = useState<File[]>(initialAttachments)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draftError, setDraftError] = useState<string | null>(null)
  const toRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    toRef.current?.focus()
  }, [])

  // 用 ref 保持最新回调，避免 effect 重挂载
  const handleSendRef = useRef<() => void>(() => {})
  const [savingDraft, setSavingDraft] = useState(false)
  const busy = useRef(false)
  const sentTimer = useRef<number | null>(null)
  useEffect(() => () => {
    if (sentTimer.current !== null) window.clearTimeout(sentTimer.current)
  }, [])

  const payload = () => ({
    to: to.trim(), subject: subject.trim(), body,
    cc: cc.split(",").map((address) => address.trim()).filter(Boolean),
    bcc: bcc.split(",").map((address) => address.trim()).filter(Boolean),
    attachments,
  })
  const dirty = to !== initialTo || subject !== initialSubject || body !== initialBody ||
    cc !== initialCc || bcc !== initialBcc || attachments !== initialAttachments && (attachments.length > 0 || initialAttachments.length > 0)
  const saveDraftAndClose = useRef<(then?: () => void) => void>(() => {})
  saveDraftAndClose.current = async (then = onClose) => {
    if (busy.current) return
    if (sent || !dirty || (!draftId && !to.trim() && !subject.trim() && !body.trim() && !cc.trim() && !bcc.trim() && !attachments.length)) {
      then()
      return
    }
    busy.current = true
    setSavingDraft(true)
    setDraftError(null)
    try {
      await mailApi.saveDraft({
        ...payload(),
        draft_id: draftId ? Number(draftId) : undefined,
      })
      onSent?.()
      then()
    } catch (e) {
      setDraftError(`草稿保存失败，内容仍保留在编辑器中。${e instanceof Error ? e.message : "请重试。"}`)
    } finally {
      busy.current = false
      setSavingDraft(false)
    }
  }
  useImperativeHandle(ref, () => ({ saveAndClose: (then) => saveDraftAndClose.current(then) }), [])

  useEffect(() => {
    if (!dirty || sent) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty, sent])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !sending && !savingDraft) saveDraftAndClose.current()
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault()
        handleSendRef.current()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [sending, savingDraft])

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

  const doSend = async () => {
    if (busy.current || sent) return
    if (!to.trim()) {
      setError("请填写收件人")
      return
    }
    const recipients = to.split(",").map((s) => s.trim()).filter(Boolean)
    const message = payload()
    const invalidRecipients = [...recipients, ...message.cc, ...message.bcc].filter((r) => !EMAIL_RE.test(r))
    if (invalidRecipients.length > 0) {
      setError(`收件人格式不正确: ${invalidRecipients.join(", ")}`)
      return
    }
    if (!subject.trim() || !body.trim()) {
      setError("主题与正文不能为空")
      return
    }
    busy.current = true
    setSending(true)
    setError(null)
    try {
      await mailApi.send(message)
      setSent(true)
      // 发送成功后删除原草稿
      if (draftId) {
        try {
          await mailApi.move(Number(draftId), "trash")
        } catch {
          setError("邮件已发送。原草稿未能移至废纸篓，请在草稿箱手动清理。")
          onSent?.()
          return
        }
      }
      onSent?.()
      sentTimer.current = window.setTimeout(onClose, 900)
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
      busy.current = false
      setSending(false)
    }
  }
  handleSendRef.current = doSend

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    doSend()
  }

  const btnDisabled = sending || sent || savingDraft

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="relative z-10 h-full flex flex-col"
    >
      {/* ── 固定工具栏 ── */}
      <div className="flex-shrink-0 flex items-center justify-between px-8 md:px-12 lg:px-16 py-5 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() => saveDraftAndClose.current()}
          disabled={sending || savingDraft}
          className="inline-flex items-center gap-2 text-[12.5px] text-bone/55 hover:text-bone transition-colors duration-300 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <span className="w-7 h-7 rounded-full border border-white/[0.06] bg-white/[0.02] flex items-center justify-center">
            {savingDraft ? (
              <ArrowsClockwise size={11} weight="light" className="animate-spin text-starlight/80" />
            ) : (
              <X size={12} weight="bold" />
            )}
          </span>
          <span>{savingDraft ? "保存中…" : "存为草稿"}</span>
        </button>

        <div className="flex items-center gap-3">
          <span className="text-mono-cosmic text-bone/30 hidden md:inline">
            {sent ? "✓ 已送达" : "⌘ + Enter 发送"}
          </span>
          <button
            type="button"
            onClick={doSend}
            disabled={btnDisabled}
            className="relative inline-flex items-center gap-2 h-9 px-5 rounded-full bg-bone text-void text-[13px] font-medium tracking-wide transition-[transform,filter] duration-200 ease-out hover:brightness-110 active:scale-[0.97] active:duration-100 disabled:opacity-40 disabled:cursor-not-allowed"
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
          disabled={btnDisabled}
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
            disabled={btnDisabled}
            fieldId="compose-to"
          />
          {showCcBcc && (
            <>
              <Field
                label="CC"
                value={cc}
                onChange={setCc}
                placeholder="cc1@…, cc2@…"
                mono
                disabled={btnDisabled}
                fieldId="compose-cc"
              />
              <Field
                label="BCC"
                value={bcc}
                onChange={setBcc}
                placeholder="bcc1@…, bcc2@…"
                mono
                disabled={btnDisabled}
                fieldId="compose-bcc"
              />
            </>
          )}
          <button
            type="button"
            onClick={() => setShowCcBcc((v) => !v)}
            className="text-[11px] text-bone/35 hover:text-bone transition-colors duration-500 inline-flex items-center gap-1"
          >
            {showCcBcc ? <CaretUp size={10} weight="bold" /> : <CaretDown size={10} weight="bold" />}
            {showCcBcc ? "隐藏 CC/BCC" : "CC / BCC"}
          </button>
        </div>

        <div className="editorial-divider mb-8" />

        {/* 正文 */}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="开始书写……"
          disabled={btnDisabled}
          className="w-full min-h-[50vh] bg-transparent text-bone/85 placeholder:text-bone/25 focus:outline-none resize-none text-[15px] leading-[1.78] font-light disabled:opacity-60"
        />

        {/* 错误提示 */}
        {error && (
          <div role="alert" className="mt-6 flex items-start gap-2.5 px-3.5 py-3 rounded-xl border border-starlight/25 bg-starlight/[0.05]">
            <Warning size={13} weight="light" className="text-starlight flex-shrink-0 mt-0.5" />
            <span className="text-[12.5px] text-bone/75 leading-[1.6] font-light">
              {error}
            </span>
          </div>
        )}

        {draftError && (
          <div role="alert" className="mt-3 flex items-start justify-between gap-2.5 px-3.5 py-3 rounded-xl border border-white/[0.08] bg-white/[0.03]">
            <span className="flex items-start gap-2.5">
              <Warning size={13} weight="light" className="text-bone/40 flex-shrink-0 mt-0.5" />
              <span className="text-[12.5px] text-bone/55 leading-[1.6] font-light">
                {draftError}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setDraftError(null)}
              aria-label="关闭提示"
              className="text-bone/30 hover:text-bone transition-colors duration-200 flex-shrink-0"
            >
              <X size={11} weight="bold" />
            </button>
          </div>
        )}

        {/* 底部信息 */}
        <div className="mt-12 pt-6 border-t border-white/[0.06] flex items-center justify-between text-mono-cosmic text-bone/30">
          <label className="inline-flex items-center gap-2 cursor-pointer hover:text-bone/50 transition-colors duration-500">
            <Paperclip size={11} weight="light" />
            <span>{attachments.length > 0 ? `${attachments.length} 个附件` : "添加附件"}</span>
            <input
              type="file"
              multiple
              onChange={(e) => {
                const files = Array.from(e.target.files ?? [])
                setAttachments((prev) => [...prev, ...files])
                e.target.value = ""
              }}
              className="hidden"
              disabled={btnDisabled}
            />
          </label>
          <span className="inline-flex items-center gap-2">
            <TextT size={11} weight="light" />
            <span>{body.length} 字</span>
          </span>
        </div>
        {attachments.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {attachments.map((file, idx) => (
              <span
                key={`${file.name}-${idx}`}
                className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border border-white/[0.08] bg-white/[0.02] text-bone/55"
              >
                <Paperclip size={9} weight="light" />
                <span className="truncate max-w-[120px]">{file.name}</span>
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-bone/30 hover:text-bone transition-colors duration-300"
                  disabled={btnDisabled}
                  aria-label={`移除 ${file.name}`}
                >
                  <X size={9} weight="bold" />
                </button>
              </span>
            ))}
          </div>
        )}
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
  fieldId,
}: {
  label: string
  value: string
  onChange?: (v: string) => void
  placeholder?: string
  readOnly?: boolean
  inputRef?: React.RefObject<HTMLInputElement | null>
  mono?: boolean
  disabled?: boolean
  fieldId?: string
}) {
  return (
    <div className="flex items-baseline gap-6 border-b border-white/[0.04] pb-2 focus-within:border-starlight/30 transition-colors duration-500">
      <label htmlFor={fieldId} className="text-mono-cosmic text-bone/35 w-16 flex-shrink-0">
        {label}
      </label>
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
          id={fieldId}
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
