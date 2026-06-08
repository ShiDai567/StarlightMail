/**
 * OAuth2 Provider API 封装。
 *
 * 端点（来自 backend/apps/oauth2/urls.py + user_views.py）：
 *  - GET   /oauth/authorize?client_id=&redirect_uri=&scope=&state=  → 授权信息
 *  - POST  /oauth/authorize  {client_id, redirect_uri, scope, state, approved} → { redirect_url }
 *  - POST  /oauth/token     {grant_type, code/refresh_token, client_id, client_secret, redirect_uri} → token
 *  - GET   /oauth/userinfo  → { sub, name, email, scope }
 *  - GET   /api/v1/oauth/apps                              → 我创建的应用列表
 *  - POST  /api/v1/oauth/apps                              → 创建
 *  - GET   /api/v1/oauth/apps/<id>                         → 详情
 *  - PUT   /api/v1/oauth/apps/<id>                         → 更新
 *  - DELETE/api/v1/oauth/apps/<id>                         → 删除
 *  - POST  /api/v1/oauth/apps/<id>/refresh                 → 刷新 client_secret
 *  - GET   /api/v1/oauth/authorized                        → 我授权过的第三方应用
 *  - POST  /api/v1/oauth/authorized/<id>/revoke            → 撤销授权
 */

import { request, apiConfig } from "./api"

export interface OAuthApp {
  id: string
  name: string
  description: string
  clientId: string
  clientSecret?: string
  scopes: string[]
  redirectUri: string
  createdAt: string
  lastUsedAt?: string | null
  isActive: boolean
}

export interface AuthorizedApp {
  id: string
  appId: string
  name: string
  description: string
  clientId: string
  scopes: string[]
  authorizedAt: string
  lastUsedAt?: string | null
}

export interface AuthorizeInfo {
  client_name: string
  scopes: string[]
  redirect_uri: string
  state: string
}

export interface TokenResponse {
  access_token: string
  token_type: string
  expires_in: number
  refresh_token?: string
  scope?: string
}

export interface UserInfo {
  sub: string
  name?: string
  email?: string
  scope?: string
  [k: string]: unknown
}

export const oauthApi = {
  // ── 协议端点（不需自己的 token） ───────────────────────
  fetchAuthorizeInfo(params: { client_id: string; redirect_uri: string; scope?: string; state?: string }) {
    return request<AuthorizeInfo>("/authorize", {
      base: "oauth",
      withAuth: false,
      query: { ...params, response_type: "code" },
    })
  },

  submitAuthorization(payload: {
    client_id: string
    redirect_uri: string
    scope: string
    state?: string
    approved: boolean
  }) {
    return request<{ redirect_url: string }>("/authorize", {
      method: "POST",
      base: "oauth",
      withAuth: true,
      body: payload,
    })
  },

  exchangeCode(payload: {
    code: string
    client_id: string
    client_secret: string
    redirect_uri: string
  }) {
    return request<TokenResponse>("/token", {
      method: "POST",
      base: "oauth",
      withAuth: false,
      body: { grant_type: "authorization_code", ...payload },
    })
  },

  refreshToken(payload: { refresh_token: string; client_id: string; client_secret: string }) {
    return request<TokenResponse>("/token", {
      method: "POST",
      base: "oauth",
      withAuth: false,
      body: { grant_type: "refresh_token", ...payload },
    })
  },

  fetchUserInfo(accessToken?: string) {
    return request<UserInfo>("/userinfo", {
      base: "oauth",
      withAuth: false,
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    })
  },

  // ── 用户管理端点（需 Bearer Token） ────────────────────
  listApps() {
    return request<{ data: OAuthApp[] }>("/oauth/apps")
  },

  createApp(payload: { name: string; description?: string; redirectUri: string; scopes: string[] }) {
    return request<{ data: OAuthApp }>("/oauth/apps", { method: "POST", body: payload })
  },

  getApp(id: string) {
    return request<{ data: OAuthApp }>(`/oauth/apps/${id}`)
  },

  updateApp(id: string, payload: Partial<Pick<OAuthApp, "name" | "description" | "redirectUri" | "scopes" | "isActive">>) {
    return request<{ data: OAuthApp }>(`/oauth/apps/${id}`, { method: "PUT", body: payload })
  },

  deleteApp(id: string) {
    return request<void>(`/oauth/apps/${id}`, { method: "DELETE" })
  },

  refreshSecret(id: string) {
    return request<{ data: { clientId: string; clientSecret: string } }>(
      `/oauth/apps/${id}/refresh`,
      { method: "POST" }
    )
  },

  listAuthorized() {
    return request<{ data: AuthorizedApp[] }>("/oauth/authorized")
  },

  revokeAuthorization(authId: string) {
    return request<{ message: string }>(`/oauth/authorized/${authId}/revoke`, {
      method: "POST",
    })
  },
}

export const oauthConfig = {
  oauthBase: apiConfig.oauthBase,
}

/** scope 的中文描述 — 在 UI 里展示 */
export const SCOPE_LABELS: Record<string, { name: string; desc: string }> = {
  profile: { name: "profile · 身份", desc: "读取您的名字、头像" },
  email: { name: "email · 邮箱", desc: "读取您的主邮箱地址" },
  "read:mail": { name: "read:mail · 收件", desc: "代您阅读收件箱" },
  "write:mail": { name: "write:mail · 投递", desc: "代您发送信件" },
}

export const SCOPE_GROUPS: { key: string; label: string; scopes: string[] }[] = [
  { key: "identity", label: "身份", scopes: ["profile", "email"] },
  { key: "mail", label: "邮件", scopes: ["read:mail", "write:mail"] },
]
