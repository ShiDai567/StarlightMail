"use client"

import { useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { motion, AnimatePresence } from "motion/react"
import { Lock, Eye, EyeSlash, Shield, Warning, ArrowsClockwise, Info } from "@phosphor-icons/react"
import { Button } from "./Button"
import { useAdminAuth } from "@/hooks/useAdminAuth"
import { ApiError } from "@/lib/api"

// 默认管理员凭证来自 backend/data/config.yaml 的 admin_users 节，
// 后端每次启动会自动同步。仅在开发构建中展示，生产包不含此信息。
const DEV_ADMIN_HINT =
  process.env.NODE_ENV !== "production" &&
  process.env.NEXT_PUBLIC_APP_ENV !== "production"

const DEFAULT_ADMIN_USERNAME = "admin"
const DEFAULT_ADMIN_PASSWORD = "Starlight@2026"

export function AdminLoginForm() {
  const router = useRouter()
  const { login } = useAdminAuth()
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<{ code: "AUTH" | "NETWORK" | "OTHER"; message: string } | null>(null)

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (submitting) return
    if (!username.trim() || !password) {
      setError({ code: "OTHER", message: "请填写管理员用户名与密码" })
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await login(username.trim(), password)
      router.push("/admin")
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.code === "AUTH_FAILED" || e.code === "INVALID_TOKEN") {
          setError({ code: "AUTH", message: "用户名或密码错误" })
        } else if (e.code === "NETWORK" || e.code === "TIMEOUT") {
          setError({ code: "NETWORK", message: "无法连接服务器，请稍后重试" })
        } else if (e.code === "FORBIDDEN") {
          setError({ code: "AUTH", message: "管理员账号已被禁用" })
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
            <span>管理 · 守夜人验证</span>
          </div>

          <h1 className="text-display text-[clamp(1.875rem,3.6vw,2.5rem)] leading-[1.1] tracking-[-0.025em] text-bone">
            <span>守夜人</span>
            <span className="italic font-light text-starlight/90"> 登临 </span>
            <span>星台。</span>
          </h1>

          <p className="mt-4 text-bone/55 text-[14px] leading-[1.8] font-light max-w-[40ch]">
            管理员账号独立于邮箱系统，请使用专用凭证登录。
          </p>

          <form onSubmit={onSubmit} className="mt-10 space-y-5">
            <div>
              <label htmlFor="admin-username" className="block text-mono-cosmic text-bone/40 mb-2.5">
                管理员用户名
              </label>
              <div className="group relative flex items-center h-12 rounded-xl border border-white/[0.08] bg-white/[0.02] focus-within:border-starlight/40 focus-within:bg-white/[0.04] transition-all duration-500">
                <Shield
                  size={14}
                  weight="light"
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-bone/40 group-focus-within:text-starlight transition-colors duration-500"
                />
                <input
                  id="admin-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  autoComplete="username"
                  className="w-full h-full pl-11 pr-4 bg-transparent text-[14px] text-bone placeholder:text-bone/30 focus:outline-none font-light"
                />
              </div>
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-mono-cosmic text-bone/40 mb-2.5">
                密码
              </label>
              <div className="group relative h-12 rounded-xl border border-white/[0.08] bg-white/[0.02] focus-within:border-starlight/40 focus-within:bg-white/[0.04] transition-all duration-500">
                <Lock
                  size={14}
                  weight="light"
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-bone/40 group-focus-within:text-starlight transition-colors duration-500"
                />
                <input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="w-full h-full pl-11 pr-11 bg-transparent text-[14px] text-bone placeholder:text-bone/30 focus:outline-none font-light"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "隐藏密码" : "显示密码"}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-bone/40 hover:text-starlight transition-colors duration-500"
                >
                  {showPassword ? <EyeSlash size={14} weight="light" /> : <Eye size={14} weight="light" />}
                </button>
              </div>
            </div>

            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3 }}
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
              {submitting ? "正在验明身份" : "登临星台 · 进入管理"}
            </Button>
          </form>

          {DEV_ADMIN_HINT && (
            <div className="mt-5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
              <div className="text-mono-cosmic text-bone/35 mb-2 flex items-center gap-1.5">
                <Info size={11} weight="light" />
                开发环境默认凭证 · config.yaml / admin_users
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-[12px] text-bone/55 tracking-wide">
                  {DEFAULT_ADMIN_USERNAME} / {DEFAULT_ADMIN_PASSWORD}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setUsername(DEFAULT_ADMIN_USERNAME)
                    setPassword(DEFAULT_ADMIN_PASSWORD)
                    setError(null)
                  }}
                  className="flex-shrink-0 text-[11.5px] text-starlight/80 hover:text-starlight transition-colors duration-200"
                >
                  一键填入
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  )
}
