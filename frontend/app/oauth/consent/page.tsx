"use client"

/**
 * OAuth2 授权确认页面
 *
 * 流程：
 * 1. 用户从第三方应用跳转至此页面
 * 2. 调用 /oauth/authorize 获取授权信息
 * 3. 若用户未登录，跳转至登录页（登录后返回本页）
 * 4. 用户点击"同意"或"拒绝"
 * 5. POST /oauth/authorize 提交决策
 * 6. 前端跳转到 redirect_uri（第三方回调地址）
 */

import { useEffect, useState, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { AnimatePresence, motion } from "motion/react"
import { Check, Shield, ShieldCheck, X, ArrowLeft } from "@phosphor-icons/react"
import { Nebula } from "../../components/Nebula"
import { StarField } from "../../components/StarField"
import { OAuthScopeList } from "../../components/OAuthScopeList"
import { Button } from "../../components/Button"
import { useAuth } from "@/hooks/useAuth"
import { ApiError } from "@/lib/api"
import { oauthApi, type AuthorizeInfo } from "@/lib/oauthApi"

export default function OAuthConsentPage() {
  return (
    <Suspense fallback={<ConsentShell><ConsentLoading /></ConsentShell>}>
      <ConsentStage />
    </Suspense>
  )
}

function ConsentStage() {
  const router = useRouter()
  const params = useSearchParams()
  const { isAuthenticated, hydrated, email } = useAuth()

  // 从 URL 获取授权参数
  const clientId = params.get("client_id") ?? ""
  const redirectUri = params.get("redirect_uri") ?? ""
  const scope = params.get("scope") ?? "profile"
  const state = params.get("state") ?? undefined
  const responseType = params.get("response_type") ?? "code"

  // 授权信息状态
  const [info, setInfo] = useState<AuthorizeInfo | null>(null)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [resolved, setResolved] = useState(false)

  // 授权决策状态
  const [submitting, setSubmitting] = useState(false)
  const [denied, setDenied] = useState(false)

  // 获取授权信息
  useEffect(() => {
    if (!clientId) {
      setFetchError("缺少 client_id 参数")
      setResolved(true)
      return
    }

    let cancelled = false
    ;(async () => {
      try {
        const res = await oauthApi.fetchAuthorizeInfo({
          client_id: clientId,
          redirect_uri: redirectUri,
          scope,
          state,
          response_type: responseType,
        })
        if (cancelled) return
        setInfo(res)
      } catch (e) {
        if (!cancelled) {
          const message = e instanceof ApiError ? e.message : "无法获取授权信息"
          setFetchError(message)
        }
      } finally {
        if (!cancelled) setResolved(true)
      }
    })()

    return () => { cancelled = true }
  }, [clientId, redirectUri, scope, state, responseType])

  // 提交授权决策
  const handleAuthorization = async (approved: boolean) => {
    if (!clientId) return

    if (!approved) {
      setDenied(true)
      return
    }

    setSubmitting(true)
    try {
      const res = await oauthApi.submitAuthorization({
        client_id: clientId,
        redirect_uri: redirectUri,
        scope,
        state,
        approved: true,
      })

      // 跳转到第三方回调地址
      if (res.redirect_url) {
        window.location.href = res.redirect_url
      }
    } catch (e) {
      const message = e instanceof ApiError ? e.message : "授权失败"
      setFetchError(message)
      setSubmitting(false)
    }
  }

  // 构建登录重定向 URL
  const getLoginRedirect = () => {
    const consentParams = new URLSearchParams()
    consentParams.set("client_id", clientId)
    if (redirectUri) consentParams.set("redirect_uri", redirectUri)
    if (scope) consentParams.set("scope", scope)
    if (state) consentParams.set("state", state)
    if (responseType) consentParams.set("response_type", responseType)
    return `/auth/login?redirect=/oauth/consent?${consentParams.toString()}`
  }

  // 加载中
  if (!resolved) return <ConsentShell><ConsentLoading /></ConsentShell>

  // 获取信息失败
  if (fetchError) return <ConsentShell><ConsentError message={fetchError} onBack={() => router.push("/")} /></ConsentShell>

  // 未获取到信息
  if (!info) return <ConsentShell><ConsentLoading /></ConsentShell>

  // 用户未登录
  if (!hydrated || !isAuthenticated) {
    return (
      <ConsentShell>
        <SignInToAuthorize
          clientName={info.client_name}
          loginHref={getLoginRedirect()}
          onBack={() => router.push("/")}
        />
      </ConsentShell>
    )
  }

  // 用户拒绝授权
  if (denied) {
    return (
      <ConsentShell>
        <AuthorizationDenied
          clientName={info.client_name}
          onBack={() => router.push("/")}
          onRetry={() => setDenied(false)}
        />
      </ConsentShell>
    )
  }

  // 显示授权确认卡片
  return (
    <ConsentShell>
      <ConsentCard
        info={info}
        email={email}
        submitting={submitting}
        onApprove={() => handleAuthorization(true)}
        onDeny={() => handleAuthorization(false)}
      />
    </ConsentShell>
  )
}

// ============================================================================
// 布局组件
// ============================================================================

function ConsentShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen text-bone overflow-hidden flex flex-col">
      <Nebula />
      <StarField density={120} />

      {/* 头部 */}
      <header className="relative z-10 h-16 md:h-[68px] px-5 md:px-10 flex items-center">
        <Link href="/" className="flex items-center gap-2.5 group">
          <span className="relative w-6 h-6 flex items-center justify-center">
            <span className="absolute inset-0 rounded-full bg-starlight/20 blur-md group-hover:bg-starlight/40 transition-all duration-700" />
            <svg viewBox="0 0 24 24" className="relative w-4 h-4 text-starlight">
              <path d="M12 2 L13.5 9 L20 10.5 L13.5 12 L12 19 L10.5 12 L4 10.5 L10.5 9 Z" fill="currentColor" opacity="0.9" />
            </svg>
          </span>
          <span className="text-display text-lg text-bone tracking-tight">StarlightMail</span>
        </Link>
      </header>

      {/* 主内容 */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-5 py-10">
        {children}
      </main>

      {/* 底部提示 */}
      <footer className="relative z-10 pb-8 px-5 md:px-10 text-mono-cosmic text-bone/30 text-center">
        授权意味着您同意该应用按所选权限访问您的 StarlightMail 账户
      </footer>
    </div>
  )
}

// ============================================================================
// 授权确认卡片
// ============================================================================

function ConsentCard({
  info,
  email,
  submitting,
  onApprove,
  onDeny,
}: {
  info: AuthorizeInfo
  email: string | null
  submitting: boolean
  onApprove: () => void
  onDeny: () => void
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
      className="relative w-full max-w-[520px]"
    >
      {/* 边框光晕 */}
      <div
        className="absolute -inset-px rounded-3xl pointer-events-none opacity-60"
        style={{
          background: "linear-gradient(135deg, rgba(212,182,140,0.30) 0%, transparent 40%, transparent 60%, rgba(184,168,217,0.22) 100%)",
        }}
      />

      {/* 玻璃卡片 */}
      <div className="relative glass-strong rounded-3xl p-8 md:p-10 overflow-hidden card-noise">
        {/* 装饰光晕 */}
        <div
          className="absolute -top-32 -right-20 w-72 h-72 rounded-full pointer-events-none opacity-60"
          style={{
            background: "radial-gradient(circle, rgba(212,182,140,0.18) 0%, transparent 60%)",
          }}
        />
        <div
          className="absolute -bottom-40 -left-20 w-80 h-80 rounded-full pointer-events-none opacity-50"
          style={{
            background: "radial-gradient(circle, rgba(184,168,217,0.16) 0%, transparent 60%)",
          }}
        />

        <div className="relative">
          {/* 标题 */}
          <div className="text-mono-cosmic text-bone/45 mb-6 flex items-center gap-2">
            <ShieldCheck size={12} weight="light" className="text-starlight/80" />
            <span>授权请求 · Authorization</span>
          </div>

          {/* 应用信息 */}
          <div className="flex items-center gap-4 mb-7">
            <div className="w-14 h-14 rounded-2xl border border-white/[0.08] bg-white/[0.02] flex items-center justify-center text-starlight flex-shrink-0">
              <Shield size={24} weight="light" />
            </div>
            <div className="min-w-0">
              <div className="text-mono-cosmic text-bone/40 mb-1.5">第三方应用</div>
              <h1 className="text-display text-[clamp(1.5rem,3vw,1.875rem)] leading-[1.15] tracking-[-0.02em] text-bone truncate">
                <span className="italic font-light text-starlight/90">
                  「{info.client_name}」
                </span>
                <span> 想要</span>
                <br />
                <span>访问您的 StarlightMail</span>
              </h1>
            </div>
          </div>

          <div className="editorial-divider mb-7" />

          {/* 权限列表 */}
          <div className="text-mono-cosmic text-bone/40 mb-4">将授予以下权限</div>
          <div className="max-h-[280px] overflow-y-auto -mx-2 px-2">
            <OAuthScopeList scopes={info.scopes} />
          </div>

          {/* 当前用户 */}
          {email && (
            <div className="mt-7 rounded-xl border border-white/[0.06] bg-white/[0.015] px-4 py-3 flex items-center justify-between">
              <span className="text-mono-cosmic text-bone/40">以以下席位授权</span>
              <span className="font-mono text-[13px] text-bone/85">{email}</span>
            </div>
          )}

          {/* 回调地址 */}
          {info.redirect_uri && (
            <div className="mt-3 rounded-xl border border-white/[0.06] bg-white/[0.015] px-4 py-3">
              <div className="text-mono-cosmic text-bone/40 mb-1.5">授权后回到</div>
              <div className="font-mono text-[12px] text-bone/65 break-all">
                {info.redirect_uri}
              </div>
            </div>
          )}

          {/* 操作按钮 */}
          <div className="mt-9 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <Button
              variant="inverted"
              size="lg"
              onClick={onApprove}
              disabled={submitting}
              className="flex-1"
              leading={<Check size={14} weight="bold" />}
            >
              {submitting ? "正在授权…" : "同意授权"}
            </Button>
            <Button
              variant="ghost"
              size="lg"
              onClick={onDeny}
              disabled={submitting}
              leading={<X size={13} weight="light" />}
            >
              拒绝
            </Button>
          </div>
        </div>
      </div>
    </motion.div>
  )
}

// ============================================================================
// 登录提示
// ============================================================================

function SignInToAuthorize({
  clientName,
  loginHref,
  onBack,
}: {
  clientName: string
  loginHref: string
  onBack: () => void
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
      className="relative w-full max-w-[480px]"
    >
      <div
        className="absolute -inset-px rounded-3xl pointer-events-none opacity-60"
        style={{
          background: "linear-gradient(135deg, rgba(212,182,140,0.30) 0%, transparent 40%, transparent 60%, rgba(184,168,217,0.22) 100%)",
        }}
      />
      <div className="relative glass-strong rounded-3xl p-8 md:p-10 overflow-hidden card-noise text-center">
        <div className="text-mono-cosmic text-bone/45 mb-6 flex items-center justify-center gap-2">
          <ShieldCheck size={12} weight="light" className="text-starlight/80" />
          <span>授权请求 · Authorization</span>
        </div>
        <h1 className="text-display text-[clamp(1.625rem,3.2vw,2.125rem)] leading-[1.15] tracking-[-0.02em] text-bone mb-5">
          「{clientName}」希望您先{" "}
          <span className="italic font-light text-starlight/90">落座</span>
        </h1>
        <p className="text-bone/55 text-[14px] leading-[1.9] font-light max-w-[36ch] mx-auto mb-7">
          请先用您的 StarlightMail 席位登录，再决定是否授权。
        </p>
        <div className="flex items-center justify-center gap-3">
          <Button href={loginHref} variant="inverted" size="lg">
            登录席位
          </Button>
          <Button variant="ghost" size="lg" onClick={onBack}>
            回到夜空
          </Button>
        </div>
      </div>
    </motion.div>
  )
}

// ============================================================================
// 拒绝授权
// ============================================================================

function AuthorizationDenied({
  clientName,
  onBack,
  onRetry,
}: {
  clientName: string
  onBack: () => void
  onRetry: () => void
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      className="relative w-full max-w-[480px]"
    >
      <div className="relative glass-strong rounded-3xl p-8 md:p-10 overflow-hidden card-noise text-center">
        <div className="text-mono-cosmic text-bone/45 mb-5">授权已拒绝</div>
        <h1 className="text-display text-[clamp(1.625rem,3.2vw,2.125rem)] leading-[1.15] text-bone mb-4">
          您拒绝了<span className="italic font-light text-starlight/90">本次授权</span>
        </h1>
        <p className="text-bone/55 text-[14px] leading-[1.85] font-light max-w-[40ch] mx-auto mb-7">
          您的账户未被改变。「{clientName}」将无法访问您的 StarlightMail。
        </p>
        <div className="flex items-center justify-center gap-3">
          <Button variant="inverted" size="lg" onClick={onBack}>回到夜空</Button>
          <Button variant="ghost" size="lg" onClick={onRetry}>重新考虑</Button>
        </div>
      </div>
    </motion.div>
  )
}

// ============================================================================
// 加载状态
// ============================================================================

function ConsentLoading() {
  return (
    <div className="w-full max-w-[520px] glass-strong rounded-3xl p-8 md:p-10 card-noise">
      <div className="space-y-4">
        <div className="h-3 w-24 bg-white/[0.05] rounded animate-pulse" />
        <div className="h-7 w-2/3 bg-white/[0.06] rounded animate-pulse" />
        <div className="h-3 w-1/2 bg-white/[0.05] rounded animate-pulse" />
        <div className="h-px w-full bg-white/[0.04] my-6" />
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-14 w-full bg-white/[0.03] rounded-xl animate-pulse"
            style={{ animationDelay: `${i * 60}ms` }}
          />
        ))}
      </div>
    </div>
  )
}

// ============================================================================
// 错误状态
// ============================================================================

function ConsentError({ message, onBack }: { message: string; onBack: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      className="relative w-full max-w-[480px]"
    >
      <div className="relative glass-strong rounded-3xl p-8 md:p-10 overflow-hidden card-noise text-center">
        <div className="text-mono-cosmic text-starlight/80 mb-5">无法核验</div>
        <h1 className="text-display text-[clamp(1.625rem,3.2vw,2.125rem)] leading-[1.15] text-bone mb-4">
          这次授权请求{" "}
          <span className="italic font-light text-starlight/90">没有成行</span>
        </h1>
        <p className="text-bone/55 text-[14px] leading-[1.85] font-light max-w-[40ch] mx-auto mb-7">
          {message}
        </p>
        <Button variant="inverted" size="lg" onClick={onBack}>
          回到夜空
        </Button>
      </div>
    </motion.div>
  )
}
