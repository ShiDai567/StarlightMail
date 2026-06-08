"use client"

/**
 * 邮箱数据 Hook（新 schema 适配）。
 *
 * 数据流：
 *  - 首次进入 /mail 时调 listFolders 拉取真实文件夹
 *  - 切文件夹时调 listFolderEmails(folder.id)
 *  - starred 是前端过滤（基于邮件的 is_flagged，由后端返回）
 *  - 401 → 清 token + 跳登录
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

export function useMailbox() {
  const router = useRouter()
  const { token, hydrated, isAuthenticated } = useAuth()

  const [folders, setFolders] = useState<MailFolder[]>([])
  const [folder, setFolder] = useState<FolderId>("inbox")
  const [emails, setEmails] = useState<Email[]>([])
  const [loading, setLoading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [totals, setTotals] = useState<{
    total: number
    hasMore: boolean
  }>({ total: 0, hasMore: false })

  const foldersRef = useRef<MailFolder[]>([])

  // 把真实 folder 列表按 FolderId 维度索引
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

  // 拉某个 folder 下的邮件
  const fetchFolder = useCallback(
    async (f: FolderId) => {
      if (!isAuthenticated) return
      const realFolder = resolveFolder(f, folderByKind.current, foldersRef.current)
      if (!realFolder) {
        setEmails([])
        setTotals({ total: 0, hasMore: false })
        setLoading(false)
        return
      }
      setLoading(true)
      setError(null)
      try {
        const res = await mailApi.listFolderEmails(realFolder.id, {
          page: 1,
          pageSize: 50,
        })
        const mapped = (res.emails ?? []).map((s) =>
          summaryToEmail(s, f)
        )
        setEmails(mapped)
        setTotals({ total: res.total, hasMore: res.has_more })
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
    [isAuthenticated, handleAuthError]
  )

  // 切文件夹时拉数据
  useEffect(() => {
    if (!hydrated || !isAuthenticated) return
    if (folder === "starred") {
      // starred：拉一次 inbox 再前端过滤
      ;(async () => {
        setLoading(true)
        setError(null)
        try {
          const inbox = folderByKind.current.get("inbox")
          if (!inbox) {
            // 还没拉完 folders，等下一次
            setEmails([])
            setLoading(false)
            return
          }
          const res = await mailApi.listFolderEmails(inbox.id, {
            page: 1,
            pageSize: 100,
          })
          setEmails(
            (res.emails ?? [])
              .map((s) => summaryToEmail(s, "inbox"))
              .filter((e) => e.starred)
          )
          setTotals({ total: res.total, hasMore: res.has_more })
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
      // 拉 archive / trash folder
      fetchFolder(folder)
      return
    }
    fetchFolder(folder)
  }, [folder, hydrated, isAuthenticated, fetchFolder, handleAuthError, folders])

  const refresh = useCallback(() => {
    if (folder === "archive" || folder === "trash" || folder === "inbox" || folder === "sent" || folder === "drafts" || folder === "junk") {
      fetchFolder(folder)
    } else if (folder === "starred") {
      // 简化：再走一次 useEffect 路径
      setFolder("inbox")
      window.setTimeout(() => setFolder("starred"), 0)
    }
  }, [folder, fetchFolder])

  const sync = useCallback(async () => {
    setSyncing(true)
    setError(null)
    try {
      const result = await mailApi.sync()
      // 同步完成后顺手刷一次当前 folder
      await fetchFolder(folder === "starred" ? "inbox" : folder)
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
  }, [folder, fetchFolder, handleAuthError])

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
    syncing,
    error,
    refresh,
    sync,
    markRead,
    toggleStar,
    moveTo,
    total: totals.total,
    hasMore: totals.hasMore,
  }
}

function resolveFolder(
  folderId: FolderId,
  byKind: Map<FolderKind, MailFolder>,
  all: MailFolder[]
): MailFolder | null {
  if (folderId === "starred") {
    return byKind.get("inbox") ?? null
  }
  const kind = folderKindToFolderId(folderId) as FolderKind
  return byKind.get(kind) ?? all.find((f) => f.kind === kind) ?? null
}
