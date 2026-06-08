"use client"

/**
 * 邮箱数据 Hook。
 *
 * 职责：
 *  1. 切文件夹时拉对应接口
 *  2. 暴露 loading / error / refresh / sync
 *  3. 401 / AUTH_FAILED 时登出 + 跳登录
 *  4. starred 走 localStorage（后端暂不支持），未读标记走本地
 *  5. archive / trash 是 UI 过滤态，本地存
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "./useAuth"
import { ApiError } from "@/lib/api"
import { mailApi, summaryToEmail } from "@/lib/mailApi"
import type { Email, FolderId } from "@/app/data"

const STARRED_KEY = (email: string | null) => `slm_starred::${email ?? "anon"}`
const READ_KEY = (email: string | null) => `slm_read::${email ?? "anon"}`

function readJsonSet(key: string): Set<string> {
  if (typeof window === "undefined") return new Set()
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return new Set()
    const arr = JSON.parse(raw)
    return new Set(Array.isArray(arr) ? arr : [])
  } catch {
    return new Set()
  }
}

function writeJsonSet(key: string, set: Set<string>) {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(key, JSON.stringify(Array.from(set)))
  } catch {
    /* noop */
  }
}

export function useMailbox() {
  const router = useRouter()
  const { token, email, hydrated, isAuthenticated } = useAuth()

  const [folder, setFolder] = useState<FolderId>("inbox")
  const [emails, setEmails] = useState<Email[]>([])
  const [loading, setLoading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const starredRef = useRef<Set<string>>(new Set())
  const readRef = useRef<Set<string>>(new Set())

  // 加载本地 starred / read 状态
  useEffect(() => {
    if (!hydrated) return
    starredRef.current = readJsonSet(STARRED_KEY(email))
    readRef.current = readJsonSet(READ_KEY(email))
  }, [hydrated, email])

  const handleAuthError = useCallback(() => {
    setError("登录已过期，请重新登录")
    // 用 setTimeout 跳路由，避免在渲染期 navigate
    window.setTimeout(() => router.replace("/auth/login"), 0)
  }, [router])

  const decorate = useCallback((list: Email[]): Email[] => {
    return list.map((e) => ({
      ...e,
      starred: starredRef.current.has(e.id),
      unread: !readRef.current.has(e.id) && e.unread,
    }))
  }, [])

  const fetchFolder = useCallback(
    async (f: FolderId) => {
      if (!isAuthenticated) return
      setLoading(true)
      setError(null)
      try {
        let res
        switch (f) {
          case "inbox":
            res = await mailApi.listInbox()
            break
          case "sent":
            res = await mailApi.listSent()
            break
          case "drafts":
            res = await mailApi.listDrafts()
            break
          case "junk":
            res = await mailApi.listJunk()
            break
          default:
            // starred / archive / trash 暂无后端，置空
            res = { results: [] }
        }
        const mapped = (res.results ?? []).map((s) => summaryToEmail(s, f))
        setEmails(decorate(mapped))
      } catch (e) {
        if (e instanceof ApiError && (e.code === "INVALID_TOKEN" || e.code === "AUTH_FAILED")) {
          handleAuthError()
        } else {
          setError(e instanceof Error ? e.message : "加载失败")
        }
      } finally {
        setLoading(false)
      }
    },
    [isAuthenticated, decorate, handleAuthError]
  )

  useEffect(() => {
    if (!hydrated || !isAuthenticated) return
    // starred/archive/trash 是本地视图，不需要拉接口
    if (folder === "starred") {
      // 拉一次 inbox 作为 starred 源
      ;(async () => {
        setLoading(true)
        setError(null)
        try {
          const res = await mailApi.listInbox()
          const mapped = (res.results ?? []).map((s) => summaryToEmail(s, "inbox"))
          setEmails(decorate(mapped))
        } catch (e) {
          if (e instanceof ApiError && (e.code === "INVALID_TOKEN" || e.code === "AUTH_FAILED")) {
            handleAuthError()
          } else {
            setError(e instanceof Error ? e.message : "加载失败")
          }
        } finally {
          setLoading(false)
        }
      })()
      return
    }
    if (folder === "archive" || folder === "trash") {
      setEmails([])
      setLoading(false)
      return
    }
    fetchFolder(folder)
  }, [folder, hydrated, isAuthenticated, fetchFolder, decorate, handleAuthError])

  const refresh = useCallback(() => {
    if (folder === "archive" || folder === "trash") {
      setEmails([])
      return
    }
    if (folder === "starred") {
      fetchFolder("inbox").then(() => {
        setEmails((prev) => prev.filter((e) => e.starred))
      })
      return
    }
    fetchFolder(folder)
  }, [folder, fetchFolder])

  const sync = useCallback(async () => {
    setSyncing(true)
    setError(null)
    try {
      await mailApi.sync()
      await fetchFolder(folder === "starred" ? "inbox" : folder)
    } catch (e) {
      if (e instanceof ApiError && (e.code === "INVALID_TOKEN" || e.code === "AUTH_FAILED")) {
        handleAuthError()
      } else {
        setError(e instanceof Error ? e.message : "同步失败")
      }
    } finally {
      setSyncing(false)
    }
  }, [folder, fetchFolder, handleAuthError])

  const markRead = useCallback((id: string) => {
    readRef.current.add(id)
    writeJsonSet(READ_KEY(email), readRef.current)
    setEmails((prev) => prev.map((e) => (e.id === id ? { ...e, unread: false } : e)))
  }, [email])

  const toggleStar = useCallback((id: string) => {
    const set = starredRef.current
    if (set.has(id)) set.delete(id)
    else set.add(id)
    writeJsonSet(STARRED_KEY(email), set)
    setEmails((prev) => prev.map((e) => (e.id === id ? { ...e, starred: !e.starred } : e)))
  }, [email])

  return {
    folder,
    setFolder,
    emails,
    loading,
    syncing,
    error,
    refresh,
    sync,
    markRead,
    toggleStar,
  }
}
