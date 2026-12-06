"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useAuth } from "./useAuth"
import { mailApi, summaryToEmail, type MailFolder } from "@/lib/mailApi"
import type { Email, FolderId } from "@/app/data"

type Filter = "all" | "unread" | "starred"
type Failure = { message: string; retry: () => void }
const EMPTY_PAGE = { emails: [] as Email[], page: 0, total: 0, hasMore: false }

export function useMailbox(query: string, filter: Filter) {
  const { token, hydrated, isAuthenticated } = useAuth()
  const [directory, setDirectory] = useState<{ folders: MailFolder[]; starred_count?: number } | null>(null)
  const [directoryError, setDirectoryError] = useState<string | null>(null)
  const [folder, setFolder] = useState<FolderId>("inbox")
  const [result, setResult] = useState(EMPTY_PAGE)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [actionFailure, setActionFailure] = useState<Failure | null>(null)
  const [revision, setRevision] = useState(0)
  const requestId = useRef(0)
  const pendingMutations = useRef(new Set<string>())
  const ready = hydrated && isAuthenticated
  const folderId = folder === "starred" ? folder : directory?.folders.find((entry) => entry.kind === folder)?.id

  const loadDirectory = useCallback(async () => {
    if (!ready) return
    setDirectoryError(null)
    try {
      setDirectory(await mailApi.listFolders())
    } catch (e) {
      setDirectoryError(e instanceof Error ? e.message : "文件夹加载失败")
    }
  }, [ready, token])

  useEffect(() => { void loadDirectory() }, [loadDirectory])

  const refresh = useCallback(() => {
    if (!directory || directoryError) void loadDirectory()
    setRevision((value) => value + 1)
  }, [directory, directoryError, loadDirectory])

  const fetchPage = useCallback(async (page: number) => {
    if (folderId === undefined) return
    const id = ++requestId.current
    const append = page > 1
    setError(null)
    if (append) setLoadingMore(true)
    else {
      setLoading(true)
      setLoadingMore(false)
    }
    try {
      const data = await mailApi.listFolderEmails(folderId, { page, q: query, filter })
      if (id !== requestId.current) return
      const emails = data.emails.map((message) => summaryToEmail(message, folder))
      setResult((current) => ({
        page,
        emails: append ? [...current.emails, ...emails.filter((item) => !current.emails.some((old) => old.id === item.id))] : emails,
        total: data.total,
        hasMore: data.has_more,
      }))
      if (!append) void loadDirectory()
    } catch (e) {
      if (id === requestId.current) setError(e instanceof Error ? e.message : "邮件加载失败")
    } finally {
      if (id === requestId.current) {
        setLoading(false)
        setLoadingMore(false)
      }
    }
  }, [folder, folderId, filter, query, loadDirectory])

  const directoryReady = directory !== null
  useEffect(() => {
    if (!ready || !directoryReady) return
    setResult(EMPTY_PAGE)
    setError(null)
    setLoadingMore(false)
    if (folderId === undefined) setLoading(false)
    else void fetchPage(1)
    return () => { requestId.current++ }
  }, [ready, directoryReady, folderId, fetchPage, revision])

  const loadMore = () => {
    if (!loading && !loadingMore && result.hasMore) void fetchPage(result.page + 1)
  }

  const sync = async () => {
    if (syncing) return
    setSyncing(true)
    try {
      await mailApi.sync()
      await loadDirectory()
      refresh()
    } catch (e) {
      setActionFailure({ message: e instanceof Error ? e.message : "同步失败", retry: () => { void sync() } })
    } finally {
      setSyncing(false)
    }
  }

  const mutateFlag = async (id: string, field: "unread" | "starred", value: boolean, onSuccess?: () => void) => {
    const key = `${id}:${field}`
    if (pendingMutations.current.has(key)) return
    pendingMutations.current.add(key)
    setActionFailure(null)
    try {
      if (field === "unread") await mailApi.setRead(Number(id), !value)
      else await mailApi.setFlagged(Number(id), value)
      onSuccess?.()
      setResult((current) => ({
        ...current,
        emails: current.emails.map((email) => email.id === id ? { ...email, [field]: value } : email),
      }))
      if ((field === "unread" && filter === "unread") || (field === "starred" && (filter === "starred" || folder === "starred"))) {
        setRevision((current) => current + 1)
      } else {
        void loadDirectory()
      }
      return true
    } catch {
      setActionFailure({
        message: field === "unread" ? "标记已读失败" : "修改星标失败",
        retry: () => { void mutateFlag(id, field, value, onSuccess) },
      })
      return false
    } finally {
      pendingMutations.current.delete(key)
    }
  }

  return {
    folders: directory?.folders ?? [],
    starredCount: directory?.starred_count ?? 0,
    folder,
    setFolder,
    ...result,
    loading: !ready || (!directoryReady && !directoryError) || (directoryReady && loading),
    loadingMore,
    syncing,
    error: error ?? directoryError,
    actionFailure,
    dismissActionFailure: () => setActionFailure(null),
    refresh,
    loadMore,
    sync,
    markRead: (id: string) => result.emails.find((item) => item.id === id)?.unread && mutateFlag(id, "unread", false),
    toggleStar: (id: string, starred: boolean, onSuccess: () => void) => mutateFlag(id, "starred", !starred, onSuccess),
    moveTo: async (id: string, kind: Parameters<typeof mailApi.move>[1]) => {
      await mailApi.move(Number(id), kind)
      setResult((current) => ({ ...current, emails: current.emails.filter((email) => email.id !== id) }))
      refresh()
    },
  }
}
