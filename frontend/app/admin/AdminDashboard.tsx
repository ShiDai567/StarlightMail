"use client"

import { useEffect, useState, useCallback, useRef, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { motion, AnimatePresence, useReducedMotion } from "motion/react"
import {
  Shield,
  Users,
  Key,
  ChartBar,
  ArrowsClockwise,
  SignOut,
  Star,
  Envelope,
  Eye,
  PencilSimpleLine,
  CheckCircle,
  Circle,
  Warning,
  MagnifyingGlass,
  CaretDown,
  ArrowUpRight,
  Clock,
  ChartLine,
  Plus,
  X,
  Trash,
  Copy,
  Check,
  Asterisk,
} from "@phosphor-icons/react"
import { useAdminAuth } from "@/hooks/useAdminAuth"
import { adminApi, type AdminUser, type AdminOAuthApp, type DashboardStats, type SystemMetrics, type PaginatedUsers } from "@/lib/adminApi"
import { ApiError } from "@/lib/api"
import { BrandMark } from "../components/BrandMark"
import { SCOPE_LABELS } from "@/lib/oauthApi"

type Tab = "overview" | "users" | "oauth" | "metrics"

function useAdminResource<T, Args extends unknown[]>(load: (...args: Args) => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)
  const args = useRef<Args | null>(null)
  const run = useCallback(async (...next: Args) => {
    const id = ++latest.current
    args.current = next
    setLoading(true)
    setError(null)
    try {
      const result = await load(...next)
      if (id === latest.current) setData(result)
    } catch (e) {
      if (id === latest.current) setError(e instanceof Error ? e.message : "加载失败")
    } finally {
      if (id === latest.current) setLoading(false)
    }
  }, [load])
  const retry = useCallback(() => { if (args.current) void run(...args.current) }, [run])
  return { data, setData, loading, error, run, retry }
}

const listUsers = async (page: number, search: string) => ({
  ...await adminApi.listUsers({ page, pageSize: 20, search }),
  search,
})
const listApps = async () => (await adminApi.listOAuthApps()).data ?? []

function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div role="alert" className="flex items-center gap-3 px-4 py-3 mb-6 rounded-xl border border-starlight/25 text-sm text-bone/80">
      <Warning size={14} className="shrink-0 text-starlight" />
      <span className="flex-1">{message}</span>
      <button onClick={retry} className="text-starlight underline">重试</button>
    </div>
  )
}

export function AdminDashboard() {
  const reduce = useReducedMotion()
  const router = useRouter()
  const { isAuthenticated, hydrated, username, nickname, logout } = useAdminAuth()
  const [tab, setTab] = useState<Tab>("overview")
  const overview = useAdminResource(adminApi.getDashboard)
  const metrics = useAdminResource(adminApi.getSystemMetrics)
  const users = useAdminResource(listUsers)
  const oauth = useAdminResource(listApps)
  const { run: loadDashboard } = overview
  const { run: loadOAuth } = oauth
  const { run: loadUsers } = users
  const { run: loadMetrics } = metrics

  useEffect(() => {
    if (hydrated && !isAuthenticated) router.replace("/auth/admin-login")
  }, [hydrated, isAuthenticated, router])

  useEffect(() => {
    if (!isAuthenticated) return
    void loadDashboard()
    void loadOAuth()
  }, [isAuthenticated, loadDashboard, loadOAuth])

  useEffect(() => {
    if (!isAuthenticated) return
    if (tab === "users" && !users.data && !users.error && !users.loading) void loadUsers(1, "")
    if (tab === "metrics" && !metrics.data && !metrics.error && !metrics.loading) void loadMetrics()
  }, [tab, isAuthenticated, users.data, users.error, users.loading, metrics.data, metrics.error, metrics.loading, loadUsers, loadMetrics])

  const handleLogout = async () => {
    await logout()
    router.replace("/auth/admin-login")
  }

  if (!hydrated || !isAuthenticated) return <AdminGate />

  const tabs: { key: Tab; label: string; icon: typeof Shield }[] = [
    { key: "overview", label: "总览", icon: ChartBar },
    { key: "users", label: "用户", icon: Users },
    { key: "oauth", label: "OAuth 应用", icon: Key },
    { key: "metrics", label: "指标", icon: ChartLine },
  ]

  return (
    <div className="relative z-10 min-h-screen flex flex-col">
      <header className="flex-shrink-0 border-b border-white/[0.06] bg-void/50 backdrop-blur-xl">
        <div className="max-w-[1400px] mx-auto px-5 md:px-10 h-16 md:h-[68px] flex items-center gap-6">
          <Link href="/mail" className="flex items-center gap-2.5 group">
            <BrandMark />
            <span className="text-display text-lg text-bone tracking-tight">StarlightMail</span>
          </Link>

          <div className="hidden md:flex items-center gap-1 ml-4" role="tablist" aria-label="管理面板">
            {tabs.map((t) => (
              <button
                key={t.key}
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={`relative h-9 px-3.5 text-[12.5px] tracking-wide transition-colors duration-500 rounded-lg flex items-center gap-2 ${
                  tab === t.key ? "text-bone bg-white/[0.05]" : "text-bone/45 hover:text-bone/70"
                }`}
              >
                <t.icon size={14} weight="light" />
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          <div className="flex-1" />

          <div className="flex items-center gap-3">
            <div className="hidden md:flex items-center gap-2 text-[12px] text-bone/50">
              <Shield size={13} weight="light" className="text-starlight/80" />
              <span>{username}{nickname ? ` · ${nickname}` : ""}</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider bg-starlight/10 text-starlight/80 border border-starlight/20">admin</span>
            </div>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 text-[12px] text-bone/45 hover:text-bone transition-colors duration-500"
            >
              <SignOut size={13} weight="light" />
              <span className="hidden md:inline">登出</span>
            </button>
          </div>
        </div>

        <div className="md:hidden flex items-center gap-1 px-4 pb-2 overflow-x-auto" role="tablist" aria-label="管理面板">
          {tabs.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`flex-shrink-0 h-8 px-3 text-[12px] tracking-wide transition-colors duration-500 rounded-lg flex items-center gap-1.5 ${
                tab === t.key ? "text-bone bg-white/[0.05]" : "text-bone/45"
              }`}
            >
              <t.icon size={13} weight="light" />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 max-w-[1400px] mx-auto px-5 md:px-10 py-8 md:py-12 w-full">
        <AnimatePresence mode="wait">
          {tab === "overview" && (
            <OverviewTab
              stats={overview.data}
              oauthApps={oauth.data}
              loading={overview.loading || !overview.data && !overview.error}
              error={overview.error}
              oauthError={oauth.error}
              onOAuthRetry={oauth.retry}
              onRefresh={loadDashboard}
            />
          )}
          {tab === "users" && (
            <UsersTab
              users={users.data}
              loading={users.loading || !users.data && !users.error}
              error={users.error}
              onRetry={users.retry}
              onLoad={loadUsers}
            />
          )}
          {tab === "oauth" && (
            <OAuthTab
              apps={oauth.data}
              loading={oauth.loading}
              error={oauth.error}
              onRefresh={loadOAuth}
              onAppsChange={oauth.setData}
            />
          )}
          {tab === "metrics" && (
            <MetricsTab
              metrics={metrics.data}
              loading={metrics.loading || !metrics.data && !metrics.error}
              error={metrics.error}
              onRefresh={loadMetrics}
            />
          )}
        </AnimatePresence>
      </main>
    </div>
  )
}

function AdminGate() {
  return (
    <div className="h-screen flex items-center justify-center text-bone/50 text-[13px]">
      <span className="inline-flex items-center gap-2">
        <ArrowsClockwise size={13} weight="light" className="animate-spin text-starlight" />
        <span>验明身份中 ...</span>
      </span>
    </div>
  )
}

function OverviewTab({
  stats,
  oauthApps,
  loading,
  error,
  oauthError,
  onOAuthRetry,
  onRefresh,
}: {
  stats: DashboardStats | null
  oauthApps: AdminOAuthApp[] | null
  loading: boolean
  error: string | null
  oauthError: string | null
  onOAuthRetry: () => void
  onRefresh: () => void
}) {
  const reduce = useReducedMotion()

  const cards = stats ? [
    { label: "总用户", value: stats.totalUsers, icon: Users, accent: "text-starlight" },
    { label: "活跃用户", value: stats.activeUsers, icon: CheckCircle, accent: "text-emerald-400" },
    { label: "待激活", value: stats.pendingUsers, icon: Clock, accent: "text-aurora" },
    { label: "已禁用", value: stats.disabledUsers, icon: Warning, accent: "text-starlight-soft" },
    { label: "OAuth 应用", value: stats.totalOAuthApps, icon: Key, accent: "text-nebula" },
    { label: "活跃会话", value: stats.activeSessions, icon: Shield, accent: "text-starlight" },
  ] : []

  return (
    <motion.div
      key="overview"
      initial={reduce ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="flex items-center justify-between mb-10">
        <div>
          <div className="flex items-center gap-3 mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)]" />
            <span className="text-mono-cosmic text-bone/45">夜空总览 · Admin Dashboard</span>
          </div>
          <h1 className="text-display text-[clamp(2rem,4vw,3rem)] leading-[1.08] tracking-[-0.03em] text-bone">
            系统天象图。
          </h1>
          <p className="mt-3 text-bone/55 text-[14.5px] leading-[1.85] font-light max-w-[48ch]">
            每一个数字，都是这片星空里一盏灯的方位。
          </p>
        </div>
        <button
          onClick={onRefresh}
          className="inline-flex items-center gap-2 h-9 px-4 rounded-full border border-white/[0.08] bg-white/[0.02] text-bone/55 hover:text-bone hover:border-white/[0.16] hover:bg-white/[0.04] transition-all duration-500 text-[12px]"
        >
          <ArrowsClockwise size={13} weight="light" />
          <span>刷新</span>
        </button>
      </div>

      {error && <LoadError message={error} retry={onRefresh} />}
      {loading && !stats && <OverviewSkeleton />}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 md:gap-5 mb-12">
        {cards.map((c, i) => (
          <motion.div
            key={c.label}
            initial={reduce ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: i * 0.06, ease: [0.16, 1, 0.3, 1] }}
            className="group relative glass rounded-2xl p-5 md:p-6 overflow-hidden card-noise"
          >
            <div
              className="absolute -top-16 -right-16 w-40 h-40 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-1000 pointer-events-none"
              style={{ background: "radial-gradient(circle, rgba(212,182,140,0.12) 0%, transparent 60%)" }}
            />
            <div className="relative">
              <div className="flex items-center gap-2 mb-4">
                <c.icon size={15} weight="light" className={c.accent} />
                <span className="text-mono-cosmic text-bone/40">{c.label}</span>
              </div>
              <div className="text-display text-[clamp(1.75rem,3vw,2.25rem)] leading-none text-bone">
                {c.value}
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      <div className="editorial-divider mb-12" />

      <SectionEyebrow label="接入星图 · OAuth 应用总览" />
      {oauthError && <LoadError message={oauthError} retry={onOAuthRetry} />}
      {!oauthApps ? (oauthError ? null : <p role="status">正在加载 OAuth 应用…</p>) : oauthApps.length === 0 ? (
        <div className="glass rounded-2xl p-10 text-center card-noise relative overflow-hidden">
          <div className="absolute -top-20 -right-20 w-64 h-64 rounded-full pointer-events-none opacity-50"
            style={{ background: "radial-gradient(circle, rgba(184,168,217,0.12) 0%, transparent 60%)" }}
          />
          <div className="relative text-bone/50 text-[13px] font-light">暂无 OAuth 应用</div>
        </div>
      ) : (
        <div className="space-y-3">
          {oauthApps.map((app, i) => (
            <motion.div
              key={app.id}
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: i * 0.04 }}
              className="group relative glass rounded-xl p-5 md:p-6 flex items-start gap-5 overflow-hidden card-noise hover:border-starlight/30 transition-colors duration-700"
            >
              <span className="w-9 h-9 rounded-full border border-white/[0.08] bg-white/[0.02] flex items-center justify-center text-starlight flex-shrink-0">
                <Key size={15} weight="light" />
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-4 mb-1.5">
                  <h4 className="text-display text-[18px] text-bone leading-tight truncate">{app.name}</h4>
                  <div className="flex items-center gap-3 flex-shrink-0">
                    <span className={`inline-flex items-center gap-1.5 text-[11px] tracking-[0.18em] uppercase ${app.isActive ? "text-starlight/80" : "text-bone/35"}`}>
                      {app.isActive ? <CheckCircle size={11} weight="fill" className="text-starlight" /> : <Circle size={11} weight="light" className="text-bone/35" />}
                      {app.isActive ? "运行中" : "已停用"}
                    </span>
                  </div>
                </div>
                <div className="text-bone/50 text-[12.5px] font-light mb-2">{app.ownerEmail}</div>
                <div className="flex flex-wrap gap-1.5">
                  {app.scopes.slice(0, 4).map((s, i) => (
                    <span key={`${s}-${i}`} className="text-[10px] font-mono uppercase tracking-[0.16em] px-1.5 py-0.5 rounded border border-white/[0.06] bg-white/[0.02] text-bone/50">
                      {SCOPE_LABELS[s]?.name.split(" · ")[0] ?? s}
                    </span>
                  ))}
                  {app.scopes.length > 4 && (
                    <span className="text-[10px] font-mono text-bone/30">+{app.scopes.length - 4}</span>
                  )}
                </div>
              </div>
              <div className="text-mono-cosmic text-bone/25 flex-shrink-0 hidden md:block">
                {app.clientId.slice(0, 8)}…
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </motion.div>
  )
}

function OverviewSkeleton() {
  return (
    <div>
      <div className="h-8 w-48 bg-white/[0.04] rounded mb-8 animate-pulse" />
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 md:gap-5 mb-12">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="glass rounded-2xl p-5 md:p-6 h-[120px] animate-pulse" style={{ animationDelay: `${i * 60}ms` }}>
            <div className="h-3 w-16 bg-white/[0.05] rounded mb-4" />
            <div className="h-8 w-12 bg-white/[0.06] rounded" />
          </div>
        ))}
      </div>
    </div>
  )
}

function UsersTab({
  users,
  loading,
  error,
  onRetry,
  onLoad,
}: {
  users: (PaginatedUsers & { search: string }) | null
  loading: boolean
  error: string | null
  onRetry: () => void
  onLoad: (page: number, search: string) => void
}) {
  const reduce = useReducedMotion()
  const [search, setSearch] = useState(users?.search ?? "")
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveOk, setSaveOk] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    if (users) setSearch(users.search)
  }, [users?.search])

  const handleSearch = () => onLoad(1, search)

  const handleUpdate = async (id: number, payload: Partial<AdminUser>) => {
    setSaving(true)
    setSaveOk(false)
    setSaveError(null)
    try {
      await adminApi.updateUser(id, payload)
      setSaveOk(true)
      setEditingUser(null)
      onLoad(users?.page ?? 1, users?.search ?? "")
      setTimeout(() => setSaveOk(false), 2000)
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "保存失败，请重试"
      setSaveError(msg)
    }
    setSaving(false)
  }

  return (
    <motion.div
      key="users"
      initial={reduce ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="mb-10">
        <div className="flex items-center gap-3 mb-3">
          <span className="w-1.5 h-1.5 rounded-full bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)]" />
          <span className="text-mono-cosmic text-bone/45">席位管理</span>
        </div>
        <h1 className="text-display text-[clamp(2rem,4vw,3rem)] leading-[1.08] tracking-[-0.03em] text-bone mb-3">
          观星者名册。
        </h1>
        <p className="text-bone/55 text-[14.5px] leading-[1.85] font-light max-w-[48ch]">
          每一盏灯，都是一个入席者的坐标。您可以查看、管理他们的权限与状态。
        </p>
      </div>

      <div className="flex items-center gap-3 mb-6">
        <div className="group relative flex-1 max-w-[400px] h-10 rounded-xl border border-white/[0.08] bg-white/[0.02] focus-within:border-starlight/30 transition-all duration-500">
          <MagnifyingGlass size={14} weight="light" className="absolute left-4 top-1/2 -translate-y-1/2 text-bone/40" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            placeholder="搜索邮箱..."
            className="w-full h-full pl-11 pr-4 bg-transparent text-[13px] text-bone placeholder:text-bone/30 focus:outline-none"
          />
        </div>
        <button onClick={handleSearch} className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-bone text-void text-[12.5px] font-medium tracking-wide hover:bg-starlight transition-colors duration-500">
          搜索
        </button>
      </div>

      {saveOk && (
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-starlight/25 bg-starlight/[0.05] mb-6 text-[12.5px] text-starlight">
          <CheckCircle size={13} weight="light" />
          <span>已保存</span>
        </div>
      )}

      {saveError && (
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-white/[0.15] bg-white/[0.03] mb-6 text-[12.5px] text-bone/70">
          <Warning size={13} weight="light" />
          <span>{saveError}</span>
        </div>
      )}

      {error && <LoadError message={error} retry={onRetry} />}
      {loading && <p role="status" className="mb-4 text-sm text-bone/65">正在加载用户…</p>}
      {!users ? (loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="glass rounded-xl p-5 h-[64px] animate-pulse" style={{ animationDelay: `${i * 40}ms` }} />
          ))}
        </div>
      ) : null) : users.page <= 1 && !users.users?.length ? (
        <div className="glass rounded-2xl p-10 text-center card-noise relative overflow-hidden">
          <div className="text-bone/50 text-[13px] font-light">没有找到匹配的用户</div>
        </div>
      ) : (
        <div className="glass rounded-2xl overflow-hidden card-noise">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-white/[0.06]">
                  <th className="px-5 py-3.5 text-mono-cosmic text-bone/35 text-[10px] font-normal">邮箱</th>
                  <th className="px-5 py-3.5 text-mono-cosmic text-bone/35 text-[10px] font-normal hidden md:table-cell">昵称</th>
                  <th className="px-5 py-3.5 text-mono-cosmic text-bone/35 text-[10px] font-normal">状态</th>
                  <th className="px-5 py-3.5 text-mono-cosmic text-bone/35 text-[10px] font-normal hidden lg:table-cell">管理员</th>
                  <th className="px-5 py-3.5 text-mono-cosmic text-bone/35 text-[10px] font-normal hidden lg:table-cell">注册时间</th>
                  <th className="px-5 py-3.5 text-mono-cosmic text-bone/35 text-[10px] font-normal">操作</th>
                </tr>
              </thead>
              <tbody>
                {users.users.map((u, i) => (
                  <motion.tr
                    key={u.id}
                    initial={reduce ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.4, delay: i * 0.03 }}
                    className="border-b border-white/[0.04] last:border-none hover:bg-white/[0.02] transition-colors duration-300"
                  >
                    <td className="px-5 py-3.5">
                      <div className="text-[13px] text-bone/85 font-light tracking-wide">{u.email}</div>
                    </td>
                    <td className="px-5 py-3.5 hidden md:table-cell">
                      <div className="text-[13px] text-bone/55 font-light">{u.nickname || "—"}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={u.status} />
                    </td>
                    <td className="px-5 py-3.5 hidden lg:table-cell">
                      {u.is_staff ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-[0.16em] bg-starlight/10 text-starlight/80 border border-starlight/20">
                          <Shield size={10} weight="light" /> admin
                        </span>
                      ) : (
                        <span className="text-bone/25">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 hidden lg:table-cell">
                      <span className="text-[12px] text-bone/40 font-mono">
                        {u.created_at ? new Date(u.created_at).toLocaleDateString("zh-CN") : "—"}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <button
                        onClick={() => setEditingUser(u)}
                        className="inline-flex items-center gap-1 text-[12px] text-bone/50 hover:text-starlight transition-colors duration-500"
                      >
                        <PencilSimpleLine size={12} weight="light" />
                        <span>编辑</span>
                      </button>
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>

          {(users.hasMore || users.page > 1) && (
            <div className="px-5 py-4 border-t border-white/[0.04] flex items-center justify-center gap-5 text-[12px] text-bone/70">
              <button
                disabled={loading || users.page <= 1}
                onClick={() => onLoad(users.page - 1, users.search)}
                className="hover:text-bone disabled:opacity-40"
              >
                上一页
              </button>
              <span>第 {users.page} / {Math.max(users.page, Math.ceil(users.total / users.pageSize))} 页</span>
              <button disabled={loading || !users.hasMore} onClick={() => onLoad(users.page + 1, users.search)} className="hover:text-bone disabled:opacity-40">下一页</button>
            </div>
          )}
        </div>
      )}

      <AnimatePresence>
        {editingUser && (
          <EditUserModal
            user={editingUser}
            onClose={() => setEditingUser(null)}
            onSave={handleUpdate}
            saving={saving}
          />
        )}
      </AnimatePresence>
    </motion.div>
  )
}

function OAuthTab({
  apps,
  loading,
  error,
  onRefresh,
  onAppsChange,
}: {
  apps: AdminOAuthApp[] | null
  loading: boolean
  error: string | null
  onRefresh: () => void
  onAppsChange: React.Dispatch<React.SetStateAction<AdminOAuthApp[] | null>>
}) {
  const reduce = useReducedMotion()
  const [showCreate, setShowCreate] = useState(false)
  const [editingApp, setEditingApp] = useState<AdminOAuthApp | null>(null)
  const [confirmDeleteApp, setConfirmDeleteApp] = useState<AdminOAuthApp | null>(null)
  const [newSecret, setNewSecret] = useState<{ clientId: string; clientSecret: string } | null>(null)
  const [operation, setOperation] = useState<{ message: string; status: "pending" | "success" | "error" } | null>(null)
  const busy = useRef(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const activeApps = apps?.filter((a) => a.isActive) ?? []
  const inactiveApps = apps?.filter((a) => !a.isActive) ?? []

  const perform = async (label: string, action: () => Promise<void>) => {
    if (busy.current || loading) return
    busy.current = true
    setOperation({ message: `${label}中…`, status: "pending" })
    try {
      await action()
      setOperation({ message: `${label}成功`, status: "success" })
    } catch (e) {
      setOperation({ message: `${label}失败${e instanceof Error ? `：${e.message}` : ""}`, status: "error" })
    } finally {
      busy.current = false
    }
  }

  const handleToggle = (app: AdminOAuthApp) => perform(app.isActive ? "停用应用" : "启用应用", async () => {
      const res = await adminApi.updateOAuthApp(app.id, { isActive: !app.isActive })
      onAppsChange((current) => current?.map((a) => a.id === app.id ? res.data : a) ?? null)
  })

  const handleRefreshSecret = (app: AdminOAuthApp) => perform("轮换密钥", async () => {
      const res = await adminApi.refreshOAuthAppSecret(app.id)
      setNewSecret(res.data)
  })

  const handleDelete = (app: AdminOAuthApp) => perform("销毁应用", async () => {
    setDeleteError(null)
    try {
      await adminApi.deleteOAuthApp(app.id)
      onAppsChange((current) => current?.filter((a) => a.id !== app.id) ?? null)
      setConfirmDeleteApp(null)
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : "销毁失败，请重试")
      throw e
    }
  })

  const handleCreated = (app: AdminOAuthApp) => {
    onAppsChange((current) => [app, ...(current ?? [])])
    setShowCreate(false)
  }

  const handleUpdated = (app: AdminOAuthApp) => {
    onAppsChange((current) => current?.map((a) => a.id === app.id ? app : a) ?? null)
    setEditingApp(null)
  }

  return (
    <motion.div
      key="oauth"
      initial={reduce ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="flex items-center justify-between mb-10">
        <div>
          <div className="flex items-center gap-3 mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)]" />
            <span className="text-mono-cosmic text-bone/45">OAuth 应用管理</span>
          </div>
          <h1 className="text-display text-[clamp(2rem,4vw,3rem)] leading-[1.08] tracking-[-0.03em] text-bone mb-3">
            星图仪登记簿。
          </h1>
          <p className="text-bone/55 text-[14.5px] leading-[1.85] font-light max-w-[48ch]">
            管理所有通过 StarlightMail OAuth2 登录的第三方应用。包括 new-api 在内的每一只星图仪，都在此登记。
          </p>
        </div>
        <div className="flex items-center gap-3">
          {apps && <span className="text-mono-cosmic text-bone/35">{apps.length} 只已登记</span>}
          <button
            onClick={onRefresh}
            aria-label="刷新 OAuth 应用"
            disabled={loading || operation?.status === "pending"}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-full border border-white/[0.08] bg-white/[0.02] text-bone/55 hover:text-bone hover:border-white/[0.16] transition-all duration-500 text-[12px]"
          >
            <ArrowsClockwise size={13} weight="light" />
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="group relative inline-flex items-center gap-2 h-9 px-5 rounded-full text-[12px] font-medium tracking-wide overflow-hidden transition-all duration-500 bg-starlight text-void"
          >
            <Plus size={13} weight="bold" className="relative z-10" />
            <span className="relative z-10">锻造新星图仪</span>
          </button>
        </div>
      </div>

      {error && <LoadError message={error} retry={onRefresh} />}
      {loading && <p role="status" className="mb-4 text-sm text-bone/65">正在加载 OAuth 应用…</p>}
      {operation && <p role={operation.status === "error" ? "alert" : "status"} className="mb-5 text-sm text-starlight">{operation.message}</p>}

      {apps === null ? (!loading && error ? null : <p role="status">正在加载 OAuth 应用…</p>) : apps.length === 0 && !showCreate ? (
        <div className="glass rounded-2xl p-10 text-center card-noise relative overflow-hidden">
          <div className="absolute -top-20 -right-20 w-64 h-64 rounded-full pointer-events-none opacity-50"
            style={{ background: "radial-gradient(circle, rgba(184,168,217,0.12) 0%, transparent 60%)" }}
          />
          <div className="relative">
            <Key size={32} weight="light" className="text-bone/20 mx-auto mb-5" />
            <div className="text-display italic font-light text-bone/50 text-lg mb-3">还没有星图仪</div>
            <p className="text-bone/40 text-[13px] font-light max-w-[36ch] mx-auto mb-6">
              要让 new-api 或其他应用通过 StarlightMail 登录，请先锻造一只星图仪。
            </p>
            <button
              onClick={() => setShowCreate(true)}
              className="group relative inline-flex items-center gap-2 h-10 px-6 rounded-full text-[12.5px] font-medium tracking-wide overflow-hidden transition-all duration-500 bg-starlight text-void"
            >
              <Plus size={14} weight="bold" className="relative z-10" />
              <span className="relative z-10">锻造第一只</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {showCreate && (
            <CreateOAuthAppForm
              onCreated={handleCreated}
              onCancel={() => setShowCreate(false)}
            />
          )}

          {activeApps.length > 0 && (
            <>
              <SectionEyebrow label="运行中" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5 mb-8">
                {activeApps.map((app, i) => (
                  <OAuthManagementCard
                    key={app.id}
                    app={app}
                    index={i}
                    disabled={loading || operation?.status === "pending"}
                    onToggle={() => handleToggle(app)}
                    onEdit={() => setEditingApp(app)}
                    onRefreshSecret={() => handleRefreshSecret(app)}
                    onDelete={() => { setDeleteError(null); setConfirmDeleteApp(app) }}
                  />
                ))}
              </div>
            </>
          )}

          {inactiveApps.length > 0 && (
            <>
              <SectionEyebrow label="已停用" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
                {inactiveApps.map((app, i) => (
                  <OAuthManagementCard
                    key={app.id}
                    app={app}
                    index={i}
                    disabled={loading || operation?.status === "pending"}
                    onToggle={() => handleToggle(app)}
                    onEdit={() => setEditingApp(app)}
                    onRefreshSecret={() => handleRefreshSecret(app)}
                    onDelete={() => { setDeleteError(null); setConfirmDeleteApp(app) }}
                  />
                ))}
              </div>
            </>
          )}
        </>
      )}

      {newSecret && (
        <SecretRevealBanner
          clientId={newSecret.clientId}
          clientSecret={newSecret.clientSecret}
          onDismiss={() => setNewSecret(null)}
        />
      )}

      <div className="editorial-divider my-12" />

      <NewApiSetupGuide />

      <AnimatePresence>
        {editingApp && (
          <EditOAuthAppModal
            app={editingApp}
            onClose={() => setEditingApp(null)}
            onSaved={handleUpdated}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmDeleteApp && (
          <DeleteOAuthAppDialog
            app={confirmDeleteApp}
            error={deleteError}
            onCancel={() => setConfirmDeleteApp(null)}
            onConfirm={() => handleDelete(confirmDeleteApp)}
          />
        )}
      </AnimatePresence>
    </motion.div>
  )
}

function OAuthManagementCard({
  app,
  index,
  disabled,
  onToggle,
  onEdit,
  onRefreshSecret,
  onDelete,
}: {
  app: AdminOAuthApp
  index: number
  disabled: boolean
  onToggle: () => void
  onEdit: () => void
  onRefreshSecret: () => void
  onDelete: () => void
}) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: index * 0.05, ease: [0.16, 1, 0.3, 1] }}
      className="group relative glass rounded-2xl p-6 md:p-7 overflow-hidden card-noise hover:border-starlight/30 transition-colors duration-700"
    >
      <div className="absolute -top-16 -right-16 w-56 h-56 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-1000 pointer-events-none"
        style={{ background: "radial-gradient(circle, rgba(212,182,140,0.14) 0%, transparent 60%)" }}
      />
      <div className="relative">
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-full border border-white/[0.08] bg-white/[0.02] flex items-center justify-center text-starlight">
              <Key size={16} weight="light" />
            </span>
            <div>
              <h3 className="text-display text-[18px] text-bone leading-tight">{app.name}</h3>
              {app.ownerEmail && <span className="text-[11.5px] text-bone/40 font-light">{app.ownerEmail}</span>}
            </div>
          </div>
          <span className={`inline-flex items-center gap-1.5 text-[11px] tracking-[0.18em] uppercase ${app.isActive ? "text-starlight/80" : "text-bone/35"}`}>
            {app.isActive ? <CheckCircle size={11} weight="fill" className="text-starlight" /> : <Circle size={11} weight="light" className="text-bone/35" />}
            {app.isActive ? "运行中" : "已停用"}
          </span>
        </div>

        {app.description && (
          <p className="text-bone/50 text-[12.5px] leading-[1.7] font-light mb-4 line-clamp-2">{app.description}</p>
        )}

        <div className="flex flex-wrap gap-1.5 mb-4">
          {app.scopes.slice(0, 4).map((s, i) => (
            <span key={`${s}-${i}`} className="text-[10px] font-mono uppercase tracking-[0.16em] px-1.5 py-0.5 rounded border border-white/[0.06] bg-white/[0.02] text-bone/50">
              {SCOPE_LABELS[s]?.name.split(" · ")[0] ?? s}
            </span>
          ))}
          {app.scopes.length > 4 && <span className="text-[10px] font-mono text-bone/30">+{app.scopes.length - 4}</span>}
        </div>

        <div className="pt-4 border-t border-white/[0.04] flex items-center justify-between">
          <div className="text-mono-cosmic text-bone/25 text-[10.5px]">
            <span>Client ID</span>
            <span className="ml-2 text-bone/40">{app.clientId.slice(0, 12)}…</span>
          </div>
          <div className="text-mono-cosmic text-bone/25 text-[10.5px]">
            {app.createdAt ? new Date(app.createdAt).toLocaleDateString("zh-CN") : "—"}
          </div>
        </div>

        <fieldset disabled={disabled} className="pt-3 mt-3 border-t border-white/[0.04] flex items-center gap-2 flex-wrap disabled:opacity-50">
          <button
            onClick={onToggle}
            className={`inline-flex items-center gap-1.5 h-7 px-3 rounded-lg text-[11px] tracking-wide transition-all duration-300 border ${
              app.isActive
                ? "border-starlight/20 bg-starlight/[0.06] text-starlight/70 hover:bg-starlight/[0.12]"
                : "border-white/[0.08] bg-white/[0.02] text-bone/45 hover:text-bone/70 hover:border-white/[0.16]"
            }`}
          >
            {app.isActive ? "停用" : "启用"}
          </button>
          <button
            onClick={onEdit}
            className="inline-flex items-center gap-1.5 h-7 px-3 rounded-lg border border-white/[0.08] bg-white/[0.02] text-[11px] text-bone/45 hover:text-bone/70 hover:border-white/[0.16] transition-all duration-300"
          >
            <PencilSimpleLine size={11} weight="light" />
            编辑
          </button>
          <button
            onClick={onRefreshSecret}
            className="inline-flex items-center gap-1.5 h-7 px-3 rounded-lg border border-white/[0.08] bg-white/[0.02] text-[11px] text-bone/45 hover:text-bone/70 hover:border-white/[0.16] transition-all duration-300"
          >
            <ArrowsClockwise size={11} weight="light" />
            刷新密钥
          </button>
          <button
            onClick={onDelete}
            className="inline-flex items-center gap-1.5 h-7 px-3 rounded-lg border border-starlight/10 bg-starlight/[0.02] text-[11px] text-starlight/60 hover:text-starlight hover:border-starlight/30 hover:bg-starlight/[0.06] transition-all duration-300"
          >
            <Trash size={11} weight="light" />
            销毁
          </button>
        </fieldset>
      </div>
    </motion.div>
  )
}

function MetricsTab({
  metrics,
  loading,
  error,
  onRefresh,
}: {
  metrics: SystemMetrics | null
  loading: boolean
  error: string | null
  onRefresh: () => void
}) {
  const reduce = useReducedMotion()

  if (!metrics) {
    if (error) return <LoadError message={error} retry={onRefresh} />
    return (
      <div role="status" aria-label="正在加载指标" className="flex items-center justify-center py-20">
        <ArrowsClockwise size={18} weight="light" className="text-starlight animate-spin" />
      </div>
    )
  }

  return (
    <motion.div
      key="metrics"
      initial={reduce ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="flex items-center justify-between mb-10">
        <div>
          <div className="flex items-center gap-3 mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)]" />
            <span className="text-mono-cosmic text-bone/45">系统指标</span>
          </div>
          <h1 className="text-display text-[clamp(2rem,4vw,3rem)] leading-[1.08] tracking-[-0.03em] text-bone mb-3">
            天象观测。
          </h1>
        </div>
        <button
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 h-9 px-4 rounded-full border border-white/[0.08] bg-white/[0.02] text-bone/55 hover:text-bone hover:border-white/[0.16] transition-all duration-500 text-[12px]"
        >
          <ArrowsClockwise size={13} weight="light" />
          <span>刷新</span>
        </button>
      </div>
      {error && <LoadError message={error} retry={onRefresh} />}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-5 mb-12">
        <StatCard label="待激活" value={metrics.usersByStatus?.pending ?? 0} />
        <StatCard label="已激活" value={metrics.usersByStatus?.active ?? 0} />
        <StatCard label="已禁用" value={metrics.usersByStatus?.disabled ?? 0} />
      </div>

      <SectionEyebrow label="每日新增用户" />
      <div className="glass rounded-2xl p-6 mb-10 card-noise relative overflow-hidden">
        <MiniBarChart data={metrics.usersByDay ?? []} />
      </div>

      <SectionEyebrow label="每日新增 OAuth 应用" />
      <div className="glass rounded-2xl p-6 mb-10 card-noise relative overflow-hidden">
        <MiniBarChart data={metrics.oauthAppsByDay ?? []} />
      </div>

      <SectionEyebrow label="实时" />
      <div className="glass rounded-2xl p-6 card-noise relative overflow-hidden">
        <div className="flex items-center gap-4">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)] animate-pulse" />
          <span className="text-[14px] text-bone/80 font-light">{metrics.activeSessionsCount ?? 0} 个活跃会话</span>
        </div>
      </div>
    </motion.div>
  )
}

function SectionEyebrow({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 mb-6 mt-8 first:mt-0">
      <span className="w-8 h-px bg-starlight/60" />
      <span className="text-mono-cosmic text-bone/45">{label}</span>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { text: string; cls: string }> = {
    active: { text: "已激活", cls: "text-emerald-400/80 border-emerald-400/20 bg-emerald-400/5" },
    pending: { text: "待激活", cls: "text-aurora/80 border-aurora/20 bg-aurora/5" },
    disabled: { text: "已禁用", cls: "text-starlight-soft/80 border-starlight-soft/20 bg-starlight-soft/5" },
  }
  const c = config[status] ?? { text: status, cls: "text-bone/50 border-white/[0.06] bg-white/[0.02]" }
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10.5px] font-mono uppercase tracking-[0.14em] border ${c.cls}`}>
      {c.text}
    </span>
  )
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="glass rounded-2xl p-5 md:p-6 card-noise">
      <div className="text-mono-cosmic text-bone/40 mb-3">{label}</div>
      <div className="text-display text-[clamp(1.5rem,2.5vw,2rem)] text-bone leading-none">{value}</div>
    </div>
  )
}

function CreateOAuthAppForm({
  onCreated,
  onCancel,
}: {
  onCreated: (app: AdminOAuthApp) => void
  onCancel: () => void
}) {
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [redirectUri, setRedirectUri] = useState("")
  const [redirectUrisExtra, setRedirectUrisExtra] = useState("")
  const [scopes, setScopes] = useState<string[]>(["profile", "email"])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<AdminOAuthApp | null>(null)
  const [createdSecret, setCreatedSecret] = useState<string | null>(null)

  const canSubmit = name.trim().length > 0 && redirectUri.trim().length > 0 && scopes.length > 0 && !submitting

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setSubmitting(true)
    setError(null)
    try {
      const res = await adminApi.createOAuthApp({
        name: name.trim(),
        description: description.trim(),
        redirectUri: redirectUri.trim(),
        redirectUris: redirectUrisExtra.split("\n").map((s) => s.trim()).filter(Boolean),
        scopes,
      })
      setCreated(res.data)
      setCreatedSecret(res.data.clientSecret)
      onCreated(res.data)
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "锻造失败，请稍后重试"
      setError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  if (created && createdSecret) {
    return (
      <div className="glass rounded-2xl p-8 card-noise relative overflow-hidden mb-8">
        <div className="absolute -top-20 -right-20 w-72 h-72 rounded-full pointer-events-none opacity-60"
          style={{ background: "radial-gradient(circle, rgba(212,182,140,0.15) 0%, transparent 60%)" }}
        />
        <div className="relative">
          <div className="flex items-center gap-3 mb-5">
            <span className="w-8 h-px bg-starlight/60" />
            <span className="text-mono-cosmic text-starlight/80">已铸 · 落印完成</span>
          </div>
          <h3 className="text-display text-[22px] text-bone mb-2">
            <span className="italic font-light text-starlight/90">「{created.name}」</span> 的密钥已在掌中。
          </h3>
          <p className="text-bone/55 text-[13px] font-light leading-[1.8] mb-6">
            client_id 可随时查看；client_secret 仅在本次完整呈现，请妥善抄录。
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
              <div className="text-mono-cosmic text-bone/45 mb-2">client_id</div>
              <div className="font-mono text-[12px] text-bone/85 break-all select-all">{created.clientId}</div>
            </div>
            <div className="rounded-xl border border-starlight/20 bg-starlight/[0.04] p-4">
              <div className="text-mono-cosmic text-starlight/70 mb-2">client_secret · 仅此一次</div>
              <div className="font-mono text-[12px] text-bone/85 break-all select-all">{createdSecret}</div>
            </div>
          </div>
          <div className="mt-6 flex justify-end">
            <button
              onClick={onCancel}
              className="inline-flex items-center gap-2 h-9 px-5 rounded-full text-[12px] font-medium tracking-wide bg-starlight text-void transition-all duration-500"
            >
              <Check size={13} weight="light" />
              已妥善保管
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="glass rounded-2xl p-8 card-noise relative overflow-hidden mb-8">
      <div className="absolute -top-20 -right-20 w-72 h-72 rounded-full pointer-events-none opacity-60"
        style={{ background: "radial-gradient(circle, rgba(184,168,217,0.12) 0%, transparent 60%)" }}
      />
      <div className="relative">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <span className="w-1.5 h-1.5 rounded-full bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)]" />
            <span className="text-mono-cosmic text-bone/55">新铸 · 锻造新星图仪</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-bone/40 hover:text-bone transition-colors duration-500"
          >
            <X size={16} weight="light" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-mono-cosmic text-bone/40 mb-2.5">
              名称 <Asterisk size={9} weight="bold" className="text-starlight/70 inline" />
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如 · new-api"
              maxLength={64}
              className="w-full h-12 px-4 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[14px] text-bone placeholder:text-bone/30 focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500 font-light"
            />
          </div>
          <div>
            <label className="block text-mono-cosmic text-bone/40 mb-2.5">
              回调地址 <Asterisk size={9} weight="bold" className="text-starlight/70 inline" />
            </label>
            <input
              type="url"
              value={redirectUri}
              onChange={(e) => setRedirectUri(e.target.value)}
              placeholder="https://your-app.com/oauth/callback"
              className="w-full h-12 px-4 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[13.5px] text-bone placeholder:text-bone/30 focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500 font-mono"
            />
            <label className="block text-mono-cosmic text-bone/40 mt-4 mb-2.5">
              额外回调地址 · 可选，每行一个
            </label>
            <textarea
              value={redirectUrisExtra}
              onChange={(e) => setRedirectUrisExtra(e.target.value)}
              rows={2}
              placeholder={"https://mirror.example.com/oauth/callback\nhttps://backup.example.com/cb"}
              className="w-full px-4 py-3 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[13px] text-bone placeholder:text-bone/30 focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500 font-mono leading-[1.7] resize-none"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-mono-cosmic text-bone/40 mb-2.5">描述</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              maxLength={240}
              placeholder="一句话讲清它要做的事"
              className="w-full px-4 py-3 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[14px] text-bone placeholder:text-bone/30 focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500 font-light leading-[1.7] resize-none"
            />
          </div>
          <div className="md:col-span-2">
            <div className="flex items-center justify-between mb-3.5">
              <label className="text-mono-cosmic text-bone/40">
                权限范围 · 至少选一项 <Asterisk size={9} weight="bold" className="text-starlight/70 inline ml-1" />
              </label>
              <span className="text-mono-cosmic text-bone/30">{scopes.length} 选中</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {["profile", "email", "read:mail", "write:mail"].map((s) => {
                const label = SCOPE_LABELS[s]
                const selected = scopes.includes(s)
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setScopes((prev) => prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s])}
                    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-[11px] font-mono uppercase tracking-[0.12em] border transition-all duration-300 ${
                      selected
                        ? "border-starlight/30 bg-starlight/[0.08] text-starlight"
                        : "border-white/[0.06] bg-white/[0.02] text-bone/40 hover:border-white/[0.16]"
                    }`}
                  >
                    {selected && <Check size={10} weight="bold" />}
                    {label?.name.split(" · ")[0] ?? s}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-starlight/30 bg-starlight/[0.04] p-3 text-[12.5px] text-bone/70 leading-[1.7] font-light">
            {error}
          </div>
        )}

        <div className="mt-6 flex items-center justify-between">
          <span className="text-[12px] text-bone/40 font-light">锻造后，client_secret 将仅出现一次。</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="h-9 px-4 rounded-full text-[12px] text-bone/45 hover:text-bone transition-colors duration-500"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center gap-2 h-9 px-5 rounded-full text-[12px] font-medium tracking-wide bg-starlight text-void transition-all duration-500 disabled:opacity-40"
            >
              {submitting ? "铸造中…" : "铸造 · 落印"}
              <ArrowUpRight size={12} weight="light" />
            </button>
          </div>
        </div>
      </div>
    </form>
  )
}

function EditOAuthAppModal({
  app,
  onClose,
  onSaved,
}: {
  app: AdminOAuthApp
  onClose: () => void
  onSaved: (app: AdminOAuthApp) => void
}) {
  const [name, setName] = useState(app.name)
  const [description, setDescription] = useState(app.description)
  const [redirectUri, setRedirectUri] = useState(app.redirectUri)
  const [redirectUrisExtra, setRedirectUrisExtra] = useState(
    (app.redirectUris ?? []).join("\n")
  )
  const [scopes, setScopes] = useState<string[]>(app.scopes)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canSubmit = name.trim().length > 0 && redirectUri.trim().length > 0 && scopes.length > 0 && !saving

  const onSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setSaving(true)
    setError(null)
    try {
      const res = await adminApi.updateOAuthApp(app.id, {
        name: name.trim(),
        description: description.trim(),
        redirectUri: redirectUri.trim(),
        redirectUris: redirectUrisExtra.split("\n").map((s) => s.trim()).filter(Boolean),
        scopes,
      })
      onSaved(res.data)
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "更新失败"
      setError(msg)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 20 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
      >
        <div className="glass-strong rounded-2xl p-8 max-w-lg w-full card-noise relative overflow-hidden">
          <div className="absolute -top-20 -right-20 w-72 h-72 rounded-full pointer-events-none opacity-60"
            style={{ background: "radial-gradient(circle, rgba(212,182,140,0.15) 0%, transparent 60%)" }}
          />
          <div className="relative">
            <button onClick={onClose} className="absolute top-0 right-0 text-bone/40 hover:text-bone transition-colors duration-500">
              <X size={16} weight="light" />
            </button>
            <div className="flex items-center gap-3 mb-5">
              <span className="w-1.5 h-1.5 rounded-full bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)]" />
              <span className="text-mono-cosmic text-bone/55">编辑 · {app.name}</span>
            </div>
            <form onSubmit={onSave} className="space-y-5">
              <div>
                <label className="block text-mono-cosmic text-bone/40 mb-2">名称</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-11 px-4 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[14px] text-bone focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500 font-light"
                />
              </div>
              <div>
                <label className="block text-mono-cosmic text-bone/40 mb-2">描述</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  className="w-full px-4 py-3 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[14px] text-bone focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500 font-light resize-none"
                />
              </div>
              <div>
                <label className="block text-mono-cosmic text-bone/40 mb-2">回调地址</label>
                <input
                  type="url"
                  value={redirectUri}
                  onChange={(e) => setRedirectUri(e.target.value)}
                  className="w-full h-11 px-4 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[13px] text-bone font-mono focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500"
                />
                <label className="block text-mono-cosmic text-bone/40 mt-4 mb-2">
                  额外回调地址 · 可选，每行一个
                </label>
                <textarea
                  value={redirectUrisExtra}
                  onChange={(e) => setRedirectUrisExtra(e.target.value)}
                  rows={2}
                  placeholder={"https://mirror.example.com/oauth/callback"}
                  className="w-full px-4 py-3 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[12.5px] text-bone placeholder:text-bone/30 font-mono focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500 leading-[1.7] resize-none"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-mono-cosmic text-bone/40">权限</label>
                  <span className="text-mono-cosmic text-bone/30">{scopes.length} 选中</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {["profile", "email", "read:mail", "write:mail"].map((s) => {
                    const label = SCOPE_LABELS[s]
                    const selected = scopes.includes(s)
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setScopes((prev) => prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s])}
                        className={`inline-flex items-center gap-1.5 h-7 px-3 rounded-lg text-[10.5px] font-mono uppercase tracking-[0.12em] border transition-all duration-300 ${
                          selected
                            ? "border-starlight/30 bg-starlight/[0.08] text-starlight"
                            : "border-white/[0.06] bg-white/[0.02] text-bone/40 hover:border-white/[0.16]"
                        }`}
                      >
                        {selected && <Check size={9} weight="bold" />}
                        {label?.name.split(" · ")[0] ?? s}
                      </button>
                    )
                  })}
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-starlight/30 bg-starlight/[0.04] p-3 text-[12px] text-bone/70 font-light">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-4 rounded-full text-[12px] text-bone/45 hover:text-bone transition-colors duration-500"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="inline-flex items-center gap-2 h-9 px-5 rounded-full text-[12px] font-medium tracking-wide bg-starlight text-void transition-all duration-500 disabled:opacity-40"
                >
                  {saving ? "保存中…" : "保存"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </motion.div>
    </>
  )
}

function DeleteOAuthAppDialog({
  app,
  error,
  onCancel,
  onConfirm,
}: {
  app: AdminOAuthApp
  error: string | null
  onCancel: () => void
  onConfirm: () => Promise<void>
}) {
  const [typed, setTyped] = useState("")
  const [busy, setBusy] = useState(false)

  const onDoDelete = async () => {
    setBusy(true)
    await onConfirm()
    setBusy(false)
  }

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={busy ? undefined : onCancel}
        className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
      />
      <motion.div
        initial={{ y: 12, scale: 0.98, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        exit={{ y: 8, scale: 0.98, opacity: 0 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="fixed inset-0 z-50 flex items-center justify-center p-5"
      >
        <div className="relative w-full max-w-md glass-strong rounded-3xl p-8 overflow-hidden card-noise">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="absolute top-5 right-5 text-bone/40 hover:text-bone transition-colors duration-500"
          >
            <X size={14} weight="light" />
          </button>
          <div className="text-mono-cosmic text-starlight/80 mb-4">销毁 · 不可逆</div>
          <h3 className="text-display text-[22px] leading-[1.2] text-bone mb-3">
            确认销毁「{app.name}」？
          </h3>
          <p className="text-bone/60 text-[13.5px] leading-[1.85] font-light mb-5">
            此动作不可撤销 — 该 client_secret 与所有已签发的 access_token 将立即失效。
          </p>
          <label className="block text-mono-cosmic text-bone/40 mb-2.5">
            输入应用名以确认
          </label>
          <input
            type="text"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={app.name}
            className="w-full h-11 px-4 rounded-xl border border-white/[0.08] bg-white/[0.02] text-[14px] text-bone placeholder:text-bone/30 focus:outline-none focus:border-starlight/40 focus:bg-white/[0.04] transition-all duration-500 font-light"
          />
          {error && <p role="alert" className="mt-3 text-sm text-starlight">{error}</p>}
          <div className="mt-6 flex items-center justify-end gap-3">
            <button
              onClick={onCancel}
              disabled={busy}
              className="h-9 px-4 rounded-full text-[12px] text-bone/45 hover:text-bone transition-colors duration-500"
            >
              取消
            </button>
            <button
              onClick={onDoDelete}
              disabled={typed !== app.name || busy}
              className="inline-flex items-center gap-2 h-9 px-5 rounded-full text-[12px] font-medium tracking-wide bg-starlight/80 text-void transition-all duration-500 disabled:opacity-40"
            >
              <Trash size={13} weight="light" />
              {busy ? "销毁中…" : "确认销毁"}
            </button>
          </div>
        </div>
      </motion.div>
    </>
  )
}

function SecretRevealBanner({
  clientId,
  clientSecret,
  onDismiss,
}: {
  clientId: string
  clientSecret: string
  onDismiss: () => void
}) {
  const [copied, setCopied] = useState<"id" | "secret" | null>(null)

  const copy = async (text: string, which: "id" | "secret") => {
    await navigator.clipboard.writeText(text)
    setCopied(which)
    setTimeout(() => setCopied(null), 2000)
  }

  return (
    <div className="glass rounded-2xl p-6 card-noise relative overflow-hidden mb-8 border border-starlight/20">
      <div className="absolute -top-16 -right-16 w-56 h-56 rounded-full pointer-events-none opacity-50"
        style={{ background: "radial-gradient(circle, rgba(212,182,140,0.14) 0%, transparent 60%)" }}
      />
      <div className="relative">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <span className="w-1.5 h-1.5 rounded-full bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)] animate-pulse" />
            <span className="text-mono-cosmic text-starlight/80">新密钥已生成</span>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="text-bone/40 hover:text-bone transition-colors duration-500"
          >
            <X size={14} weight="light" />
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-mono-cosmic text-bone/40 text-[10px]">client_id</span>
              <button onClick={() => copy(clientId, "id")} className="text-bone/30 hover:text-bone transition-colors duration-300">
                <Copy size={11} weight="light" />
              </button>
            </div>
            <div className="font-mono text-[12px] text-bone/75 break-all select-all">{clientId}</div>
            {copied === "id" && <span className="text-[10px] text-starlight/70 mt-1">已复制</span>}
          </div>
          <div className="rounded-xl border border-starlight/20 bg-starlight/[0.04] p-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-mono-cosmic text-starlight/70 text-[10px]">client_secret · 仅此一次</span>
              <button onClick={() => copy(clientSecret, "secret")} className="text-starlight/50 hover:text-starlight transition-colors duration-300">
                <Copy size={11} weight="light" />
              </button>
            </div>
            <div className="font-mono text-[12px] text-bone/85 break-all select-all">{clientSecret}</div>
            {copied === "secret" && <span className="text-[10px] text-starlight/70 mt-1">已复制</span>}
          </div>
        </div>
      </div>
    </div>
  )
}

function EditUserModal({
  user,
  onClose,
  onSave,
  saving,
}: {
  user: AdminUser
  onClose: () => void
  onSave: (id: number, payload: Partial<AdminUser>) => void
  saving: boolean
}) {
  const [status, setStatus] = useState(user.status)
  const [isStaff, setIsStaff] = useState(user.is_staff)
  const [isActive, setIsActive] = useState(user.is_active)

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 20 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
      >
        <div className="glass-strong rounded-2xl p-8 max-w-md w-full card-noise relative overflow-hidden">
          <div className="absolute -top-20 -right-20 w-72 h-72 rounded-full pointer-events-none opacity-60"
            style={{ background: "radial-gradient(circle, rgba(212,182,140,0.15) 0%, transparent 60%)" }}
          />
          <div className="relative">
            <h2 className="text-display text-xl text-bone mb-6">编辑用户</h2>
            <div className="text-[13px] text-bone/70 font-light mb-6">{user.email}</div>

            <div className="space-y-5">
              <div>
                <label className="text-mono-cosmic text-bone/40 mb-2 block">状态</label>
                <div className="relative">
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as AdminUser["status"])}
                    className="w-full h-10 px-3 pr-9 rounded-xl border border-white/[0.08] bg-white/[0.02] text-bone text-[13px] focus:outline-none focus:border-starlight/40 transition-colors duration-500 appearance-none"
                  >
                    <option value="active">已激活</option>
                    <option value="pending">待激活</option>
                    <option value="disabled">已禁用</option>
                  </select>
                  <CaretDown size={12} weight="bold" className="absolute right-3 top-1/2 -translate-y-1/2 text-bone/40 pointer-events-none" />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[13px] text-bone/70">管理员权限</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isStaff}
                  onClick={() => setIsStaff(!isStaff)}
                  className={`relative w-12 h-7 rounded-full transition-colors duration-500 min-w-[44px] min-h-[28px] ${isStaff ? "bg-starlight" : "bg-white/[0.1]"}`}
                >
                  <span
                    className={`absolute top-1 w-5 h-5 rounded-full bg-bone transition-transform duration-500 ${isStaff ? "translate-x-[22px]" : "translate-x-1"}`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[13px] text-bone/70">账号启用</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isActive}
                  onClick={() => setIsActive(!isActive)}
                  className={`relative w-12 h-7 rounded-full transition-colors duration-500 min-w-[44px] min-h-[28px] ${isActive ? "bg-starlight" : "bg-white/[0.1]"}`}
                >
                  <span
                    className={`absolute top-1 w-5 h-5 rounded-full bg-bone transition-transform duration-500 ${isActive ? "translate-x-[22px]" : "translate-x-1"}`}
                  />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3 mt-8 pt-6 border-t border-white/[0.06]">
              <button
                onClick={() => onSave(user.id, { status, is_staff: isStaff, is_active: isActive })}
                disabled={saving}
                className="inline-flex items-center gap-2 h-10 px-6 rounded-full bg-bone text-void text-[12.5px] font-medium tracking-wide hover:bg-starlight transition-colors duration-500 disabled:opacity-40"
              >
                {saving && <ArrowsClockwise size={13} weight="light" className="animate-spin" />}
                <span>{saving ? "保存中…" : "保存"}</span>
              </button>
              <button onClick={onClose} className="text-[12.5px] text-bone/45 hover:text-bone transition-colors duration-500">
                取消
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </>
  )
}

function MiniBarChart({ data }: { data: { date: string; count: number }[] }) {
  if (!data || data.length === 0) {
    return <div className="text-bone/40 text-[12.5px] font-light py-8 text-center">暂无数据</div>
  }
  const max = Math.max(...data.map((d) => d.count), 1)
  const summary = data.map((d) => `${d.date}: ${d.count}`).join(", ")
  return (
    <div className="flex items-end gap-1 h-[120px]" role="img" aria-label={`趋势图: ${summary}`}>
      {data.map((d, i) => {
        const pct = (d.count / max) * 100
        return (
          <div key={`${d.date}-${i}`} className="flex-1 flex flex-col items-center gap-1">
            <div
              className="w-full rounded-t transition-all duration-500"
              style={{
                height: `${Math.max(pct, 2)}%`,
                background: `linear-gradient(180deg, rgba(212,182,140,0.6) 0%, rgba(212,182,140,0.15) 100%)`,
              }}
              title={`${d.date}: ${d.count}`}
              aria-hidden="true"
            />
          </div>
        )
      })}
    </div>
  )
}

function NewApiSetupGuide() {
  const [expanded, setExpanded] = useState(false)
  const oauthBase = typeof window !== "undefined"
    ? (process.env.NEXT_PUBLIC_OAUTH_BASE_URL?.replace(/\/$/, "") ?? "http://localhost:8000/oauth")
    : "http://localhost:8000/oauth"
  const apiBase = typeof window !== "undefined"
    ? (process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ?? "http://localhost:8000/api/v1")
    : "http://localhost:8000/api/v1"

  return (
    <div className="glass rounded-2xl overflow-hidden card-noise">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full p-6 md:p-8 text-left flex items-center justify-between group hover:bg-white/[0.02] transition-colors duration-500"
      >
        <div className="flex items-center gap-4">
          <span className="w-10 h-10 rounded-full border border-starlight/20 bg-starlight/5 flex items-center justify-center text-starlight">
            <Envelope size={16} weight="light" />
          </span>
          <div>
            <h3 className="text-display text-[18px] text-bone">让 new-api 接入 StarlightMail 登录</h3>
            <p className="text-bone/45 text-[12.5px] font-light mt-1">配置 new-api 使用 StarlightMail 作为自定义 OAuth 提供者</p>
          </div>
        </div>
        <CaretDown
          size={16}
          weight="light"
          className={`text-bone/40 transition-transform duration-500 ${expanded ? "rotate-180" : ""}`}
        />
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="px-6 md:px-8 pb-8 space-y-6">
              <div className="editorial-divider" />

              <div className="space-y-4">
                <h4 className="text-[13px] text-bone/70 font-medium tracking-wide">步骤一：在 StarlightMail 创建 OAuth 应用</h4>
                <p className="text-bone/55 text-[13px] font-light leading-[1.8]">
                  前往上方「锻造新星图仪」按钮，
                  创建一个新的 OAuth 应用。名称填 <code className="px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/[0.08] text-[12px] font-mono text-bone/70">new-api</code>，
                  Redirect URI 填写 new-api 的回调地址。
                </p>
              </div>

              <div className="space-y-4">
                <h4 className="text-[13px] text-bone/70 font-medium tracking-wide">步骤二：在 new-api 配置自定义 OAuth</h4>
                <p className="text-bone/55 text-[13px] font-light leading-[1.8]">
                  在 new-api 后台管理页面的 <strong>系统设置 → 自定义 OAuth</strong> 中，添加一个新提供者：
                </p>
                <div className="glass rounded-xl p-5 space-y-3 text-[12.5px] font-mono border border-white/[0.06]">
                  <ConfigRow label="Name" value="StarlightMail" />
                  <ConfigRow label="Slug" value="starlightmail" />
                  <ConfigRow label="Client ID" value="（来自步骤一创建的应用）" />
                  <ConfigRow label="Client Secret" value="（来自步骤一创建的应用）" />
                  <ConfigRow label="Authorization Endpoint" value={`${oauthBase}/authorize`} />
                  <ConfigRow label="Token Endpoint" value={`${oauthBase}/token`} />
                  <ConfigRow label="User Info Endpoint" value={`${oauthBase}/userinfo`} />
                  <ConfigRow label="Scopes" value="profile email" />
                  <ConfigRow label="User ID Field" value="sub" />
                  <ConfigRow label="Username Field" value="name" />
                  <ConfigRow label="Display Name Field" value="name" />
                  <ConfigRow label="Email Field" value="email" />
                  <ConfigRow label="Auth Style" value="1 (params)" />
                </div>
              </div>

              <div className="space-y-4">
                <h4 className="text-[13px] text-bone/70 font-medium tracking-wide">步骤三：验证</h4>
                <p className="text-bone/55 text-[13px] font-light leading-[1.8]">
                  new-api 登录页面将出现 <strong>StarlightMail</strong> 登录按钮，点击后跳转到 StarlightMail 进行授权，
                  授权成功后自动返回 new-api 完成登录。
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function ConfigRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-4 border-b border-white/[0.04] pb-2 last:border-none">
      <span className="text-bone/40 w-[180px] flex-shrink-0 text-[11px]">{label}</span>
      <span className="text-bone/70 text-[12px] break-all">{value}</span>
    </div>
  )
}
