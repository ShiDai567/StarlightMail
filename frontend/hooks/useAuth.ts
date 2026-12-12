"use client"

/**
 * 认证 Hook — 适配 StarlightMail 邮箱用户登录流程。
 *
 * 登录返回 status:
 *   - "active"  → 颁发 access_token，跳 /mail
 *   - "pending" → 返回 activation_token，跳 /auth/set-password
 *
 * access_token 持久化到 localStorage（slm_token），刷新页面后自动恢复。
 *
 * 注：管理员认证已独立至 useAdminAuth，不再通过邮箱用户的 is_staff 判断。
 */

import { useCallback, useEffect, useState } from "react"
import { authApi } from "@/lib/mailApi"
import { ApiError, AUTH_EXPIRED_EVENT, getToken, setToken } from "@/lib/api"
import { DEMO_MODE, DEMO_EMAIL, DEMO_TOKEN } from "@/lib/demoMode"

export interface AuthState {
  token: string | null
  email: string | null
  status: "active" | "pending" | null
  expiresAt: number | null
}

const EMAIL_KEY = "slm_email"
const EXP_KEY = "slm_token_exp"
const STATUS_KEY = "slm_status"

function readState(): AuthState {
  if (typeof window === "undefined")
    return { token: null, email: null, status: null, expiresAt: null }
  const token = getToken()
  const email = window.localStorage.getItem(EMAIL_KEY)
  const exp = window.localStorage.getItem(EXP_KEY)
  const status = window.localStorage.getItem(STATUS_KEY) as AuthState["status"]
  return {
    token,
    email,
    status: token ? status ?? "active" : null,
    expiresAt: exp ? Number(exp) : null,
  }
}

export function useAuth() {
  const [state, setState] = useState<AuthState>({
    token: null,
    email: null,
    status: null,
    expiresAt: null,
  })
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    setState(readState())
    setHydrated(true)
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === "slm_token" ||
        e.key === EMAIL_KEY ||
        e.key === EXP_KEY ||
        e.key === STATUS_KEY
      ) {
        setState(readState())
      }
    }
    window.addEventListener("storage", onStorage)

    // 后端判定 401 时（api.ts 统一出口广播）：同步清空 React 状态。
    // 跳转由 api.ts 负责；在 /auth 页面等不跳转场景下，这里保证界面立即切回未登录。
    const onExpired = (e: Event) => {
      const detail = (e as CustomEvent).detail as { authType?: string } | undefined
      if (detail?.authType && detail.authType !== "mail") return
      for (const k of ["slm_email", "slm_token_exp", "slm_status"]) {
        window.localStorage.removeItem(k)
      }
      setState({ token: null, email: null, status: null, expiresAt: null })
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired)

    return () => {
      window.removeEventListener("storage", onStorage)
      window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired)
    }
  }, [])

  useEffect(() => {
    if (!hydrated) return
    const exp = readState().expiresAt
    if (!exp) return
    const check = () => {
      const now = Date.now()
      const remaining = exp - now
      if (remaining <= 0) {
        setToken(null)
        window.localStorage.removeItem(EMAIL_KEY)
        window.localStorage.removeItem(EXP_KEY)
        window.localStorage.removeItem(STATUS_KEY)
        window.sessionStorage.removeItem("slm_token")
        setState({ token: null, email: null, status: null, expiresAt: null })
        const next = encodeURIComponent(
          window.location.pathname + window.location.search
        )
        window.location.assign(`/auth/login?reason=expired&redirect=${next}`)
      }
    }
    check()
    const interval = window.setInterval(check, 60_000)
    return () => window.clearInterval(interval)
  }, [hydrated, state.expiresAt])

  /**
   * 登录。返回 LoginResponse 让调用方根据 status 决定跳转：
   *  - status === "pending" → 跳 /auth/set-password（前端会从 sessionStorage 取 activation_token）
   *  - status === "active"  → 跳 /mail
   */
  const login = useCallback(async (email: string, password: string, remember = true) => {
    if (DEMO_MODE) {
      const expiresAt = Date.now() + 24 * 60 * 60 * 1000
      setToken(DEMO_TOKEN)
      window.localStorage.setItem(EMAIL_KEY, DEMO_EMAIL)
      window.localStorage.setItem(EXP_KEY, String(expiresAt))
      window.localStorage.setItem(STATUS_KEY, "active")
      setState({ token: DEMO_TOKEN, email: DEMO_EMAIL, status: "active", expiresAt })
      return { status: "active", email: DEMO_EMAIL, access_token: DEMO_TOKEN, token_type: "Bearer", expires_in: 86400 } as const
    }
    const res = await authApi.login({ email, password })
    if (res.status === "pending") {
      window.sessionStorage.setItem("slm_activation_token", res.activation_token)
      window.sessionStorage.setItem("slm_pending_email", res.email)
      const serverDeadline = Date.parse(res.expires_at ?? "")
      window.sessionStorage.setItem("slm_activation_expires_at", String(Number.isFinite(serverDeadline) ? serverDeadline : Date.now() + res.expires_in * 1000))
      return res
    }
    const exp = Date.now() + res.expires_in * 1000
    if (remember) {
      setToken(res.access_token)
    } else {
      setToken(res.access_token)
      window.sessionStorage.setItem("slm_token", res.access_token)
    }
    window.localStorage.setItem(EMAIL_KEY, res.email)
    window.localStorage.setItem(EXP_KEY, String(exp))
    window.localStorage.setItem(STATUS_KEY, "active")
    setState({
      token: res.access_token,
      email: res.email,
      status: "active",
      expiresAt: exp,
    })
    return res
  }, [])

  /**
   * 完成激活（设置 webmail 密码）。成功后将状态切到 active。
   */
  const activate = useCallback(
    async (activationToken: string, newPassword: string) => {
      const res = await authApi.activate({
        activation_token: activationToken,
        new_password: newPassword,
      })
      const exp = Date.now() + res.expires_in * 1000
      setToken(res.access_token)
      window.localStorage.setItem(EMAIL_KEY, res.email)
      window.localStorage.setItem(EXP_KEY, String(exp))
      window.localStorage.setItem(STATUS_KEY, "active")
      window.sessionStorage.removeItem("slm_activation_token")
      window.sessionStorage.removeItem("slm_pending_email")
      window.sessionStorage.removeItem("slm_activation_expires_at")
      window.sessionStorage.removeItem("slm_activation_redirect")
      setState({
        token: res.access_token,
        email: res.email,
        status: "active",
        expiresAt: exp,
      })
      return res
    },
    []
  )

  const logout = useCallback(async () => {
    try {
      await authApi.logout()
    } catch {
      /* 即使后端失败也要清前端状态 */
    }
    setToken(null)
    window.localStorage.removeItem(EMAIL_KEY)
    window.localStorage.removeItem(EXP_KEY)
    window.localStorage.removeItem(STATUS_KEY)
    window.sessionStorage.removeItem("slm_token")
    window.sessionStorage.removeItem("slm_activation_token")
    window.sessionStorage.removeItem("slm_pending_email")
    window.sessionStorage.removeItem("slm_activation_expires_at")
    window.sessionStorage.removeItem("slm_activation_redirect")
    setState({ token: null, email: null, status: null, expiresAt: null })
  }, [])

  return {
    ...state,
    hydrated,
    isAuthenticated: hydrated && state.token !== null && state.status === "active",
    needsActivation: hydrated && state.status === "pending",
    login,
    activate,
    logout,
  }
}

export { ApiError }
