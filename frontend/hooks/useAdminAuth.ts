"use client"

/**
 * 管理员认证 Hook — 独立于邮箱用户体系。
 *
 * 管理员使用独立的 AdminUser 账号 + AdminSession token，
 * 不与 useAuth（邮箱用户）共享任何状态。
 *
 * token 存储在 localStorage（slm_admin_token），
 * 同步写入 cookie 供 middleware 做服务端路由守卫。
 */

import { useCallback, useEffect, useState } from "react"
import { adminApi, type AdminMeResponse } from "@/lib/adminApi"
import { ApiError, AUTH_EXPIRED_EVENT } from "@/lib/api"

const TOKEN_KEY = "slm_admin_token"
const COOKIE_NAME = "slm_admin_token"
const USER_KEY = "slm_admin_user"

function setCookie(v: string, maxAge: number) {
  if (typeof document === "undefined") return
  document.cookie = `${COOKIE_NAME}=${encodeURIComponent(v)}; path=/; max-age=${maxAge}; SameSite=Lax`
}

function removeCookie() {
  if (typeof document === "undefined") return
  document.cookie = `${COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax`
}

export interface AdminAuthState {
  token: string | null
  username: string | null
  nickname: string | null
  isActive: boolean
}

function readToken(): string | null {
  if (typeof window === "undefined") return null
  return window.localStorage.getItem(TOKEN_KEY)
}

function readUserInfo(): { username: string; nickname: string; isActive: boolean } | null {
  if (typeof window === "undefined") return null
  const raw = window.localStorage.getItem(USER_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function clearState() {
  if (typeof window === "undefined") return
  window.localStorage.removeItem(TOKEN_KEY)
  window.localStorage.removeItem(USER_KEY)
  removeCookie()
}

export function useAdminAuth() {
  const [token, setToken] = useState<string | null>(null)
  const [username, setUsername] = useState<string | null>(null)
  const [nickname, setNickname] = useState<string | null>(null)
  const [isActive, setIsActive] = useState(false)
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    const t = readToken()
    const info = readUserInfo()
    setToken(t)
    if (info) {
      setUsername(info.username)
      setNickname(info.nickname)
      setIsActive(info.isActive)
    }
    setHydrated(true)

    const onStorage = (e: StorageEvent) => {
      if (e.key === TOKEN_KEY || e.key === USER_KEY) {
        const t2 = readToken()
        const info2 = readUserInfo()
        setToken(t2)
        setUsername(info2?.username ?? null)
        setNickname(info2?.nickname ?? null)
        setIsActive(info2?.isActive ?? false)
      }
    }
    window.addEventListener("storage", onStorage)

    // 管理员 token 被后端判定失效（api.ts 统一出口广播）：同步清空 React 状态
    const onExpired = (e: Event) => {
      const detail = (e as CustomEvent).detail as { authType?: string } | undefined
      if (!detail || detail.authType !== "admin") return
      clearState()
      setToken(null)
      setUsername(null)
      setNickname(null)
      setIsActive(false)
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired)

    return () => {
      window.removeEventListener("storage", onStorage)
      window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired)
    }
  }, [])

  const login = useCallback(async (user: string, password: string) => {
    const res = await adminApi.login({ username: user, password })
    const t = res.access_token
    window.localStorage.setItem(TOKEN_KEY, t)
    setCookie(t, res.expires_in)
    const info = { username: res.username, nickname: res.nickname, isActive: true }
    window.localStorage.setItem(USER_KEY, JSON.stringify(info))
    setToken(t)
    setUsername(res.username)
    setNickname(res.nickname)
    setIsActive(true)
    return res
  }, [])

  const logout = useCallback(async () => {
    try {
      await adminApi.logout()
    } catch {
      /* 即使后端失败也清前端状态 */
    }
    clearState()
    setToken(null)
    setUsername(null)
    setNickname(null)
    setIsActive(false)
  }, [])

  const refreshMe = useCallback(async () => {
    try {
      const me = await adminApi.me()
      const info = { username: me.username, nickname: me.nickname, isActive: me.is_active }
      window.localStorage.setItem(USER_KEY, JSON.stringify(info))
      setUsername(me.username)
      setNickname(me.nickname)
      setIsActive(me.is_active)
      return me
    } catch (e) {
      if (e instanceof ApiError && (e.code === "INVALID_TOKEN" || e.code === "AUTH_FAILED" || e.status === 401)) {
        clearState()
        setToken(null)
        setUsername(null)
        setNickname(null)
        setIsActive(false)
      }
      throw e
    }
  }, [])

  return {
    token,
    username,
    nickname,
    isActive,
    hydrated,
    isAuthenticated: hydrated && token !== null && isActive,
    login,
    logout,
    refreshMe,
  }
}
