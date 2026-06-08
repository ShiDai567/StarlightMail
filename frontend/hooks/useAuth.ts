"use client"

/**
 * 简化的认证 Hook — 适配 StarlightMail IMAP 登录返回的 UserSession token。
 *
 * 数据契约来自后端 POST /api/v1/auth/login：
 *   { access_token, token_type, expires_in, email }
 */

import { useCallback, useEffect, useState } from "react"
import { ApiError, getToken, setToken } from "@/lib/api"

export interface AuthState {
  token: string | null
  email: string | null
  expiresAt: number | null
}

const EMAIL_KEY = "slm_email"
const EXP_KEY = "slm_token_exp"

function readState(): AuthState {
  if (typeof window === "undefined") return { token: null, email: null, expiresAt: null }
  const token = getToken()
  const email = window.localStorage.getItem(EMAIL_KEY)
  const exp = window.localStorage.getItem(EXP_KEY)
  return {
    token,
    email,
    expiresAt: exp ? Number(exp) : null,
  }
}

export function useAuth() {
  const [state, setState] = useState<AuthState>({ token: null, email: null, expiresAt: null })
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    setState(readState())
    setHydrated(true)
    // 跨 tab 同步
    const onStorage = (e: StorageEvent) => {
      if (e.key === "slm_token" || e.key === EMAIL_KEY || e.key === EXP_KEY) {
        setState(readState())
      }
    }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1"}/auth/login`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
        credentials: "include",
      }
    )
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      const message = data?.message || data?.error_description || data?.error || "登录失败"
      throw new ApiError(res.status === 401 ? "AUTH_FAILED" : "HTTP_4XX", message, res.status, data)
    }
    const token: string = data.access_token
    const expiresIn: number = data.expires_in ?? 86400
    const exp = Date.now() + expiresIn * 1000
    setToken(token)
    window.localStorage.setItem(EMAIL_KEY, email)
    window.localStorage.setItem(EXP_KEY, String(exp))
    setState({ token, email, expiresAt: exp })
    return data
  }, [])

  const logout = useCallback(() => {
    setToken(null)
    window.localStorage.removeItem(EMAIL_KEY)
    window.localStorage.removeItem(EXP_KEY)
    setState({ token: null, email: null, expiresAt: null })
  }, [])

  return {
    ...state,
    hydrated,
    isAuthenticated: hydrated && state.token !== null,
    login,
    logout,
  }
}
