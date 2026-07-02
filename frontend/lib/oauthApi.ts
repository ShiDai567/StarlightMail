/**
 * OAuth2 Provider 前端 API 封装
 *
 * ┌─────────────────────────────────────────────────────────────┐
 * │                    OAuth2 协议端点                           │
 * │  (由第三方应用后端调用，不经过前端)                            │
 * ├─────────────────────────────────────────────────────────────┤
 * │  POST /oauth/token       → 交换 token                       │
 * │  GET  /oauth/userinfo    → 获取用户信息                     │
 * └─────────────────────────────────────────────────────────────┘
 *
 * ┌─────────────────────────────────────────────────────────────┐
 * │                    前端授权流程                              │
 * │  (用户操作入口)                                             │
 * ├─────────────────────────────────────────────────────────────┤
 * │  GET  /oauth/authorize  → 获取授权信息（渲染确认页面）       │
 * │  POST /oauth/authorize  → 提交授权决策                      │
 * │                                                        │
 * │  GET  /api/v1/oauth/authorized → 我授权过的应用             │
 * │  POST /api/v1/oauth/authorized/<id>/revoke → 撤销授权     │
 * └─────────────────────────────────────────────────────────────┘
 *
 * OAuth 应用的创建/管理由管理员后台负责，见 adminApi.ts
 */

import { request, apiConfig } from "./api"

// ============================================================================
// 类型定义
// ============================================================================

/**
 * OAuth 应用信息
 */
export interface OAuthApp {
  id: string
  name: string
  description: string
  clientId: string
  clientSecret?: string  // 仅在创建时返回
  scopes: string[]
  redirectUri: string
  createdAt: string
  lastUsedAt?: string | null
  isActive: boolean
}

/**
 * 用户已授权的应用
 */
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

/**
 * 授权信息（GET /oauth/authorize 返回）
 */
export interface AuthorizeInfo {
  client_id: string
  client_name: string
  client_description?: string
  scopes: string[]
  redirect_uri: string
  state?: string
}

/**
 * Token 响应（POST /oauth/token 返回）
 */
export interface TokenResponse {
  access_token: string
  token_type: string
  expires_in: number
  refresh_token?: string
  scope?: string
}

/**
 * 用户信息（GET /oauth/userinfo 返回）
 */
export interface UserInfo {
  sub: string
  name?: string
  email?: string
  scope?: string
  [k: string]: unknown
}

// ============================================================================
// API 方法
// ============================================================================

export const oauthApi = {
  // ─────────────────────────────────────────────────────────────────────────
  // 授权流程（前端页面调用）
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * 获取授权信息
   *
   * GET /oauth/authorize?client_id=&redirect_uri=&scope=&state=&response_type=code
   *
   * 返回授权确认页需要的应用信息
   */
  fetchAuthorizeInfo(params: {
    client_id: string
    redirect_uri?: string
    scope?: string
    state?: string
    response_type?: string
  }): Promise<AuthorizeInfo> {
    return request<AuthorizeInfo>("/authorize", {
      base: "oauth",
      withAuth: false,
      query: {
        ...params,
        response_type: params.response_type || "code",
      },
    })
  },

  /**
   * 提交授权决策
   *
   * POST /oauth/authorize
   * Body: { client_id, redirect_uri, scope, state, approved }
   *
   * 用户点击"同意"或"拒绝"后调用
   * 返回 redirect_url，由前端执行跳转
   */
  submitAuthorization(payload: {
    client_id: string
    redirect_uri: string
    scope: string
    state?: string
    approved: boolean
  }): Promise<{ redirect_url: string }> {
    return request<{ redirect_url: string }>("/authorize", {
      method: "POST",
      base: "oauth",
      withAuth: true,
      body: payload,
    })
  },

  // ─────────────────────────────────────────────────────────────────────────
  // 用户授权管理（凭证台页面调用）
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * 获取我授权过的应用列表
   *
   * GET /api/v1/oauth/authorized
   */
  listAuthorized(): Promise<{ data: AuthorizedApp[] }> {
    return request<{ data: AuthorizedApp[] }>("/oauth/authorized")
  },

  /**
   * 撤销指定授权
   *
   * POST /api/v1/oauth/authorized/<id>/revoke
   */
  revokeAuthorization(authId: string): Promise<{ message: string }> {
    return request<{ message: string }>(`/oauth/authorized/${authId}/revoke`, {
      method: "POST",
    })
  },
}

// ============================================================================
// 第三方应用调用（协议端点）
// 注意：这些方法供前端演示使用，实际由第三方后端调用
// ============================================================================

export const oauthProtocol = {
  /**
   * 交换 Token
   *
   * POST /oauth/token
   * Body: { grant_type, code, client_id, client_secret, redirect_uri }
   *
   * 注意：此方法由第三方后端调用，前端通常不需要
   */
  exchangeCode(payload: {
    code: string
    client_id: string
    client_secret: string
    redirect_uri: string
  }): Promise<TokenResponse> {
    return request<TokenResponse>("/token", {
      method: "POST",
      base: "oauth",
      withAuth: false,
      body: { grant_type: "authorization_code", ...payload },
    })
  },

  /**
   * 刷新 Token
   *
   * POST /oauth/token
   * Body: { grant_type, refresh_token, client_id, client_secret }
   */
  refreshToken(payload: {
    refresh_token: string
    client_id: string
    client_secret: string
  }): Promise<TokenResponse> {
    return request<TokenResponse>("/token", {
      method: "POST",
      base: "oauth",
      withAuth: false,
      body: { grant_type: "refresh_token", ...payload },
    })
  },

  /**
   * 获取用户信息
   *
   * GET /oauth/userinfo
   * Headers: { Authorization: Bearer <access_token> }
   *
   * 注意：此方法由第三方后端调用，前端通常不需要
   */
  fetchUserInfo(accessToken: string): Promise<UserInfo> {
    return request<UserInfo>("/userinfo", {
      base: "oauth",
      withAuth: false,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  },
}

// ============================================================================
// 工具配置
// ============================================================================

export const oauthConfig = {
  oauthBase: apiConfig.oauthBase,
}

// ============================================================================
// Scope 配置
// ============================================================================

/** Scope 中文描述 */
export const SCOPE_LABELS: Record<string, { name: string; desc: string }> = {
  profile: { name: "profile · 身份", desc: "读取您的名字、头像" },
  email: { name: "email · 邮箱", desc: "读取您的主邮箱地址" },
  "read:mail": { name: "read:mail · 收件", desc: "代您阅读收件箱" },
  "write:mail": { name: "write:mail · 投递", desc: "代您发送信件" },
}

/** Scope 分组 */
export const SCOPE_GROUPS: { key: string; label: string; scopes: string[] }[] = [
  { key: "identity", label: "身份", scopes: ["profile", "email"] },
  { key: "mail", label: "邮件", scopes: ["read:mail", "write:mail"] },
]

/** 默认请求的 scopes */
export const DEFAULT_SCOPES = ["profile", "email"]
