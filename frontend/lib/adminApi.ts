/**
 * Admin API 封装。
 *
 * 所有管理员端点使用 authType:"admin"，
 * 从 localStorage 读取 slm_admin_token 而非邮箱用户的 slm_token。
 *
 * 端点（来自 backend/apps/admin/）：
 *  - POST  /api/v1/admin/login              → AdminLoginResponse
 *  - POST  /api/v1/admin/logout              → { ok: boolean }
 *  - GET   /api/v1/admin/me                  → AdminMeResponse
 *  - GET   /api/v1/admin/dashboard           → DashboardStats
 *  - GET   /api/v1/admin/users?page&pageSize&search&status
 *                                                    → PaginatedUsers
 *  - GET   /api/v1/admin/users/<id>          → { data: AdminUser }
 *  - PUT   /api/v1/admin/users/<id>          → { data: AdminUser }
 *  - GET   /api/v1/admin/oauth-apps          → { data: AdminOAuthApp[] }
 *  - POST  /api/v1/admin/oauth-apps          → { data: AdminOAuthApp & clientSecret }
 *  - GET   /api/v1/admin/oauth-apps/<id>     → { data: AdminOAuthApp }
 *  - PUT   /api/v1/admin/oauth-apps/<id>     → { data: AdminOAuthApp }
 *  - DELETE/api/v1/admin/oauth-apps/<id>     → { ok: boolean }
 *  - POST  /api/v1/admin/oauth-apps/<id>/refresh → { data: { clientId, clientSecret } }
 *  - GET   /api/v1/admin/stats               → SystemMetrics
 */

import { request } from "./api"

// ---------------------------------------------------------------------------
// 类型
// ---------------------------------------------------------------------------

export interface AdminUser {
  id: number
  email: string
  nickname: string
  status: "pending" | "active" | "disabled"
  is_staff: boolean
  is_active: boolean
  created_at: string | null
  last_login_at: string | null
}

export interface AdminOAuthApp {
  id: string
  name: string
  description: string
  clientId: string
  clientSecret?: string
  scopes: string[]
  redirectUri: string
  redirectUris?: string[]
  ownerEmail: string
  createdAt: string
  lastUsedAt: string | null
  isActive: boolean
}

export interface DashboardStats {
  totalUsers: number
  activeUsers: number
  pendingUsers: number
  disabledUsers: number
  totalOAuthApps: number
  activeSessions: number
  totalAdminSessions?: number
}

export interface SystemMetrics {
  usersByStatus: { pending: number; active: number; disabled: number }
  usersByDay: { date: string; count: number }[]
  oauthAppsByDay: { date: string; count: number }[]
  activeSessionsCount: number
  activeAdminSessionsCount?: number
}

export interface PaginatedUsers {
  users: AdminUser[]
  total: number
  page: number
  pageSize: number
  hasMore: boolean
}

export interface AdminLoginResponse {
  access_token: string
  token_type: string
  expires_in: number
  username: string
  nickname: string
}

export interface AdminMeResponse {
  username: string
  nickname: string
  is_active: boolean
  last_login_at: string | null
  account_type: "admin"
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

export const adminApi = {
  login(payload: { username: string; password: string }) {
    return request<AdminLoginResponse>("/admin/login", {
      method: "POST",
      body: payload,
      withAuth: false,
    })
  },

  logout() {
    return request<{ ok: boolean }>("/admin/logout", {
      method: "POST",
      authType: "admin",
    })
  },

  me() {
    return request<AdminMeResponse>("/admin/me", { authType: "admin" })
  },

  getDashboard() {
    return request<DashboardStats>("/admin/dashboard", { authType: "admin" })
  },

  listUsers(opts?: { page?: number; pageSize?: number; search?: string; status?: string }) {
    return request<PaginatedUsers>("/admin/users", { query: opts as any, authType: "admin" })
  },

  getUser(id: number) {
    return request<{ data: AdminUser }>(`/admin/users/${id}`, { authType: "admin" })
  },

  updateUser(id: number, payload: Partial<Pick<AdminUser, "status" | "is_staff" | "is_active" | "nickname">>) {
    return request<{ data: AdminUser }>(`/admin/users/${id}`, { method: "PUT", body: payload, authType: "admin" })
  },

  listOAuthApps() {
    return request<{ data: AdminOAuthApp[] }>("/admin/oauth-apps", { authType: "admin" })
  },

  createOAuthApp(payload: { name: string; description?: string; redirectUri: string; redirectUris?: string[]; scopes: string[] }) {
    return request<{ data: AdminOAuthApp & { clientSecret: string } }>("/admin/oauth-apps", {
      method: "POST",
      body: payload,
      authType: "admin",
    })
  },

  getOAuthApp(id: string) {
    return request<{ data: AdminOAuthApp }>(`/admin/oauth-apps/${id}`, { authType: "admin" })
  },

  updateOAuthApp(id: string, payload: Partial<Pick<AdminOAuthApp, "name" | "description" | "redirectUri" | "redirectUris" | "scopes" | "isActive">>) {
    return request<{ data: AdminOAuthApp }>(`/admin/oauth-apps/${id}`, {
      method: "PUT",
      body: payload,
      authType: "admin",
    })
  },

  deleteOAuthApp(id: string) {
    return request<{ ok: boolean }>(`/admin/oauth-apps/${id}`, {
      method: "DELETE",
      authType: "admin",
    })
  },

  refreshOAuthAppSecret(id: string) {
    return request<{ data: { clientId: string; clientSecret: string } }>(
      `/admin/oauth-apps/${id}/refresh`,
      { method: "POST", authType: "admin" }
    )
  },

  getSystemMetrics() {
    // 后端返回 { data: { users_by_status, users_by_day_last_30d, ... } }（snake_case），
    // 这里统一归一化为前端 SystemMetrics 形状，并过滤空/缺日期的行。
    return request<{ data: Record<string, unknown> }>("/admin/stats", {
      authType: "admin",
    }).then(({ data }) => {
      const d = (data ?? {}) as Record<string, any>
      const status = (d.users_by_status ?? d.usersByStatus ?? {}) as Record<string, number>
      const pickDays = (key: string, camelKey: string): { date: string; count: number }[] => {
        const raw = (d[key] ?? d[camelKey] ?? []) as { date?: string | null; count?: number }[]
        const seen = new Set<string>()
        const out: { date: string; count: number }[] = []
        raw.forEach((row, idx) => {
          const date = row?.date ? String(row.date) : `day-${idx}`
          if (seen.has(date)) return
          seen.add(date)
          out.push({ date, count: Number(row?.count ?? 0) })
        })
        return out
      }
      return {
        usersByStatus: {
          pending: Number(status.pending ?? 0),
          active: Number(status.active ?? 0),
          disabled: Number(status.disabled ?? 0),
        },
        usersByDay: pickDays("users_by_day_last_30d", "usersByDay"),
        oauthAppsByDay: pickDays("oauth_apps_by_day_last_30d", "oauthAppsByDay"),
        activeSessionsCount: Number(d.active_sessions_count ?? d.activeSessionsCount ?? 0),
        activeAdminSessionsCount: Number(
          d.active_admin_sessions_count ?? d.activeAdminSessionsCount ?? 0
        ),
      } satisfies SystemMetrics
    })
  },
}
