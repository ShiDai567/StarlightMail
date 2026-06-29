"use client"

/**
 * 单封邮件详情 Hook。
 * - 调 GET /api/v1/mail/emails/<id> 拉取完整元数据 + 正文 + 附件
 * - 内存缓存，重复打开同一封不发请求
 */

import { useEffect, useState } from "react"
import { ApiError } from "@/lib/api"
import { mailApi, detailToEmail } from "@/lib/mailApi"
import { useAuth } from "./useAuth"
import type { Email, FolderId } from "@/app/data"

const CACHE_TTL = 5 * 60 * 1000
const cache = new Map<string, { email: Email; at: number }>()

export function invalidateEmailCache(id?: string) {
  if (id) {
    cache.delete(id)
  } else {
    cache.clear()
  }
}

export function useEmailDetail(id: string | null, folder: FolderId) {
  const { isAuthenticated, hydrated } = useAuth()
  const [email, setEmail] = useState<Email | null>(id ? (cache.get(id)?.email ?? null) : null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!hydrated || !isAuthenticated) return
    if (!id) {
      setEmail(null)
      return
    }
    const cached = cache.get(id)
    if (cached && Date.now() - cached.at < CACHE_TTL) {
      setEmail(cached.email)
      return
    }
    cache.delete(id)
    let cancelled = false
    setLoading(true)
    setError(null)
    ;(async () => {
      try {
        const detail = await mailApi.getMessage(Number(id))
        if (cancelled) return
        const full = detailToEmail(detail, folder)
        cache.set(id, { email: full, at: Date.now() })
        setEmail(full)
      } catch (e) {
        if (!cancelled) {
          if (e instanceof ApiError && (e.code === "INVALID_TOKEN" || e.code === "AUTH_FAILED")) {
            setError("登录已过期")
          } else {
            setError(e instanceof Error ? e.message : "无法加载邮件")
          }
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id, folder, hydrated, isAuthenticated])

  return { email, loading, error }
}
