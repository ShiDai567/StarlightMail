"use client"

import { useEffect, useState, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import Link from "next/link"
import { motion } from "motion/react"
import { Check, Warning, ArrowUpRight } from "@phosphor-icons/react"
import { Nebula } from "../../components/Nebula"
import { StarField } from "../../components/StarField"
import { Button } from "../../components/Button"
import { oauthApi, type TokenResponse, type UserInfo } from "@/lib/oauthApi"

export default function OAuthCallbackPage() {
  return (
    <Suspense fallback={<CallbackShell><CallbackLoading /></CallbackShell>}>
      <CallbackStage />
    </Suspense>
  )
}

function CallbackStage() {
  const router = useRouter()
  const params = useSearchParams()
  const code = params.get("code")
  const state = params.get("state")
  const error = params.get("error")

  const [status, setStatus] = useState<"loading" | "ok" | "error">(code && !error ? "loading" : "error")
  const [errorMsg, setErrorMsg] = useState<string | null>(error ? `应用方拒绝：${error}` : null)
  const [token, setToken] = useState<TokenResponse | null>(null)
  const [user, setUser] = useState<UserInfo | null>(null)

  useEffect(() => {
    if (error) return
    if (!code) {
      setErrorMsg("未收到授权码")
      setStatus("error")
      return
    }
    const clientId = window.sessionStorage.getItem("slm_oauth_pending_client_id") ?? ""
    const clientSecret = window.sessionStorage.getItem("slm_oauth_pending_client_secret") ?? ""
    const expectedState = window.sessionStorage.getItem("slm_oauth_pending_state")
    if (expectedState && state !== expectedState) {
      setErrorMsg("state 校验失败 — 请勿跨域重放")
      setStatus("error")
      return
    }
    if (!clientId || !clientSecret) {
      setErrorMsg("缺少本地登记的 client_id / client_secret。")
      setStatus("error")
      return
    }
    const redirectUri = `${window.location.origin}/oauth/callback`
    ;(async () => {
      try {
        const t = await oauthApi.exchangeCode({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
        })
        setToken(t)
        const u = await oauthApi.fetchUserInfo(t.access_token)
        setUser(u)
        setStatus("ok")
        // 清理 pending
        window.sessionStorage.removeItem("slm_oauth_pending_client_id")
        window.sessionStorage.removeItem("slm_oauth_pending_client_secret")
        window.sessionStorage.removeItem("slm_oauth_pending_state")
      } catch (e) {
        setErrorMsg(e instanceof Error ? e.message : "换取令牌失败")
        setStatus("error")
      }
    })()
  }, [code, state, error])

  if (status === "loading") return <CallbackShell><CallbackLoading /></CallbackShell>
  if (status === "error") return <CallbackShell><CallbackError message={errorMsg ?? "未知错误"} /></CallbackShell>
  return <CallbackShell><CallbackOk token={token} user={user} /></CallbackShell>
}

function CallbackShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen text-bone overflow-hidden flex flex-col">
      <Nebula />
      <StarField density={100} />
      <header className="relative z-10 h-16 md:h-[68px] px-5 md:px-10 flex items-center">
        <Link href="/" className="flex items-center gap-2.5 group">
          <span className="relative w-6 h-6 flex items-center justify-center">
            <span className="absolute inset-0 rounded-full bg-starlight/20 blur-md group-hover:bg-starlight/40 transition-all duration-700" />
            <svg viewBox="0 0 24 24" className="relative w-4 h-4 text-starlight">
              <path
                d="M12 2 L13.5 9 L20 10.5 L13.5 12 L12 19 L10.5 12 L4 10.5 L10.5 9 Z"
                fill="currentColor"
                opacity="0.9"
              />
            </svg>
          </span>
          <span className="text-display text-lg text-bone tracking-tight">
            StarlightMail
          </span>
        </Link>
      </header>
      <main className="relative z-10 flex-1 flex items-center justify-center px-5 py-10">
        {children}
      </main>
    </div>
  )
}

function CallbackOk({ token, user }: { token: TokenResponse | null; user: UserInfo | null }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
      className="relative w-full max-w-[520px]"
    >
      <div
        className="absolute -inset-px rounded-3xl pointer-events-none opacity-60"
        style={{
          background:
            "linear-gradient(135deg, rgba(212,182,140,0.30) 0%, transparent 40%, transparent 60%, rgba(184,168,217,0.22) 100%)",
        }}
      />
      <div className="relative glass-strong rounded-3xl p-8 md:p-10 overflow-hidden card-noise">
        <div className="flex items-center gap-3 mb-6">
          <span className="w-8 h-px bg-starlight/60" />
          <span className="text-mono-cosmic text-starlight/80">令牌已落入掌心</span>
        </div>
        <h1 className="text-display text-[clamp(1.875rem,3.6vw,2.5rem)] leading-[1.1] tracking-[-0.025em] text-bone mb-5">
          <span>欢迎回到</span>
          <br />
          <span>
            <span className="italic font-light text-starlight/90">这封信</span>。
          </span>
        </h1>
        {user && (
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 mb-5">
            <div className="text-mono-cosmic text-bone/40 mb-2">来自 {user.name ?? user.email ?? user.sub}</div>
            <div className="text-[13px] text-bone/65 font-light leading-[1.7]">
              scope · {user.scope ?? token?.scope ?? "—"}
            </div>
          </div>
        )}
        {token && (
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 mb-7">
            <div className="text-mono-cosmic text-bone/40 mb-2">access_token</div>
            <div className="font-mono text-[12px] text-bone/75 break-all select-all p-3 rounded-lg bg-void/40 border border-white/[0.04]">
              {token.access_token}
            </div>
            <div className="mt-3 flex items-center justify-between text-mono-cosmic text-bone/40">
              <span>expires_in · {token.expires_in} s</span>
              {token.refresh_token && <span>refresh_token · 已配发</span>}
            </div>
          </div>
        )}
        <div className="flex items-center gap-3">
          <Button href="/mail" variant="inverted" size="lg" trailing={<ArrowUpRight size={13} weight="light" />}>
            进入邮箱
          </Button>
          <Button href="/oauth" variant="ghost" size="lg">
            回到凭证台
          </Button>
        </div>
      </div>
    </motion.div>
  )
}

function CallbackLoading() {
  return (
    <div className="w-full max-w-[480px] glass-strong rounded-3xl p-8 md:p-10 card-noise">
      <div className="space-y-4">
        <div className="h-3 w-28 bg-white/[0.05] rounded animate-pulse" />
        <div className="h-7 w-2/3 bg-white/[0.06] rounded animate-pulse" />
        <div className="h-px w-full bg-white/[0.04] my-6" />
        <div className="h-20 w-full bg-white/[0.03] rounded-xl animate-pulse" />
        <div className="h-12 w-full bg-white/[0.03] rounded-xl animate-pulse" />
      </div>
    </div>
  )
}

function CallbackError({ message }: { message: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      className="relative w-full max-w-[480px]"
    >
      <div className="relative glass-strong rounded-3xl p-8 md:p-10 overflow-hidden card-noise text-center">
        <div className="w-12 h-12 mx-auto mb-5 rounded-full border border-starlight/30 bg-starlight/[0.06] flex items-center justify-center text-starlight">
          <Warning size={20} weight="light" />
        </div>
        <div className="text-mono-cosmic text-starlight/80 mb-4">授权未成</div>
        <h1 className="text-display text-[clamp(1.625rem,3.2vw,2.125rem)] leading-[1.15] text-bone mb-4">
          这次回到
          <br />
          <span className="italic font-light text-starlight/90">信</span>
          上的旅程
          <br />
          没能成行
        </h1>
        <p className="text-bone/55 text-[14px] leading-[1.85] font-light max-w-[40ch] mx-auto mb-7">
          {message}
        </p>
        <div className="flex items-center justify-center gap-3">
          <Button href="/oauth" variant="inverted" size="md">
            回到凭证台
          </Button>
          <Button href="/" variant="ghost" size="md">
            回到夜空
          </Button>
        </div>
      </div>
    </motion.div>
  )
}
