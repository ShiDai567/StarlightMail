"use client"

import { useEffect, useMemo, useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "motion/react"
import { Key, Eye, EyeSlash, Check, Warning, ArrowsClockwise, Sparkle } from "@phosphor-icons/react"
import { Button } from "./Button"
import { useAuth } from "@/hooks/useAuth"
import { ApiError } from "@/lib/api"
import { loginHref, safeReturnPath } from "@/lib/accountNavigation"

export function SetPasswordForm() {
  const router = useRouter()
  const { activate } = useAuth()
  const [token, setToken] = useState("")
  const [mail, setMail] = useState("")
  const [destination, setDestination] = useState("/mail")
  const [pwd, setPwd] = useState("")
  const [confirm, setConfirm] = useState("")
  const [showPwd, setShowPwd] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<{ code: "AUTH" | "OTHER"; message: string } | null>(null)
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null)

  useEffect(() => {
    setToken(window.sessionStorage.getItem("slm_activation_token") ?? "")
    setMail(window.sessionStorage.getItem("slm_pending_email") ?? "")
    if (!window.sessionStorage.getItem("slm_activation_token")) {
      setError({ code: "AUTH", message: "激活信息已失效，请重新登录获取新的激活链接。" })
    }
    setDestination(safeReturnPath(window.sessionStorage.getItem("slm_activation_redirect")))
    const deadline = Number(window.sessionStorage.getItem("slm_activation_expires_at")) || 0
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)))
    tick()
    const t = window.setInterval(tick, 1000)
    return () => window.clearInterval(t)
  }, [])

  const remaining = secondsLeft ?? 0

  const strength = useMemo(() => scoreStrength(pwd), [pwd])
  const canSubmit =
    !submitting &&
    token.length > 0 &&
    pwd.length >= 8 &&
    pwd === confirm &&
    remaining > 0

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!canSubmit) {
      if (remaining <= 0) {
        setError({ code: "AUTH", message: "激活链接已过期，请重新登录" })
      } else if (pwd !== confirm) {
        setError({ code: "OTHER", message: "两次密码输入不一致" })
      } else if (pwd.length < 8) {
        setError({ code: "OTHER", message: "密码至少 8 位" })
      }
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await activate(token, pwd)
      router.replace(destination)
    } catch (e) {
      if (e instanceof ApiError && (e.code === "AUTH_FAILED" || e.code === "INVALID_TOKEN")) {
        setError({ code: "AUTH", message: "激活链接无效或已过期，请重新登录" })
      } else {
        setError({ code: "OTHER", message: e instanceof Error ? e.message : "激活失败" })
      }
    } finally {
      setSubmitting(false)
    }
  }

  const minutes = Math.floor(remaining / 60)
  const secs = remaining % 60

  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
      className="relative w-full max-w-[460px]"
    >
      <div
        className="absolute -inset-px rounded-3xl pointer-events-none opacity-60"
        style={{
          background:
            "linear-gradient(135deg, rgba(184,168,217,0.32) 0%, transparent 40%, transparent 60%, rgba(212,182,140,0.30) 100%)",
        }}
      />

      <div className="relative glass-strong rounded-3xl p-8 md:p-10 overflow-visible card-noise">
        <div
          className="absolute -top-32 -right-24 w-72 h-72 rounded-full pointer-events-none opacity-50"
          style={{
            background:
              "radial-gradient(circle, rgba(184,168,217,0.18) 0%, transparent 60%)",
          }}
        />
        <div
          className="absolute -bottom-40 -left-24 w-80 h-80 rounded-full pointer-events-none opacity-50"
          style={{
            background:
              "radial-gradient(circle, rgba(212,182,140,0.16) 0%, transparent 60%)",
          }}
        />

        <div className="relative">
          <div className="text-mono-cosmic text-bone/45 mb-5 flex items-center gap-2">
            <Sparkle size={11} weight="fill" className="text-starlight" />
            <span>激活 · 你的信箱 {mail ? `· ${mail}` : ""}</span>
          </div>

          <h1 className="text-display text-[clamp(1.875rem,3.6vw,2.5rem)] leading-[1.1] tracking-[-0.025em] text-bone">
            <span>为这扇</span>
            <span className="italic font-light text-starlight/90"> 窗 </span>
            <span>配一把钥匙。</span>
          </h1>

          <p className="mt-4 text-bone/55 text-[14px] leading-[1.8] font-light max-w-[42ch]">
            下次起，请用这把钥匙开门。IMAP 授权码只在首次登录时使用一次，我们替你加密保管在本地。
          </p>

          {/* 倒计时条 */}
          <div className="mt-6 flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02]">
            <span className="relative flex w-2 h-2">
              <span className="absolute inset-0 rounded-full bg-starlight/60 animate-ping" />
              <span className="relative w-2 h-2 rounded-full bg-starlight" />
            </span>
            <span className="text-mono-cosmic text-bone/55 text-[12px]">
              激活链接剩余
            </span>
            <span className="font-mono text-bone text-[13px]">
              {String(minutes).padStart(2, "0")}:{String(secs).padStart(2, "0")}
            </span>
            <span className="flex-1" />
            {secondsLeft !== null && secondsLeft < 60 && (
              <Link
                href={loginHref(destination)}
                className="text-[11.5px] text-starlight/80 hover:text-starlight transition-colors"
              >
                重新登录 →
              </Link>
            )}
          </div>

          <form onSubmit={onSubmit} className="mt-8 space-y-5">
            <PasswordField
              label="新密码"
              value={pwd}
              onChange={setPwd}
              show={showPwd}
              onToggle={() => setShowPwd((v) => !v)}
              disabled={submitting || remaining <= 0}
              autoFocus
              fieldId="set-pwd-new"
            />
            <StrengthMeter score={strength} />
            <PasswordField
              label="再次输入"
              value={confirm}
              onChange={setConfirm}
              show={showPwd}
              onToggle={() => setShowPwd((v) => !v)}
              disabled={submitting || remaining <= 0}
              fieldId="set-pwd-confirm"
            />
            {confirm.length > 0 && confirm !== pwd && (
              <div className="text-[12px] text-starlight/80 -mt-2">两次输入不一致</div>
            )}

            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3 }}
                  className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl border border-starlight/25 bg-starlight/[0.05]"
                >
                  <Warning size={13} weight="light" className="text-starlight flex-shrink-0 mt-0.5" />
                  <span className="text-[12.5px] text-bone/75 leading-[1.6] font-light">
                    {error.message}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={!canSubmit}
              className="w-full mt-3"
              leading={
                submitting ? (
                  <ArrowsClockwise size={14} weight="light" className="relative z-10 animate-spin" />
                ) : undefined
              }
            >
              {submitting ? "正在落印" : "设置密码 · 进入信箱"}
            </Button>
          </form>

          <div className="mt-9 pt-7 border-t border-white/[0.06] flex items-center justify-between text-[12.5px]">
            <Link
              href={loginHref(destination)}
              className="text-bone/45 hover:text-bone transition-colors duration-500"
            >
              ← 回到登录
            </Link>
            <span className="text-mono-cosmic text-bone/30">
              bcrypt / argon2 哈希
            </span>
          </div>
        </div>
      </div>
    </motion.div>
  )
}

function PasswordField({
  label,
  value,
  onChange,
  show,
  onToggle,
  disabled,
  autoFocus,
  fieldId,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  show: boolean
  onToggle: () => void
  disabled?: boolean
  autoFocus?: boolean
  fieldId?: string
}) {
  return (
    <div>
      <label htmlFor={fieldId} className="block text-mono-cosmic text-bone/40 mb-2.5">{label}</label>
      <div
        className={`group relative h-12 rounded-xl border border-white/[0.08] bg-white/[0.02] focus-within:border-starlight/40 focus-within:bg-white/[0.04] transition-all duration-500 ${
          disabled ? "opacity-60" : ""
        }`}
      >
        <Key
          size={14}
          weight="light"
          className="absolute left-4 top-1/2 -translate-y-1/2 text-bone/40 group-focus-within:text-starlight transition-colors duration-500"
        />
        <input
          id={fieldId}
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="••••••••"
          autoComplete="new-password"
          autoFocus={autoFocus}
          disabled={disabled}
          className="w-full h-full pl-11 pr-11 bg-transparent text-[14px] text-bone placeholder:text-bone/30 focus:outline-none font-light disabled:cursor-not-allowed font-mono"
        />
        <button
          type="button"
          onClick={onToggle}
          disabled={disabled}
          aria-label={show ? "隐藏密码" : "显示密码"}
          className="absolute right-4 top-1/2 -translate-y-1/2 text-bone/40 hover:text-starlight transition-colors duration-500 disabled:opacity-50"
        >
          {show ? <EyeSlash size={14} weight="light" /> : <Eye size={14} weight="light" />}
        </button>
      </div>
    </div>
  )
}

function StrengthMeter({ score }: { score: number }) {
  const labels = ["极弱", "稍弱", "可以", "较强", "极佳"]
  const color =
    score >= 4
      ? "bg-starlight"
      : score >= 3
      ? "bg-starlight/70"
      : score >= 2
      ? "bg-starlight/40"
      : score >= 1
      ? "bg-starlight/25"
      : "bg-white/10"
  return (
    <div className="-mt-2 flex items-center gap-2">
      <div className="flex-1 h-px bg-white/[0.06] relative overflow-hidden">
        <div
          className={`h-px ${color} transition-all duration-500`}
          style={{ width: `${(score / 4) * 100}%` }}
        />
      </div>
      <span className="text-mono-cosmic text-bone/40 text-[10.5px] w-10 text-right">
        {score > 0 ? labels[score - 1] : ""}
      </span>
    </div>
  )
}

function scoreStrength(pwd: string): number {
  // 0 = 空；1~4 = 极弱 / 稍弱 / 可以 / 较强 / 极佳
  if (!pwd) return 0
  let s = 0
  if (pwd.length >= 8) s++
  if (pwd.length >= 12) s++
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) s++
  if (/\d/.test(pwd) && /[^A-Za-z0-9]/.test(pwd)) s++
  return Math.min(4, s)
}

// 让 ApiError 在外部捕获时也可以 import
export { ApiError }
