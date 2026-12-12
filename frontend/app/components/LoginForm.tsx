"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { AnimatePresence, motion } from "motion/react"
import { Lock, ArrowUpRight, Eye, EyeSlash, CaretDown, Check, Warning, ArrowsClockwise } from "@phosphor-icons/react"
import { Button } from "./Button"
import { useAuth } from "@/hooks/useAuth"
import { ApiError } from "@/lib/api"
import { membershipContact, recoveryContact, safeReturnPath } from "@/lib/accountNavigation"
import { mailApi } from "@/lib/mailApi"
import { DEMO_MODE, DEMO_EMAIL } from "@/lib/demoMode"

const domains: { value: string; cap: string; note: string }[] = [
  { value: "els.edu.rs", cap: "els.edu.rs", note: "默认 · 总刊" },
]

export function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirect = safeReturnPath(searchParams.get("redirect"))
  const { login } = useAuth()
  const [username, setUsername] = useState("")
  const [domain, setDomain] = useState(domains[0].value)
  const [openDD, setOpenDD] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)
  const [password, setPassword] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<{ code: "AUTH" | "NETWORK" | "OTHER"; message: string } | null>(null)

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (submitting) return
    if (!username.trim() || !password) {
      setError({ code: "OTHER", message: "请填写邮箱用户名与密码" })
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const email = `${username.trim()}@${domain}`
      const res = await login(email, password, remember)
      if (res.status === "pending") {
        window.sessionStorage.setItem("slm_activation_redirect", redirect)
        router.push("/auth/set-password")
        return
      }
      router.push(redirect)
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.code === "AUTH_FAILED") {
          setError({ code: "AUTH", message: "邮箱或授权码错误" })
        } else if (e.code === "NETWORK" || e.code === "TIMEOUT") {
          setError({ code: "NETWORK", message: "无法连接服务器，请稍后重试" })
        } else if (e.code === "FORBIDDEN") {
          setError({ code: "AUTH", message: "账号已被禁用" })
        } else {
          setError({ code: "OTHER", message: e.message })
        }
      } else {
        setError({ code: "OTHER", message: "登录失败，请稍后重试" })
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="relative w-full max-w-[440px]"
    >
      <div
        className="absolute -inset-px rounded-3xl pointer-events-none opacity-60"
        style={{
          background:
            "linear-gradient(135deg, rgba(212,182,140,0.35) 0%, transparent 40%, transparent 60%, rgba(184,168,217,0.25) 100%)",
        }}
      />

      <div className="relative glass-strong rounded-3xl p-8 md:p-10 overflow-visible card-noise">
        <div
          className="absolute -top-32 -right-20 w-72 h-72 rounded-full pointer-events-none opacity-60"
          style={{
            background:
              "radial-gradient(circle, rgba(212,182,140,0.18) 0%, transparent 60%)",
          }}
        />
        <div
          className="absolute -bottom-40 -left-20 w-80 h-80 rounded-full pointer-events-none opacity-50"
          style={{
            background:
              "radial-gradient(circle, rgba(184,168,217,0.16) 0%, transparent 60%)",
          }}
        />

        <div className="relative">
          <div className="text-mono-cosmic text-bone/45 mb-5 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)]" />
            <span>今夜 · 视宁度 0.6″ · 派发中</span>
          </div>

          <h1 className="text-display text-[clamp(1.875rem,3.6vw,2.5rem)] leading-[1.1] tracking-[-0.025em] text-bone">
            <span>欢迎</span>
            <span className="italic font-light text-starlight/90"> 回到 </span>
            <span>信箱。</span>
          </h1>

          <p className="mt-4 text-bone/55 text-[14px] leading-[1.8] font-light max-w-[40ch]">
            {DEMO_MODE ? `这是交互演示，无需真实账号。点击登录即可进入示例信箱（${DEMO_EMAIL}）。` : "用你的 IMAP 授权码登录。首次登录会引导你设置本地密码，之后只需密码即可。"}
          </p>

          <form onSubmit={onSubmit} className="mt-10 space-y-5">
            <UsernameField
              username={username}
              onUsername={setUsername}
              domain={domain}
              onDomain={setDomain}
              open={openDD}
              setOpen={setOpenDD}
              domains={domains}
              fieldId="login-username"
            />
            <PasswordField
              value={password}
              onChange={setPassword}
              show={showPassword}
              onToggle={() => setShowPassword((v) => !v)}
              disabled={submitting}
              fieldId="login-password"
            />

            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2.5 text-[12.5px] text-bone/55 cursor-pointer select-none group">
                <span
                  role="checkbox"
                  aria-checked={remember}
                  tabIndex={0}
                  onClick={() => setRemember((v) => !v)}
                  onKeyDown={(e) => {
                    if (e.key === " " || e.key === "Enter") {
                      e.preventDefault()
                      setRemember((v) => !v)
                    }
                  }}
                  className={`relative w-4 h-4 rounded border transition-all duration-500 flex items-center justify-center ${
                    remember
                      ? "border-starlight/60 bg-starlight/20"
                      : "border-white/15 bg-white/[0.02] group-hover:border-white/30"
                  }`}
                >
                  {remember && (
                    <motion.svg
                      initial={{ pathLength: 0, opacity: 0 }}
                      animate={{ pathLength: 1, opacity: 1 }}
                      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                      viewBox="0 0 16 16"
                      className="w-2.5 h-2.5 text-starlight"
                    >
                      <motion.path
                        d="M3 8.5 L6.5 12 L13 4.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </motion.svg>
                  )}
                </span>
                <span>在窗前等我</span>
              </label>
              <a href={recoveryContact} className="text-[12.5px] text-bone/65 hover:text-bone underline underline-offset-4">
                忘记密码？联系支持
              </a>
            </div>

            <AnimatePresence>
              {error && (
                <motion.div
                  role="alert"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                  className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl border border-starlight/25 bg-starlight/[0.05]"
                >
                  <Warning
                    size={13}
                    weight="light"
                    className="text-starlight flex-shrink-0 mt-0.5"
                  />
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
              disabled={submitting}
              className="w-full mt-3"
              leading={
                submitting ? (
                  <ArrowsClockwise
                    size={14}
                    weight="light"
                    className="relative z-10 animate-spin"
                  />
                ) : undefined
              }
            >
              {submitting ? "正在入席" : "登录 · 进入信箱"}
            </Button>
          </form>

          <div className="mt-9 pt-7 border-t border-white/[0.06] flex items-center justify-between text-[12.5px]">
            <span className="text-bone/45">还没有席位？</span>
            <a href={membershipContact} className="group inline-flex items-center gap-1.5 text-bone/65 hover:text-bone">
              <span>申请入会</span>
              <ArrowUpRight
                size={12}
                weight="light"
              />
            </a>
          </div>
        </div>
      </div>
    </motion.div>
  )
}

function UsernameField({
  username,
  onUsername,
  domain,
  onDomain,
  open,
  setOpen,
  domains,
  fieldId,
}: {
  username: string
  onUsername: (v: string) => void
  domain: string
  onDomain: (v: string) => void
  open: boolean
  setOpen: (v: boolean) => void
  domains: { value: string; cap: string; note: string }[]
  fieldId: string
}) {
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onClick)
    document.addEventListener("keydown", onEsc)
    return () => {
      document.removeEventListener("mousedown", onClick)
      document.removeEventListener("keydown", onEsc)
    }
  }, [open, setOpen])

  const current = domains.find((d) => d.value === domain) ?? domains[0]
  // 单域名时无需下拉：渲染为静态后缀，省去一次无意义的展开交互
  const multiple = domains.length > 1

  return (
    <div>
      <label htmlFor={fieldId} className="block text-mono-cosmic text-bone/40 mb-2.5">
        邮箱 · 用户名
      </label>
      <div
        ref={wrapRef}
        data-domain-picker
        className="group relative flex items-stretch h-12 rounded-xl border border-white/[0.08] bg-white/[0.02] focus-within:border-starlight/40 focus-within:bg-white/[0.04] transition-[border-color,background-color] duration-300 overflow-visible"
      >
        <input
          id={fieldId}
          type="text"
          value={username}
          onChange={(e) => onUsername(e.target.value)}
          placeholder="your-name"
          autoComplete="username"
          className="flex-1 min-w-0 pl-4 pr-3 bg-transparent text-[14px] text-bone placeholder:text-bone/30 focus:outline-none font-light"
        />

        <div className="self-stretch w-px bg-white/[0.08] my-2" />

        {multiple ? (
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-haspopup="listbox"
            aria-expanded={open}
            className="relative inline-flex items-center gap-2 pl-3.5 pr-4 text-[13px] text-bone/75 hover:text-bone transition-colors duration-300 rounded-r-xl"
          >
            <span className="text-bone/40 text-[12px]">@</span>
            <span className="tracking-wide whitespace-nowrap">{current.value}</span>
            <CaretDown
              size={10}
              weight="bold"
              className={`text-bone/40 transition-transform duration-300 ${
                open ? "rotate-180 text-starlight" : ""
              }`}
            />
          </button>
        ) : (
          <span className="inline-flex items-center gap-2 pl-3.5 pr-4 text-[13px] text-bone/75 select-none rounded-r-xl">
            <span className="text-bone/40 text-[12px]">@</span>
            <span className="tracking-wide whitespace-nowrap">{current.value}</span>
          </span>
        )}

        <AnimatePresence>
          {multiple && open && (
            <motion.ul
              role="listbox"
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="absolute right-0 top-full mt-2 w-[280px] glass-strong rounded-xl p-1.5 z-30 card-noise"
            >
              {domains.map((d) => {
                const active = d.value === domain
                return (
                  <li key={d.value}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        onDomain(d.value)
                        setOpen(false)
                      }}
                      className={`group/item w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left transition-colors duration-300 ${
                        active
                          ? "bg-starlight/10 text-bone"
                          : "text-bone/65 hover:bg-white/[0.04] hover:text-bone"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] tracking-wide flex items-center gap-1.5">
                          <span className="text-bone/40 text-[12px]">@</span>
                          <span className="truncate">{d.cap}</span>
                        </div>
                        <div className="text-mono-cosmic text-[10px] text-bone/40 mt-0.5">
                          {d.note}
                        </div>
                      </div>
                      {active && (
                        <Check size={12} weight="bold" className="text-starlight flex-shrink-0" />
                      )}
                    </button>
                  </li>
                )
              })}
            </motion.ul>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

function PasswordField({
  value,
  onChange,
  show,
  onToggle,
  disabled,
  fieldId,
}: {
  value: string
  onChange: (v: string) => void
  show: boolean
  onToggle: () => void
  disabled?: boolean
  fieldId: string
}) {
  return (
    <div>
      <label htmlFor={fieldId} className="block text-mono-cosmic text-bone/40 mb-2.5">
        IMAP 授权码（首次登录）/ Webmail 密码（之后）
      </label>
      <div className={`group relative h-12 rounded-xl border border-white/[0.08] bg-white/[0.02] focus-within:border-starlight/40 focus-within:bg-white/[0.04] transition-[border-color,background-color,opacity] duration-300 ${disabled ? "opacity-60" : ""}`}>
        <Lock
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
          autoComplete="current-password"
          disabled={disabled}
          className="w-full h-full pl-11 pr-11 bg-transparent text-[14px] text-bone placeholder:text-bone/30 focus:outline-none font-light disabled:cursor-not-allowed"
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
