import { DEMO_MODE } from "./demoMode"

/**
 * 基础 fetch 客户端。
 *
 * 职责：
 *  1. 统一 baseURL（从 NEXT_PUBLIC_API_BASE_URL / NEXT_PUBLIC_OAUTH_BASE_URL 读取）
 *  2. 自动注入 Bearer Token（从 localStorage.slm_token 读）
 *  3. 统一错误：抛 ApiError（code + message）
 *  4. 超时（AbortController，默认 15s）
 */

const API_BASE = (() => {
  if (typeof process !== "undefined" && process.env.NEXT_PUBLIC_API_BASE_URL) {
    return process.env.NEXT_PUBLIC_API_BASE_URL.replace(/\/$/, "")
  }
  // 默认走同源相对路径：开发由 Next rewrites 代理、生产由 nginx 反代，
  // 浏览器永远请求当前域名，从架构上消除跨域问题
  return "/api/v1"
})()

const OAUTH_BASE = (() => {
  if (typeof process !== "undefined" && process.env.NEXT_PUBLIC_OAUTH_BASE_URL) {
    return process.env.NEXT_PUBLIC_OAUTH_BASE_URL.replace(/\/$/, "")
  }
  return "/oauth"
})()

const TOKEN_KEY = "slm_token"
const COOKIE_NAME = "slm_token"

function setCookie(name: string, value: string, maxAge: number) {
  if (typeof document === "undefined") return
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; SameSite=Lax`
}
function removeCookie(name: string) {
  if (typeof document === "undefined") return
  document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax`
}

export type ApiErrorCode =
  | "NETWORK"
  | "TIMEOUT"
  | "INVALID_JSON"
  | "AUTH_FAILED"
  | "INVALID_TOKEN"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "HTTP_4XX"
  | "HTTP_5XX"
  | "UNKNOWN"

export class ApiError extends Error {
  code: ApiErrorCode
  status: number
  payload: unknown

  constructor(code: ApiErrorCode, message: string, status: number, payload?: unknown) {
    super(message)
    this.name = "ApiError"
    this.code = code
    this.status = status
    this.payload = payload
  }
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null
  return window.localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string | null) {
  if (typeof window === "undefined") return
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token)
    // 同步写入 cookie，供 middleware 做服务端路由守卫
    setCookie(COOKIE_NAME, token, 30 * 24 * 60 * 60)
  } else {
    window.localStorage.removeItem(TOKEN_KEY)
    removeCookie(COOKIE_NAME)
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH"
  body?: unknown
  query?: Record<string, string | number | boolean | undefined>
  /** 覆盖默认 base，OAuth 端点用 */
  base?: "api" | "oauth"
  /** 是否注入 Bearer Token，OAuth token 端点不需要 */
  withAuth?: boolean
  /** 认证来源：mail 使用 slm_token，admin 使用 slm_admin_token */
  authType?: "mail" | "admin"
  /** 超时毫秒，默认 15s */
  timeoutMs?: number
  /** 额外请求头（覆盖默认） */
  headers?: Record<string, string>
}

/**
 * 后端 Django 路由约定带尾斜杠（APPEND_SLASH 对 POST 不生效，
 * 缺斜杠的 POST 会直接 404），这里统一在路径末尾补 "/"。
 * 后端同时配有 OptionalSlashMiddleware，两种形式都能命中。
 */
function ensureTrailingSlash(p: string): string {
  if (p.endsWith("/")) return p
  const lastSegment = p.slice(p.lastIndexOf("/") + 1)
  // 最后一段形似文件名（含 "."，如 .well-known）时保持原样
  if (lastSegment.includes(".")) return p
  return `${p}/`
}

function buildUrl(base: string, path: string, query?: RequestOptions["query"]): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`

  // 同源相对模式（如 "/api/v1"）：交给 Next.js rewrites 代理转发，浏览器侧不产生跨域请求
  if (!base.startsWith("http") && !path.startsWith("http")) {
    let qs = ""
    if (query) {
      const params = new URLSearchParams()
      for (const [k, v] of Object.entries(query)) {
        if (v === undefined || v === null) continue
        params.set(k, String(v))
      }
      qs = params.toString()
    }
    return `${base.replace(/\/$/, "")}${ensureTrailingSlash(cleanPath)}${qs ? `?${qs}` : ""}`
  }

  const url = path.startsWith("http") ? new URL(path) : new URL(base + ensureTrailingSlash(cleanPath))
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null) continue
      url.searchParams.set(k, String(v))
    }
  }
  return url.toString()
}

// ---------------------------------------------------------------------------
// 401 统一处理：清除凭证 + 广播失效事件 + 自动跳转登录
// ---------------------------------------------------------------------------

export const AUTH_EXPIRED_EVENT = "slm:unauthorized"

/** 邮箱用户的伴随存储键（与 useAuth 保持一致） */
const AUTH_COMPANION_KEYS = ["slm_email", "slm_token_exp", "slm_status", "slm_token"]

let redirectingAt = 0

function isOnAuthPage(): boolean {
  if (typeof window === "undefined") return false
  const p = window.location.pathname
  return p.startsWith("/auth/")
}

/**
 * token 被后端判定失效（401）时的统一出口：
 *   1. 清除对应凭证与伴随状态
 *   2. 广播 slm:unauthorized（useAuth/useAdminAuth 监听以同步 React 状态）
 *   3. 不在登录页时，携带 redirect 参数跳转对应登录页（5s 去重防抖）
 */
function handleUnauthorized(authType: "mail" | "admin") {
  if (authType === "admin") {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("slm_admin_token")
      window.localStorage.removeItem("slm_admin_user")
    }
    removeCookie("slm_admin_token")
  } else {
    setToken(null)
    if (typeof window !== "undefined") {
      for (const k of AUTH_COMPANION_KEYS) window.localStorage.removeItem(k)
    }
  }

  if (typeof window === "undefined") return
  try {
    window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT, { detail: { authType } }))
  } catch {}

  if (isOnAuthPage()) return
  const now = Date.now()
  if (now - redirectingAt < 5000) return
  redirectingAt = now

  const target =
    authType === "admin" ? "/auth/admin-login" : "/auth/login"
  const next = encodeURIComponent(
    window.location.pathname + window.location.search
  )
  const reason = authType === "admin" ? "" : "&reason=expired"
  window.location.assign(`${target}?redirect=${next}${reason}`)
}

export async function request<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  if (DEMO_MODE) throw new ApiError("NETWORK", "演示模式不连接后端", 0)
  const {
    method = "GET",
    body,
    query,
    base = "api",
    withAuth = true,
    authType = "mail",
    timeoutMs = 15000,
    headers: extraHeaders,
  } = opts

  const url = buildUrl(base === "oauth" ? OAUTH_BASE : API_BASE, path, query)
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(extraHeaders ?? {}),
  }
  if (body !== undefined && !headers["Content-Type"]) headers["Content-Type"] = "application/json"
  if (withAuth && !headers["Authorization"]) {
    const t = authType === "admin"
      ? (typeof window !== "undefined" ? window.localStorage.getItem("slm_admin_token") : null)
      : getToken()
    if (t) headers["Authorization"] = `Bearer ${t}`
  }

  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: "include",
      signal: controller.signal,
    })
  } catch (e) {
    window.clearTimeout(timer)
    if ((e as Error).name === "AbortError") {
      throw new ApiError("TIMEOUT", "请求超时", 0)
    }
    throw new ApiError("NETWORK", "网络连接失败", 0)
  }
  window.clearTimeout(timer)

  // 204 No Content
  if (res.status === 204) return undefined as T

  let payload: unknown = null
  const text = await res.text()
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      throw new ApiError("INVALID_JSON", "响应格式错误", res.status, text)
    }
  }

  if (!res.ok) {
    const obj = (payload ?? {}) as { error?: string; message?: string; error_description?: string }
    const code = mapStatusToCode(res.status, obj.error)
    const message = obj.message || obj.error_description || obj.error || `请求失败 (${res.status})`
    if (res.status === 401) {
      // 统一出口：清凭证 + 广播失效事件 + 自动跳转登录（携带回跳地址）
      handleUnauthorized(authType)
    }
    throw new ApiError(code, message, res.status, payload)
  }

  return payload as T
}

export async function requestBlob(path: string): Promise<Blob> {
  if (DEMO_MODE) throw new ApiError("NETWORK", "演示模式不连接后端", 0)
  const token = getToken()
  if (!token) throw new Error("登录已过期，请重新登录")
  const response = await fetch(buildUrl(API_BASE, path), {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) {
    const detail = await response.json().catch(() => null)
    throw new Error(detail?.message || `下载失败 (${response.status})`)
  }
  return response.blob()
}

function mapStatusToCode(status: number, errorCode?: string): ApiErrorCode {
  if (status === 401) {
    if (errorCode === "invalid_client" || errorCode === "invalid_grant") return "AUTH_FAILED"
    return "INVALID_TOKEN"
  }
  if (status === 403) return "FORBIDDEN"
  if (status === 404) return "NOT_FOUND"
  if (status >= 500) return "HTTP_5XX"
  return "HTTP_4XX"
}

export const apiConfig = {
  apiBase: API_BASE,
  oauthBase: OAUTH_BASE,
  tokenKey: TOKEN_KEY,
}

// ---------------------------------------------------------------------------
// 媒体文件 URL 拼接
// ---------------------------------------------------------------------------

const MEDIA_BASE = (() => {
  if (typeof process !== "undefined" && process.env.NEXT_PUBLIC_MEDIA_BASE_URL) {
    return process.env.NEXT_PUBLIC_MEDIA_BASE_URL.replace(/\/$/, "")
  }
  return ""
})()

/** 将数据库中的相对路径拼接为完整 URL */
export function mediaUrl(relativePath: string): string {
  if (!relativePath) return ""
  if (relativePath.startsWith("http")) return relativePath
  return `${MEDIA_BASE}/${relativePath.replace(/^\//, "")}`
}

// ---------------------------------------------------------------------------
// FormData 上传（头像等文件上传场景）
// ---------------------------------------------------------------------------

export async function requestUpload<T = unknown>(
  path: string,
  formData: FormData,
  opts: Omit<RequestOptions, "body"> = {}
): Promise<T> {
  if (DEMO_MODE) throw new ApiError("NETWORK", "演示模式不连接后端", 0)
  const {
    base = "api",
    withAuth = true,
    authType = "mail",
    timeoutMs = 30000,
    headers: extraHeaders,
  } = opts

  const url = buildUrl(base === "oauth" ? OAUTH_BASE : API_BASE, path)
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)

  const headers: Record<string, string> = {
    ...(extraHeaders ?? {}),
  }
  // 不设置 Content-Type，让浏览器自动设置 multipart boundary
  if (withAuth && !headers["Authorization"]) {
    const t = getToken()
    if (t) headers["Authorization"] = `Bearer ${t}`
  }

  let res: Response
  try {
    res = await fetch(url, {
      method: "POST",
      headers,
      body: formData,
      credentials: "include",
      signal: controller.signal,
    })
  } catch (e) {
    window.clearTimeout(timer)
    if ((e as Error).name === "AbortError") {
      throw new ApiError("TIMEOUT", "请求超时", 0)
    }
    throw new ApiError("NETWORK", "网络连接失败", 0)
  }
  window.clearTimeout(timer)

  if (res.status === 204) return undefined as T

  let payload: unknown = null
  const text = await res.text()
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      throw new ApiError("INVALID_JSON", "响应格式错误", res.status, text)
    }
  }

  if (!res.ok) {
    const obj = (payload ?? {}) as { error?: string; message?: string; error_description?: string }
    const code = mapStatusToCode(res.status, obj.error)
    const message = obj.message || obj.error_description || obj.error || `请求失败 (${res.status})`
    if (res.status === 401) handleUnauthorized(authType)
    throw new ApiError(code, message, res.status, payload)
  }

  return payload as T
}
