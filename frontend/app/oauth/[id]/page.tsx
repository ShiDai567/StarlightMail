"use client"

import { use, useEffect, useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "motion/react"
import { ArrowLeft, ArrowUpRight, Check, Copy, Trash, ArrowsClockwise, X } from "@phosphor-icons/react"
import { Nebula } from "../../components/Nebula"
import { StarField } from "../../components/StarField"
import { Button } from "../../components/Button"
import { OAuthCredentialsReveal } from "../../components/OAuthCredentialsReveal"
import { OAuthScopeList } from "../../components/OAuthScopeList"
import { useAuth } from "@/hooks/useAuth"
import { ApiError } from "@/lib/api"
import { oauthApi, type OAuthApp } from "@/lib/oauthApi"

export default function OAuthDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const { isAuthenticated, hydrated } = useAuth()
  const [app, setApp] = useState<OAuthApp | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [redirectUri, setRedirectUri] = useState("")
  const [scopes, setScopes] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [newSecret, setNewSecret] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!hydrated || !isAuthenticated) return
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await oauthApi.getApp(id)
        if (cancelled) return
        setApp(res.data)
        setName(res.data.name)
        setDescription(res.data.description)
        setRedirectUri(res.data.redirectUri)
        setScopes(res.data.scopes)
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof ApiError ? e.message : "无法加载此星图仪")
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [hydrated, isAuthenticated, id])

  const onSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!app) return
    setSaving(true)
    setError(null)
    try {
      const res = await oauthApi.updateApp(app.id, {
        name: name.trim(),
        description: description.trim(),
        redirectUri: redirectUri.trim(),
        scopes,
      })
      setApp(res.data)
      setEditing(false)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "更新失败")
    } finally {
      setSaving(false)
    }
  }

  const onToggleActive = async () => {
    if (!app) return
    try {
      const res = await oauthApi.updateApp(app.id, { isActive: !app.isActive })
      setApp(res.data)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "切换状态失败")
    }
  }

  const onRefresh = async () => {
    if (!app) return
    try {
      const res = await oauthApi.refreshSecret(app.id)
      setNewSecret(res.data.clientSecret)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "刷新密钥失败")
    }
  }

  const onDelete = async () => {
    if (!app) return
    setDeleting(true)
    try {
      await oauthApi.deleteApp(app.id)
      router.replace("/oauth")
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "删除失败")
      setDeleting(false)
    }
  }

  return (
    <div className="relative min-h-screen text-bone overflow-x-hidden">
      <Nebula />
      <StarField density={100} />

      <main className="relative z-10 pt-20 md:pt-28 pb-20">
        <div className="max-w-[1100px] mx-auto px-5 md:px-10">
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

          {!hydrated ? null : !isAuthenticated ? (
            <NotSignedIn />
          ) : loading ? (
            <DetailSkeleton />
          ) : error && !app ? (
            <DetailError message={error} />
          ) : app ? (
            <>
              <DetailHero
                app={app}
                onToggleActive={onToggleActive}
              />

              <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.1fr] gap-10 lg:gap-14 mt-16">
                <section>
                  <SectionTitle eyebrow="凭证" index="I" title="钥匙与签名" />
                  <div className="mt-6">
                    <AnimatePresence mode="wait" initial={false}>
                      {newSecret ? (
                        <motion.div
                          key="new-secret"
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                        >
                          <OAuthCredentialsReveal
                            clientId={app.clientId}
                            clientSecret={newSecret}
                            ceremony
                          />
                          <div className="mt-6 flex items-center justify-end">
                            <Button
                              variant="ghost"
                              size="md"
                              onClick={() => setNewSecret(null)}
                            >
                              收起
                            </Button>
                          </div>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="existing"
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                        >
                          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6 overflow-hidden card-noise">
                            <div className="text-mono-cosmic text-bone/45 mb-2">
                              client_id
                            </div>
                            <div className="font-mono text-[12.5px] text-bone/85 break-all select-all p-3.5 rounded-lg bg-void/30 border border-white/[0.04]">
                              {app.clientId}
                            </div>
                          </div>
                          <div className="mt-4 flex items-center justify-between rounded-2xl border border-white/[0.06] bg-white/[0.015] p-5">
                            <div>
                              <div className="text-mono-cosmic text-bone/45 mb-1">
                                client_secret
                              </div>
                              <div className="text-[12.5px] text-bone/55 font-light">
                                出于安全，仅在刷新时一次性呈现
                              </div>
                            </div>
                            <Button
                              variant="ghost"
                              size="md"
                              onClick={onRefresh}
                              leading={<ArrowsClockwise size={13} weight="light" />}
                            >
                              刷新密钥
                            </Button>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </section>

                <section>
                  <SectionTitle
                    eyebrow="设置"
                    index="II"
                    title="名称 · 描述 · 权限"
                    action={
                      !editing ? (
                        <button
                          type="button"
                          onClick={() => setEditing(true)}
                          className="text-[12.5px] text-bone/55 hover:text-bone transition-colors duration-500"
                        >
                          编辑
                        </button>
                      ) : null
                    }
                  />
                  <form onSubmit={onSave} className="mt-6 space-y-7">
                    <div>
                      <label htmlFor="oauth-detail-name" className="block text-mono-cosmic text-bone/40 mb-2.5">
                        名称
                      </label>
                      <input
                        id="oauth-detail-name"
                        type="text"
                        value={name}
                        disabled={!editing}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full h-12 px-4 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[14px] text-bone focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500 font-light disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label htmlFor="oauth-detail-desc" className="block text-mono-cosmic text-bone/40 mb-2.5">
                        描述
                      </label>
                      <textarea
                        id="oauth-detail-desc"
                        value={description}
                        disabled={!editing}
                        onChange={(e) => setDescription(e.target.value)}
                        rows={3}
                        className="w-full px-4 py-3 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[14px] text-bone focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500 font-light leading-[1.7] resize-none disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label htmlFor="oauth-detail-redirect" className="block text-mono-cosmic text-bone/40 mb-2.5">
                        回调地址
                      </label>
                      <input
                        id="oauth-detail-redirect"
                        type="url"
                        value={redirectUri}
                        disabled={!editing}
                        onChange={(e) => setRedirectUri(e.target.value)}
                        className="w-full h-12 px-4 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[13.5px] text-bone focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500 font-mono disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-3.5">
                        <label className="text-mono-cosmic text-bone/40">权限范围</label>
                        {editing && (
                          <span className="text-mono-cosmic text-bone/30">
                            {scopes.length} 选中
                          </span>
                        )}
                      </div>
                      <OAuthScopeList
                        scopes={editing ? ["profile", "email", "read:mail", "write:mail"] : app.scopes}
                        editable={editing}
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

                    {editing && (
                      <div className="flex items-center justify-end gap-3 pt-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="md"
                          onClick={() => {
                            setEditing(false)
                            setName(app.name)
                            setDescription(app.description)
                            setRedirectUri(app.redirectUri)
                            setScopes(app.scopes)
                          }}
                        >
                          取消
                        </Button>
                        <Button
                          type="submit"
                          variant="inverted"
                          size="md"
                          disabled={saving}
                          trailing={<ArrowUpRight size={13} weight="light" />}
                        >
                          {saving ? "保存中…" : "保存"}
                        </Button>
                      </div>
                    )}
                  </form>
                </section>
              </div>

              <div className="editorial-divider my-20" />

              <section>
                <SectionTitle eyebrow="元信息" index="III" title="这只信鸽的来历" />
                <dl className="mt-7 grid grid-cols-1 md:grid-cols-3 gap-5">
                  <MetaCell label="铸造于">
                    {new Date(app.createdAt).toLocaleString("zh-CN", {
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </MetaCell>
                  <MetaCell label="最后使用">
                    {app.lastUsedAt
                      ? new Date(app.lastUsedAt).toLocaleString("zh-CN", {
                          year: "numeric",
                          month: "long",
                          day: "numeric",
                        })
                      : "尚未使用"}
                  </MetaCell>
                  <MetaCell label="状态">
                    <span
                      className={`inline-flex items-center gap-1.5 ${
                        app.isActive ? "text-starlight" : "text-bone/35"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          app.isActive
                            ? "bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)]"
                            : "bg-bone/30"
                        }`}
                      />
                      {app.isActive ? "运行中" : "已停用"}
                    </span>
                  </MetaCell>
                </dl>
              </section>

              <div className="editorial-divider my-20" />

              <section>
                <SectionTitle eyebrow="危险区" index="IV" title="收回通行证" />
                <div className="mt-7 relative rounded-2xl border border-starlight/20 bg-starlight/[0.03] p-7 overflow-hidden card-noise">
                  <div className="flex items-start justify-between gap-6 flex-col md:flex-row">
                    <div>
                      <h4 className="text-display text-[20px] text-bone mb-2">
                        销毁这只星图仪
                      </h4>
                      <p className="text-bone/55 text-[13.5px] leading-[1.85] font-light max-w-[48ch]">
                        一旦销毁，所有 client_secret 与 access_token 立即失效。{" "}
                        <span className="text-bone/85">已授权的第三方应用将无法再访问您</span>
                        ，而此动作不可撤销。
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="md"
                      onClick={() => setConfirmDelete(true)}
                      leading={<Trash size={13} weight="light" />}
                    >
                      销毁
                    </Button>
                  </div>
                </div>
              </section>
            </>
          ) : null}
        </div>
      </main>

      <AnimatePresence>
        {confirmDelete && app && (
          <DeleteDialog
            name={app.name}
            busy={deleting}
            onCancel={() => setConfirmDelete(false)}
            onConfirm={onDelete}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function DetailHero({ app, onToggleActive }: { app: OAuthApp; onToggleActive: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="flex items-center gap-3 mb-6">
        <span className="w-1.5 h-1.5 rounded-full bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)]" />
        <span className="text-mono-cosmic text-bone/55">星图仪 · Application</span>
      </div>
      <div className="flex items-end justify-between gap-6 flex-col md:flex-row">
        <div>
          <h1 className="text-display text-[clamp(2rem,4.5vw,3.25rem)] leading-[1.06] tracking-[-0.025em] text-bone max-w-[24ch]">
            {app.name}
          </h1>
          {app.description && (
            <p className="mt-4 text-bone/60 text-[15px] leading-[1.9] font-light max-w-[52ch]">
              {app.description}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onToggleActive}
          className={`group relative inline-flex items-center gap-2.5 h-10 px-5 rounded-full text-[12.5px] font-medium tracking-wide transition-all duration-500 border ${
            app.isActive
              ? "border-starlight/30 bg-starlight/[0.06] text-starlight hover:bg-starlight/[0.12]"
              : "border-white/10 bg-white/[0.02] text-bone/55 hover:border-white/20"
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              app.isActive
                ? "bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)]"
                : "bg-bone/30"
            }`}
          />
          {app.isActive ? "运行中" : "已停用"}
        </button>
      </div>
    </motion.div>
  )
}

function SectionTitle({
  eyebrow,
  index,
  title,
  action,
}: {
  eyebrow: string
  index: string
  title: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <div className="flex items-center gap-3 mb-3">
          <span className="text-mono-cosmic text-bone/40">{eyebrow}</span>
          <span className="text-mono-cosmic text-bone/20">{index}</span>
        </div>
        <h2 className="text-display text-[clamp(1.5rem,2.5vw,1.875rem)] leading-[1.15] tracking-[-0.02em] text-bone">
          {title}
        </h2>
      </div>
      {action}
    </div>
  )
}

function MetaCell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="relative glass rounded-xl p-5 overflow-hidden card-noise">
      <div className="text-mono-cosmic text-bone/40 mb-2">{label}</div>
      <div className="text-[14px] text-bone/85 font-light leading-[1.6]">{children}</div>
    </div>
  )
}

function DetailSkeleton() {
  return (
    <div className="space-y-8">
      <div className="h-12 w-2/3 bg-white/[0.04] rounded animate-pulse" />
      <div className="h-3 w-1/3 bg-white/[0.04] rounded animate-pulse" />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 mt-16">
        <div className="h-64 bg-white/[0.03] rounded-2xl animate-pulse" />
        <div className="h-64 bg-white/[0.03] rounded-2xl animate-pulse" />
      </div>
    </div>
  )
}

function DetailError({ message }: { message: string }) {
  return (
    <div className="relative glass rounded-2xl p-8 overflow-hidden card-noise">
      <div className="text-mono-cosmic text-starlight/70 mb-3">无法加载</div>
      <p className="text-bone/60 text-[14px] leading-[1.8] font-light max-w-[40ch]">
        {message}。 它可能已被销毁。
      </p>
    </div>
  )
}

function NotSignedIn() {
  return (
    <div className="relative glass-strong rounded-3xl p-10 md:p-14 overflow-hidden card-noise text-center max-w-2xl mx-auto">
      <div className="relative">
        <div className="text-mono-cosmic text-bone/45 mb-5">需先落座</div>
        <h2 className="text-display text-[clamp(1.875rem,4vw,2.5rem)] leading-[1.15] text-bone mb-4">
          请先{" "}
          <span className="italic font-light text-starlight/90">回到信箱</span>{" "}
          登录
        </h2>
        <p className="text-bone/55 text-[14px] leading-[1.85] font-light max-w-[40ch] mx-auto mb-7">
          需以您的席位查看此星图仪。
        </p>
        <Button href="/auth/login" variant="inverted" size="lg">
          登录席位
        </Button>
      </div>
    </div>
  )
}

function DeleteDialog({
  name,
  busy,
  onCancel,
  onConfirm,
}: {
  name: string
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const [typed, setTyped] = useState("")
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-void/70 backdrop-blur-md"
      onClick={onCancel}
    >
      <motion.div
        initial={{ y: 12, scale: 0.98, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        exit={{ y: 8, scale: 0.98, opacity: 0 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md glass-strong rounded-3xl p-8 overflow-hidden card-noise"
      >
        <button
          type="button"
          onClick={onCancel}
          aria-label="关闭"
          className="absolute top-5 right-5 text-bone/40 hover:text-bone transition-colors duration-500"
        >
          <X size={14} weight="light" />
        </button>
        <div className="text-mono-cosmic text-starlight/80 mb-4">销毁 · 不可逆</div>
        <h3 className="text-display text-[22px] leading-[1.2] text-bone mb-3">
          确认销毁「{name}」？
        </h3>
        <p className="text-bone/60 text-[13.5px] leading-[1.85] font-light mb-5">
          此动作不可撤销 — 该 client_secret 与所有已签发的 access_token 将立即失效。
        </p>
        <label htmlFor="oauth-delete-confirm" className="block text-mono-cosmic text-bone/40 mb-2.5">
          输入应用名以确认
        </label>
        <input
          id="oauth-delete-confirm"
          type="text"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={name}
          className="w-full h-11 px-4 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[14px] text-bone placeholder:text-bone/30 focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500 font-light"
        />
        <div className="mt-6 flex items-center justify-end gap-3">
          <Button variant="ghost" size="md" onClick={onCancel}>
            取消
          </Button>
          <Button
            variant="inverted"
            size="md"
            onClick={onConfirm}
            disabled={typed !== name || busy}
            leading={<Trash size={13} weight="light" />}
          >
            {busy ? "销毁中…" : "确认销毁"}
          </Button>
        </div>
      </motion.div>
    </motion.div>
  )
}
