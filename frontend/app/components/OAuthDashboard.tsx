"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { motion } from "motion/react"
import { Plus, Shield, SignOut } from "@phosphor-icons/react"
import { Nebula } from "./Nebula"
import { StarField } from "./StarField"
import { Button } from "./Button"
import { OAuthAppCard } from "./OAuthAppCard"
import { OAuthScopeList } from "./OAuthScopeList"
import { useAuth } from "@/hooks/useAuth"
import { ApiError } from "@/lib/api"
import { oauthApi, type OAuthApp, type AuthorizedApp } from "@/lib/oauthApi"

export function OAuthDashboard() {
  const { isAuthenticated, hydrated, email, logout } = useAuth()
  const [apps, setApps] = useState<OAuthApp[]>([])
  const [authorized, setAuthorized] = useState<AuthorizedApp[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!hydrated) return
    if (!isAuthenticated) {
      setLoading(false)
      return
    }
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError(null)
      try {
        const [a, b] = await Promise.all([oauthApi.listApps(), oauthApi.listAuthorized()])
        if (cancelled) return
        setApps(a.data ?? [])
        setAuthorized(b.data ?? [])
      } catch (e) {
        if (cancelled) return
        const msg = e instanceof ApiError ? e.message : "无法加载数据"
        setError(msg)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [hydrated, isAuthenticated])

  return (
    <div className="relative min-h-screen text-bone overflow-x-hidden">
      <Nebula />
      <StarField density={120} />

      <main className="relative z-10 pt-20 md:pt-28 pb-20">
        <div className="max-w-[1280px] mx-auto px-5 md:px-10">
          <Header email={email} onLogout={logout} authed={isAuthenticated} />

          {!hydrated ? null : !isAuthenticated ? (
            <NotSignedIn />
          ) : loading ? (
            <LoadingState />
          ) : error ? (
            <ErrorState message={error} />
          ) : (
            <>
              <Section
                index="I"
                eyebrow="您制作的"
                title={
                  <>
                    您亲手铸造的{" "}
                    <span className="italic font-light text-starlight/90">星图仪</span>。
                  </>
                }
                intro="每一只，都是您交给世界的一枚通行证。它们替您读，替您写，替您把字句放到陌生人能接住的地方。"
                cta={
                  <Button
                    href="/oauth/new"
                    variant="inverted"
                    size="md"
                    leading={<Plus size={13} weight="bold" />}
                  >
                    铸造新星图仪
                  </Button>
                }
              >
                {apps.length === 0 ? (
                  <EmptyState
                    title="还没有星图仪"
                    body="铸造第一只，让另一扇窗能读到这封信。"
                    ctaHref="/oauth/new"
                    ctaLabel="开始铸造"
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6">
                    {apps.map((app) => (
                      <OAuthAppCard key={app.id} app={app} href={`/oauth/${app.id}`} />
                    ))}
                  </div>
                )}
              </Section>

              <div className="editorial-divider my-20 md:my-24" />

              <Section
                index="II"
                eyebrow="已授权的"
                title={
                  <>
                    您已放行的{" "}
                    <span className="italic font-light text-starlight/90">天外来客</span>。
                  </>
                }
                intro="它们代您访问这扇窗。如果您不再信任某一位，可在此收回它的入场券。"
              >
                {authorized.length === 0 ? (
                  <EmptyState
                    title="尚无授权记录"
                    body="当下没有第三方应用代您阅读或投递信件。"
                  />
                ) : (
                  <div className="space-y-3">
                    {authorized.map((a) => (
                      <AuthorizedRow key={a.id} app={a} onRevoked={async () => {
                        try {
                          await oauthApi.revokeAuthorization(a.id)
                          setAuthorized((prev) => prev.filter((x) => x.id !== a.id))
                        } catch {
                          /* noop */
                        }
                      }} />
                    ))}
                  </div>
                )}
              </Section>

              <div className="editorial-divider my-20 md:my-24" />

              <Section
                index="III"
                eyebrow="关于权限"
                title={
                  <>
                    看得见，<span className="italic font-light text-starlight/90">才放心</span>。
                  </>
                }
                intro="星图仪在请求权限时，只能请求您已勾选的范围。下表是当前所有可被请求的权限。"
              >
                <OAuthScopeList scopes={["profile", "email", "read:mail", "write:mail"]} />
              </Section>
            </>
          )}
        </div>
      </main>
    </div>
  )
}

function Header({
  email,
  onLogout,
  authed,
}: {
  email: string | null
  onLogout: () => void
  authed: boolean
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
      className="mb-20 md:mb-28"
    >
      <div className="flex items-center gap-3 mb-8">
        <span className="w-1.5 h-1.5 rounded-full bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)]" />
        <span className="text-mono-cosmic text-bone/55">凭证台 · Identity Console</span>
      </div>
      <h1 className="text-display text-[clamp(2.5rem,6vw,4.5rem)] leading-[1.04] tracking-[-0.035em] text-bone max-w-[18ch]">
        <span>为每一扇接入</span>
        <br />
        <span>这封信的窗，</span>
        <br />
        <span>
          发一张<span className="italic font-light text-starlight/90">通行证</span>。
        </span>
      </h1>
      <p className="mt-8 text-bone/60 text-[15.5px] leading-[1.9] font-light max-w-[52ch]">
        在这张台前，您铸造、登记、撤销 —{" "}
        <span className="text-bone/85">决定谁可以代您读，谁可以代您写。</span>
      </p>
      {authed && email && (
        <div className="mt-7 inline-flex items-center gap-2.5 text-[12.5px] text-bone/55">
          <Shield size={13} weight="light" className="text-starlight/80" />
          <span>当前席位</span>
          <span className="font-mono text-bone/75">{email}</span>
          <span className="text-bone/25">·</span>
          <button
            onClick={onLogout}
            className="inline-flex items-center gap-1 text-bone/45 hover:text-bone transition-colors duration-500"
          >
            <SignOut size={12} weight="light" />
            <span>登出</span>
          </button>
        </div>
      )}
    </motion.div>
  )
}

function Section({
  index,
  eyebrow,
  title,
  intro,
  cta,
  children,
}: {
  index: string
  eyebrow: string
  title: React.ReactNode
  intro: string
  cta?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="relative">
      <div className="grid grid-cols-1 md:grid-cols-[1fr_1.4fr] gap-12 md:gap-20 mb-10 md:mb-12">
        <div>
          <div className="flex items-center gap-3 mb-5">
            <span className="w-8 h-px bg-starlight/60" />
            <span className="text-mono-cosmic text-bone/55">{eyebrow}</span>
            <span className="text-mono-cosmic text-bone/25 pt-0.5">{index}</span>
          </div>
          <h2 className="text-display text-[clamp(1.875rem,3.5vw,2.75rem)] leading-[1.12] tracking-[-0.025em] text-bone max-w-[18ch]">
            {title}
          </h2>
        </div>
        <div className="self-end">
          <p className="text-bone/55 text-[15px] md:text-[16px] leading-[1.9] font-light max-w-[44ch] mb-6">
            {intro}
          </p>
          {cta}
        </div>
      </div>
      {children}
    </section>
  )
}

function EmptyState({
  title,
  body,
  ctaHref,
  ctaLabel,
}: {
  title: string
  body: string
  ctaHref?: string
  ctaLabel?: string
}) {
  return (
    <div className="relative glass rounded-2xl p-10 md:p-14 overflow-hidden card-noise">
      <div
        className="absolute -top-20 -right-20 w-64 h-64 rounded-full pointer-events-none opacity-50"
        style={{
          background:
            "radial-gradient(circle, rgba(184,168,217,0.12) 0%, transparent 60%)",
        }}
      />
      <div className="relative flex flex-col items-center text-center">
        <div className="text-mono-cosmic text-bone/35 mb-3">{title}</div>
        <p className="text-bone/60 text-[14px] leading-[1.85] font-light max-w-[36ch] mb-7">
          {body}
        </p>
        {ctaHref && ctaLabel && (
          <Button href={ctaHref} variant="inverted" size="md">
            {ctaLabel}
          </Button>
        )}
      </div>
    </div>
  )
}

function AuthorizedRow({
  app,
  onRevoked,
}: {
  app: AuthorizedApp
  onRevoked: () => void
}) {
  const [busy, setBusy] = useState(false)
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      className="group relative glass rounded-xl p-5 md:p-6 flex items-start gap-5 overflow-hidden card-noise"
    >
      <span className="w-9 h-9 rounded-full border border-white/[0.08] bg-white/[0.02] flex items-center justify-center text-starlight/80 flex-shrink-0">
        <Shield size={15} weight="light" />
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between gap-4 mb-1.5">
          <h4 className="text-display text-[18px] text-bone leading-tight truncate">
            {app.name}
          </h4>
          <span className="text-mono-cosmic text-bone/30 flex-shrink-0">
            {new Date(app.authorizedAt).toLocaleDateString("zh-CN", {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </span>
        </div>
        {app.description && (
          <p className="text-bone/55 text-[13px] leading-[1.75] font-light mb-3 line-clamp-2">
            {app.description}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11.5px]">
          <div className="flex flex-wrap gap-1.5">
            {app.scopes.slice(0, 4).map((s) => (
              <span
                key={s}
                className="font-mono uppercase tracking-[0.16em] text-bone/55"
              >
                {s}
              </span>
            ))}
            {app.scopes.length > 4 && (
              <span className="font-mono uppercase tracking-[0.16em] text-bone/30">
                +{app.scopes.length - 4}
              </span>
            )}
          </div>
        </div>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          await onRevoked()
          setBusy(false)
        }}
        className="text-[12.5px] text-bone/45 hover:text-starlight transition-colors duration-500 disabled:opacity-40 flex-shrink-0"
      >
        {busy ? "撤销中…" : "撤销"}
      </button>
    </motion.div>
  )
}

function NotSignedIn() {
  return (
    <div className="relative glass-strong rounded-3xl p-10 md:p-16 overflow-hidden card-noise text-center max-w-2xl mx-auto">
      <div
        className="absolute -top-32 -right-32 w-80 h-80 rounded-full pointer-events-none opacity-60"
        style={{
          background:
            "radial-gradient(circle, rgba(212,182,140,0.18) 0%, transparent 60%)",
        }}
      />
      <div className="relative">
        <div className="text-mono-cosmic text-bone/45 mb-6">
          请先回到信箱
        </div>
        <h2 className="text-display text-[clamp(1.875rem,4vw,2.75rem)] leading-[1.15] tracking-[-0.025em] text-bone mb-5 max-w-[20ch] mx-auto">
          凭证台需要您先{" "}
          <span className="italic font-light text-starlight/90">落座</span>。
        </h2>
        <p className="text-bone/55 text-[14.5px] leading-[1.9] font-light max-w-[40ch] mx-auto mb-9">
          登录后，您方可铸造、登记、撤销星图仪。
        </p>
        <div className="flex items-center justify-center gap-3">
          <Button href="/auth/login" variant="inverted" size="lg">
            登录席位
          </Button>
          <Button href="/" variant="ghost" size="lg">
            回到夜空
          </Button>
        </div>
      </div>
    </div>
  )
}

function LoadingState() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="glass rounded-2xl p-7 md:p-8 h-[260px] animate-pulse"
          style={{ animationDelay: `${i * 80}ms` }}
        >
          <div className="h-3 w-20 bg-white/[0.05] rounded mb-6" />
          <div className="h-5 w-2/3 bg-white/[0.06] rounded mb-3" />
          <div className="h-3 w-full bg-white/[0.04] rounded mb-2" />
          <div className="h-3 w-3/4 bg-white/[0.04] rounded" />
        </div>
      ))}
    </div>
  )
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="relative glass rounded-2xl p-8 overflow-hidden card-noise">
      <div className="text-mono-cosmic text-starlight/70 mb-3">无法加载</div>
      <p className="text-bone/60 text-[14px] leading-[1.8] font-light max-w-[40ch]">
        {message}。 请稍后重试，或回到{" "}
        <Link href="/" className="text-bone hover:text-starlight transition-colors duration-500">
          夜空
        </Link>
        。
      </p>
    </div>
  )
}
