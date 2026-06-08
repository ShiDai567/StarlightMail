"use client"

/**
 * 单封邮件详情 Hook。
 * - 调用 /api/v1/mail/<id> 拉取完整 body
 * - 内存缓存，重复打开同一封不发请求
 */

import { useEffect, useState } from "react"
import { ApiError } from "@/lib/api"
import { mailApi, detailToEmail, type MailDetail } from "@/lib/mailApi"
import { useAuth } from "./useAuth"
import type { Email, FolderId } from "@/app/data"

const cache = new Map<string, Email>()

export function useEmailDetail(id: string | null, folder: FolderId) {
  const { isAuthenticated, hydrated } = useAuth()
  const [email, setEmail] = useState<Email | null>(id ? cache.get(id) ?? null : null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!hydrated || !isAuthenticated) return
    if (!id) {
      setEmail(null)
      return
    }
    const cached = cache.get(id)
    if (cached) {
      setEmail(cached)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    ;(async () => {
      try {
        const detail: MailDetail = await mailApi.getMessage(id)
        if (cancelled) return
        const full = detailToEmail(detail, folder)
        cache.set(id, full)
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
