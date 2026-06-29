"use client"

/**
 * 邮箱数据 Hook（新 schema 适配）。
 *
 * 数据流：
 *  - 首次进入 /mail 时调 listFolders 拉取真实文件夹
 *  - 切文件夹时拉第 1 页（pageSize=50；starred 视图走 inbox 后前端过滤）
 *  - 列表底部触底时调 loadMore 拉下一页，追加到当前 emails
 *  - starred 是前端过滤（基于邮件的 is_flagged，由后端返回）
 *  - 401 → 清 token + 跳登录
 *
 * 分页约定（与后端 apps/mail/urls.py 一致）：
 *  - GET /api/v1/mail/folders/<id>/emails?page=<n>&page_size=<m>
 *      → { emails, total, page, page_size, has_more }
 *  - has_more = true 表示还有下一页
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "./useAuth"
import { ApiError } from "@/lib/api"
import {
  mailApi,
  summaryToEmail,
  folderKindToFolderId,
  type MailFolder,
  type FolderKind,
} from "@/lib/mailApi"
import type { Email, FolderId } from "@/app/data"

const PAGE_SIZE = 50
const STARRED_PAGE_SIZE = 100

export function useMailbox() {
  const router = useRouter()
  const { token, hydrated, isAuthenticated } = useAuth()

  const [folders, setFolders] = useState<MailFolder[]>([])
  const [folder, setFolder] = useState<FolderId>("inbox")
  const [emails, setEmails] = useState<Email[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [totals, setTotals] = useState<{
    total: number
    hasMore: boolean
  }>({ total: 0, hasMore: false })

  const foldersRef = useRef<MailFolder[]>([])
  /**
   * 每个 folder 当前已加载到的 page（用于 loadMore 翻页）。
   * 0 表示尚未加载；切 folder 时会先 reset 再请求第 1 页。
   */
  const pageRef = useRef<Partial<Record<FolderId, number>>>({})
  /**
   * 递增的请求 id，用于在切 folder / 快速连点的场景下丢弃过期请求的响应，
   * 避免旧 folder 的数据被回填到新 folder 的 state。
   */
  const reqIdRef = useRef(0)

  const folderByKind = useRef<Map<FolderKind, MailFolder>>(new Map())
  useEffect(() => {
    folderByKind.current = new Map(folders.map((f) => [f.kind, f]))
    foldersRef.current = folders
  }, [folders])

  const handleAuthError = useCallback(() => {
    setError("登录已过期，请重新登录")
    window.setTimeout(() => router.replace("/auth/login"), 0)
  }, [router])

  // 首次：拉真实 folder 列表
  useEffect(() => {
    if (!hydrated || !isAuthenticated) return
    let cancelled = false
    ;(async () => {
      try {
        const res = await mailApi.listFolders()
        if (cancelled) return
        setFolders(res.folders)
      } catch (e) {
        if (cancelled) return
        if (e instanceof ApiError && (e.code === "INVALID_TOKEN" || e.code === "AUTH_FAILED")) {
          handleAuthError()
        } else {
          setError(e instanceof Error ? e.message : "拉取文件夹失败")
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [hydrated, isAuthenticated, handleAuthError])

  /**
   * 拉指定 folder 的指定 page，并把结果写回 state。
   * - append=true：追加到现有 emails 末尾（用于 loadMore）
   * - append=false：替换现有 emails（用于初次加载 / 刷新）
   *
   * 注意：内部用 reqIdRef 做过期保护；调用方无需关心竞态。
   */
  const fetchPage = useCallback(
    async (
      f: FolderId,
      targetPage: number,
      opts: { append: boolean }
    ) => {
      if (f === "starred") {
        const reqId = ++reqIdRef.current
        try {
          const results: Email[] = []
          let totalStarred = 0
          for (const kind of ALL_QUERYABLE_KINDS) {
            const folderObj = folderByKind.current.get(kind) ?? foldersRef.current.find((fo) => fo.kind === kind)
            if (!folderObj) continue
            const res = await mailApi.listFolderEmails(folderObj.id, {
              page: 1,
              pageSize: STARRED_PAGE_SIZE,
            })
            if (reqId !== reqIdRef.current) return
            const mapped = (res.emails ?? [])
              .map((s) => summaryToEmail(s, f))
              .filter((e) => e.starred)
            results.push(...mapped)
            totalStarred += mapped.length
          }
          if (reqId !== reqIdRef.current) return
          if (opts.append) {
            setEmails((prev) => [...prev, ...results])
          } else {
            setEmails(results)
          }
          setTotals({ total: totalStarred, hasMore: false })
          pageRef.current[f] = targetPage
          setPage(targetPage)
        } catch (e) {
          if (reqId !== reqIdRef.current) return
          throw e
        }
        return
      }
      const realFolder = resolveFolder(f, folderByKind.current, foldersRef.current)
      if (!realFolder) {
        if (!opts.append) {
          setEmails([])
          setTotals({ total: 0, hasMore: false })
          pageRef.current[f] = 0
          setPage(targetPage)
        }
        return
      }
      const reqId = ++reqIdRef.current
      try {
        const res = await mailApi.listFolderEmails(realFolder.id, {
          page: targetPage,
          pageSize: PAGE_SIZE,
        })
        // 请求过期（切 folder / 快速刷新）→ 丢弃结果
        if (reqId !== reqIdRef.current) return

        let mapped = (res.emails ?? []).map((s) => summaryToEmail(s, f))
        if (opts.append) {
          setEmails((prev) => [...prev, ...mapped])
        } else {
          setEmails(mapped)
        }
        setTotals({ total: res.total, hasMore: res.has_more })
        pageRef.current[f] = targetPage
        setPage(targetPage)
      } catch (e) {
        if (reqId !== reqIdRef.current) return
        throw e
      }
    },
    []
  )

  // folder 变化：重置 + 拉第 1 页
  useEffect(() => {
    if (!hydrated || !isAuthenticated) return
    let cancelled = false
    pageRef.current[folder] = 0
    setLoading(true)
    setError(null)

    ;(async () => {
      try {
        await fetchPage(folder, 1, { append: false })
      } catch (e) {
        if (cancelled) return
        if (e instanceof ApiError && (e.code === "INVALID_TOKEN" || e.code === "AUTH_FAILED")) {
          handleAuthError()
        } else {
          setError(e instanceof Error ? e.message : "加载失败")
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [folder, hydrated, isAuthenticated, handleAuthError, fetchPage])

  /**
   * 加载下一页。
   * - 已在 loadingMore / 无更多时直接 noop
   * - 切 folder 后旧 folder 的 loadMore 完成时会被 reqIdRef 兜底丢弃
   */
  const loadMore = useCallback(async () => {
    if (loadingMore) return
    if (!totals.hasMore) return
    const f = folder
    const currentPage = pageRef.current[f] ?? 0
    if (currentPage < 1) return

    setLoadingMore(true)
    setError(null)
    try {
      await fetchPage(f, currentPage + 1, { append: true })
    } catch (e) {
      if (e instanceof ApiError && (e.code === "INVALID_TOKEN" || e.code === "AUTH_FAILED")) {
        handleAuthError()
      } else {
        setError(e instanceof Error ? e.message : "加载更多失败")
      }
    } finally {
      setLoadingMore(false)
    }
  }, [loadingMore, totals.hasMore, folder, fetchPage, handleAuthError])

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    pageRef.current[folder] = 0
    try {
      await fetchPage(folder, 1, { append: false })
    } catch (e) {
      if (e instanceof ApiError && (e.code === "INVALID_TOKEN" || e.code === "AUTH_FAILED")) {
        handleAuthError()
      } else {
        setError(e instanceof Error ? e.message : "刷新失败")
      }
    } finally {
      setLoading(false)
    }
  }, [folder, fetchPage, handleAuthError])

  const sync = useCallback(async () => {
    setSyncing(true)
    setError(null)
    try {
      const result = await mailApi.sync()
      // 同步完成后顺手刷一次当前 folder
      pageRef.current[folder] = 0
      await fetchPage(folder, 1, { append: false })
      return result
    } catch (e) {
      if (e instanceof ApiError && (e.code === "INVALID_TOKEN" || e.code === "AUTH_FAILED")) {
        handleAuthError()
      } else {
        setError(e instanceof Error ? e.message : "同步失败")
      }
    } finally {
      setSyncing(false)
    }
  }, [folder, fetchPage, handleAuthError])

  const markRead = useCallback(
    async (id: string) => {
      // 乐观更新
      setEmails((prev) => prev.map((e) => (e.id === id ? { ...e, unread: false } : e)))
      try {
        await mailApi.setRead(Number(id), true)
      } catch {
        /* 静默 */
      }
    },
    []
  )

  const toggleStar = useCallback(
    async (id: string) => {
      // 乐观更新
      let nextFlagged = false
      setEmails((prev) =>
        prev.map((e) => {
          if (e.id === id) {
            nextFlagged = !e.starred
            return { ...e, starred: nextFlagged }
          }
          return e
        })
      )
      try {
        await mailApi.setFlagged(Number(id), nextFlagged)
      } catch {
        /* 静默 */
      }
    },
    []
  )

  const moveTo = useCallback(
    async (id: string, kind: "trash" | "archive" | "inbox" | "junk") => {
      // 乐观更新：从当前列表移除
      const removed = emails.find((e) => e.id === id)
      setEmails((prev) => prev.filter((e) => e.id !== id))
      try {
        await mailApi.move(Number(id), kind)
      } catch (e) {
        // 失败时回滚
        if (removed) {
          setEmails((prev) => [removed, ...prev])
        }
        throw e
      }
    },
    [emails]
  )

  return {
    folders,
    folder,
    setFolder,
    emails,
    loading,
    loadingMore,
    syncing,
    error,
    refresh,
    loadMore,
    sync,
    markRead,
    toggleStar,
    moveTo,
    total: totals.total,
    hasMore: totals.hasMore,
    page,
  }
}

function resolveFolder(
  folderId: FolderId,
  byKind: Map<FolderKind, MailFolder>,
  all: MailFolder[]
): MailFolder | null {
  if (folderId === "starred") {
    return byKind.get("inbox") ?? all.find((f) => f.kind === "inbox") ?? null
  }
  const kind = folderKindToFolderId(folderId) as FolderKind
  return byKind.get(kind) ?? all.find((f) => f.kind === kind) ?? null
}

const ALL_QUERYABLE_KINDS: FolderKind[] = ["inbox", "sent", "drafts", "junk", "trash", "archive"]
