"use client"

import { useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "motion/react"
import { ArrowLeft, ArrowUpRight, Asterisk, Check } from "@phosphor-icons/react"
import { Nebula } from "../../components/Nebula"
import { StarField } from "../../components/StarField"
import { Button } from "../../components/Button"
import { OAuthCredentialsReveal } from "../../components/OAuthCredentialsReveal"
import { OAuthScopeList } from "../../components/OAuthScopeList"
import { useAuth } from "@/hooks/useAuth"
import { ApiError } from "@/lib/api"
import { oauthApi, type OAuthApp } from "@/lib/oauthApi"

const DEFAULT_SCOPES = ["profile", "email"]

export default function OAuthNewPage() {
  const router = useRouter()
  const { isAuthenticated, hydrated } = useAuth()
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [redirectUri, setRedirectUri] = useState("")
  const [scopes, setScopes] = useState<string[]>(DEFAULT_SCOPES)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<OAuthApp | null>(null)
  const [ack, setAck] = useState(false)

  const canSubmit =
    name.trim().length > 0 &&
    redirectUri.trim().length > 0 &&
    scopes.length > 0 &&
    !submitting

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setSubmitting(true)
    setError(null)
    try {
      const res = await oauthApi.createApp({
        name: name.trim(),
        description: description.trim(),
        redirectUri: redirectUri.trim(),
        scopes,
      })
      setCreated(res.data)
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "铸造失败，请稍后重试"
      setError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="relative min-h-screen text-bone overflow-x-hidden">
      <Nebula />
      <StarField density={100} />

      <main className="relative z-10 pt-20 md:pt-28 pb-20">
        <div className="max-w-[1280px] mx-auto px-5 md:px-10">
          <BackBar />

          <AnimatePresence mode="wait" initial={false}>
            {created ? (
              <RevealStage
                key="reveal"
                app={created}
                acknowledged={ack}
                onAcknowledge={() => setAck(true)}
                onContinue={() => router.push(`/oauth/${created.id}`)}
              />
            ) : (
              <motion.div
                key="form"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
              >
                <Hero />

                {!hydrated ? null : !isAuthenticated ? (
                  <SignInPrompt />
                ) : (
                  <form onSubmit={onSubmit} className="grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] gap-10 lg:gap-16 mt-16">
                    <div className="space-y-9">
                      <Field
                        label="名称"
                        required
                        hint="您的应用对外的称呼 · 用户在授权页会看到"
                        fieldId="oauth-new-name"
                      >
                        <input
                          id="oauth-new-name"
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="例如 · 星图阅读器"
                          maxLength={64}
                          className="w-full h-12 px-4 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[14px] text-bone placeholder:text-bone/30 focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500 font-light"
                        />
                      </Field>

                      <Field
                        label="描述"
                        hint="一句话讲清它要做的事 · 用户授权前会先读这段"
                        fieldId="oauth-new-desc"
                      >
                        <textarea
                          id="oauth-new-desc"
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          rows={3}
                          maxLength={240}
                          placeholder="例如 · 替您把 Nocturne 的精选慢慢同步到您的阅读器"
                          className="w-full px-4 py-3 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[14px] text-bone placeholder:text-bone/30 focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500 font-light leading-[1.7] resize-none"
                        />
                        <div className="mt-2 text-mono-cosmic text-bone/30 text-right">
                          {description.length} / 240
                        </div>
                      </Field>

                      <Field
                        label="回调地址"
                        required
                        mono
                        hint="授权码将发送到此地址 · 须以 https:// 开头（开发期可用 http://localhost）"
                        fieldId="oauth-new-redirect"
                      >
                        <input
                          id="oauth-new-redirect"
                          type="url"
                          value={redirectUri}
                          onChange={(e) => setRedirectUri(e.target.value)}
                          placeholder="https://your-app.com/oauth/callback"
                          className="w-full h-12 px-4 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[13.5px] text-bone placeholder:text-bone/30 focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500 font-mono"
                        />
                      </Field>
                    </div>

                    <div className="space-y-8">
                      <div>
                        <div className="flex items-center justify-between mb-5">
                          <label className="text-mono-cosmic text-bone/40">
                            权限范围 · 至少选一项
                          </label>
                          <span className="text-mono-cosmic text-bone/30">
                            {scopes.length} 选中
                          </span>
                        </div>
                        <OAuthScopeList
                          scopes={["profile", "email", "read:mail", "write:mail"]}
                          editable
                          selected={scopes}
                          onToggle={(s) =>
                            setScopes((prev) =>
                              prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]
                            )
                          }
                        />
                      </div>

                      {error && (
                        <div className="rounded-xl border border-starlight/30 bg-starlight/[0.04] p-4 text-[13px] text-bone/70 leading-[1.7] font-light">
                          {error}
                        </div>
                      )}

                      <div className="pt-2 flex items-center justify-between gap-3">
                        <span className="text-[12px] text-bone/40 font-light">
                          铸造后，client_secret 将仅出现一次。
                        </span>
                        <Button
                          type="submit"
                          variant="inverted"
                          size="lg"
                          disabled={!canSubmit}
                          ariaLabel="铸造"
                          trailing={<ArrowUpRight size={13} weight="light" />}
                        >
                          {submitting ? "铸造中…" : "铸造 · 落印"}
                        </Button>
                      </div>
                    </div>
                  </form>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>
    </div>
  )
}

function BackBar() {
  return (
    <Link
      href="/oauth"
      className="group inline-flex items-center gap-2 text-[12.5px] text-bone/55 hover:text-bone transition-colors duration-500 mb-10"
    >
      <ArrowLeft
        size={13}
        weight="light"
        className="transition-transform duration-500 group-hover:-translate-x-0.5"
      />
      <span>回到凭证台</span>
    </Link>
  )
}

function Hero() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="flex items-center gap-3 mb-7">
        <span className="w-1.5 h-1.5 rounded-full bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)] animate-pulse" />
        <span className="text-mono-cosmic text-bone/55">新铸 · 铸造新星图仪</span>
      </div>
      <h1 className="text-display text-[clamp(2.25rem,5.5vw,3.75rem)] leading-[1.06] tracking-[-0.03em] text-bone max-w-[20ch]">
        <span>为某一扇接入这封信的</span>
        <br />
        <span>
          窗，<span className="italic font-light text-starlight/90">登记</span>
        </span>
        <br />
        <span>一只信鸽。</span>
      </h1>
      <p className="mt-7 text-bone/60 text-[15.5px] leading-[1.9] font-light max-w-[48ch]">
        填写以下字段后，我们将在凭证台里为您铸好一只新信鸽 —{" "}
        <span className="text-bone/85">它将持有一对 client_id 与 client_secret，</span>
        代您与那扇窗的服务器交谈。
      </p>
    </motion.div>
  )
}

function Field({
  label,
  hint,
  required,
  mono,
  children,
  fieldId,
}: {
  label: string
  hint?: string
  required?: boolean
  mono?: boolean
  children: React.ReactNode
  fieldId?: string
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between mb-2.5">
        <label className="text-mono-cosmic text-bone/40 inline-flex items-center gap-1.5" htmlFor={fieldId}>
          {label}
          {required && <Asterisk size={9} weight="bold" className="text-starlight/70" />}
        </label>
      </div>
      {children}
      {hint && (
        <p className="mt-2.5 text-[12px] text-bone/40 leading-[1.7] font-light">
          {hint}
        </p>
      )}
    </div>
  )
}

function SignInPrompt() {
  return (
    <div className="mt-16 relative glass-strong rounded-3xl p-10 md:p-14 overflow-hidden card-noise text-center max-w-2xl mx-auto">
      <div
        className="absolute -top-32 -right-32 w-72 h-72 rounded-full pointer-events-none opacity-60"
        style={{
          background:
            "radial-gradient(circle, rgba(212,182,140,0.18) 0%, transparent 60%)",
        }}
      />
      <div className="relative">
        <div className="text-mono-cosmic text-bone/45 mb-5">需先落座</div>
        <h2 className="text-display text-[clamp(1.875rem,4vw,2.5rem)] leading-[1.15] tracking-[-0.025em] text-bone mb-4">
          请先{" "}
          <span className="italic font-light text-starlight/90">回到信箱</span>{" "}
          登录
        </h2>
        <p className="text-bone/55 text-[14px] leading-[1.85] font-light max-w-[40ch] mx-auto mb-7">
          铸造星图仪，需以您的席位进行。
        </p>
        <Button href="/auth/login" variant="inverted" size="lg">
          登录席位
        </Button>
      </div>
    </div>
  )
}

function RevealStage({
  app,
  acknowledged,
  onAcknowledge,
  onContinue,
}: {
  app: OAuthApp
  acknowledged: boolean
  onAcknowledge: () => void
  onContinue: () => void
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
      className="mt-8"
    >
      <div className="flex items-center gap-3 mb-7">
        <span className="w-8 h-px bg-starlight/60" />
        <span className="text-mono-cosmic text-starlight/80">已铸 · 落印完成</span>
      </div>
      <h1 className="text-display text-[clamp(2rem,4.5vw,3.25rem)] leading-[1.08] tracking-[-0.025em] text-bone max-w-[20ch]">
        <span className="italic font-light text-starlight/90">「{app.name}」</span>
        <br />
        <span>的密钥已在掌中。</span>
      </h1>
      <p className="mt-6 text-bone/60 text-[15px] leading-[1.9] font-light max-w-[44ch]">
        下面是一对凭证。client_id 可随时回到此页查看；client_secret 仅在本次完整呈现，请妥善抄录。
      </p>

      <div className="mt-12 grid grid-cols-1 lg:grid-cols-[1fr_1.2fr] gap-10 lg:gap-16">
        <div className="relative glass rounded-2xl p-7 overflow-hidden card-noise">
          <div
            className="absolute -top-20 -right-20 w-56 h-56 rounded-full pointer-events-none opacity-50"
            style={{
              background:
                "radial-gradient(circle, rgba(184,168,217,0.12) 0%, transparent 60%)",
            }}
          />
          <div className="relative">
            <div className="text-mono-cosmic text-bone/45 mb-3">概要</div>
            <h3 className="text-display text-[20px] text-bone mb-5">{app.name}</h3>
            {app.description && (
              <p className="text-bone/60 text-[13.5px] leading-[1.8] font-light mb-5">
                {app.description}
              </p>
            )}
            <div className="text-mono-cosmic text-bone/40 mb-2">权限</div>
            <OAuthScopeList scopes={app.scopes} compact />
            <div className="editorial-divider my-5" />
            <div className="text-mono-cosmic text-bone/30">
              {new Date(app.createdAt).toLocaleString("zh-CN", {
                year: "numeric",
                month: "long",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </div>
          </div>
        </div>

        <div>
          <OAuthCredentialsReveal
            clientId={app.clientId}
            clientSecret={app.clientSecret ?? null}
            ceremony
          />

          <div className="mt-8 flex items-center justify-between">
            <button
              type="button"
              onClick={onAcknowledge}
              className="text-[12.5px] text-bone/55 hover:text-bone transition-colors duration-500 inline-flex items-center gap-2"
            >
              <span
                role="checkbox"
                aria-checked={acknowledged}
                tabIndex={0}
                onClick={onAcknowledge}
                onKeyDown={(e) => {
                  if (e.key === " " || e.key === "Enter") {
                    e.preventDefault()
                    onAcknowledge()
                  }
                }}
                className={`w-4 h-4 rounded border flex items-center justify-center transition-all duration-500 ${
                  acknowledged
                    ? "border-starlight/60 bg-starlight/20"
                    : "border-white/15 bg-white/[0.02]"
                }`}
              >
                {acknowledged && (
                  <Check size={11} weight="bold" className="text-starlight" />
                )}
              </span>
              我已妥善保管此密钥
            </button>
            <Button
              variant="inverted"
              size="md"
              onClick={onContinue}
              disabled={!acknowledged}
              trailing={<ArrowUpRight size={13} weight="light" />}
            >
              进入管理
            </Button>
          </div>
        </div>
      </div>
    </motion.div>
  )
}
