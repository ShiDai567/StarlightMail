"use client"

import { motion } from "motion/react"
import {
  Star,
  Paperclip,
  ArrowsClockwise,
  CaretDown,
} from "@phosphor-icons/react"
import { useEffect, useRef } from "react"
import type { Email, FolderId, LabelId } from "../data"
import { labels } from "../data"

interface Props {
  items: Email[]
  selectedId: string | null
  filter: "all" | "unread" | "starred"
  onFilter: (f: "all" | "unread" | "starred") => void
  onSelect: (id: string) => void
  onStar: (id: string, starred: boolean) => void
  folder: FolderId
  activeLabel: LabelId | null
  loading?: boolean
  error?: boolean
  searching?: boolean
  loadingMore?: boolean
  hasMore?: boolean
  total?: number
  onRefresh?: () => void
  onLoadMore?: () => void
}

const folderTitle: Record<FolderId, string> = {
  inbox: "收件箱",
  starred: "已加星标",
  sent: "已发送",
  drafts: "草稿",
  junk: "垃圾邮件",
  archive: "归档",
  trash: "废纸篓",
}

export function MailList({
  items,
  selectedId,
  filter,
  onFilter,
  onSelect,
  onStar,
  folder,
  activeLabel,
  loading = false,
  error = false,
  searching = false,
  loadingMore = false,
  hasMore = false,
  total = 0,
  onRefresh,
  onLoadMore,
}: Props) {
  const heading = activeLabel
    ? labels[activeLabel].name
    : folderTitle[folder]

  const showTotal = total > 0 && !activeLabel
  const showProgress = showTotal && total > items.length
  const scrollRef = useRef<HTMLDivElement | null>(null)

  return (
    <section className="relative h-full flex flex-col min-w-0 border-r border-white/[0.06] bg-void/20 backdrop-blur-sm">
      {/* Heading */}
      <div className="px-4 md:px-6 pt-5 md:pt-6 pb-3 md:pb-4 flex-shrink-0">
        <div className="flex items-baseline justify-between mb-4 md:mb-5">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="text-display text-2xl md:text-3xl md:text-[2rem] text-bone tracking-tight leading-none truncate">
              {heading}
            </h2>
          </div>
          <div className="flex items-center gap-3 flex-shrink-0">
            {onRefresh && (
              <button
                onClick={onRefresh}
                disabled={loading}
                className="text-bone/30 hover:text-bone/70 transition-colors duration-300 disabled:cursor-default disabled:hover:text-bone/30"
                aria-label={loading ? "加载中" : "刷新"}
                title="刷新"
              >
                {/* 固定占位：loading 时原地变 spinner，避免布局抖动 */}
                <span className="w-3 h-3 flex items-center justify-center">
                  <ArrowsClockwise
                    size={12}
                    weight="light"
                    className={loading ? "animate-spin text-starlight/80" : ""}
                  />
                </span>
              </button>
            )}
            <span
              className="text-mono-cosmic text-bone/30 text-[13px] md:text-base"
              title={showProgress ? `已加载 ${items.length} / 共 ${total} 封` : undefined}
            >
              {showProgress
                ? `${String(items.length).padStart(2, "0")} / ${String(total).padStart(2, "0")} 封`
                : `${String(items.length).padStart(2, "0")} 封`}
            </span>
          </div>
        </div>

        {/* Tabs */}
        {folder === "inbox" && !activeLabel && (
          <div className="flex items-center gap-1 border-b border-white/[0.06] -mx-1">
            {(["all", "unread", "starred"] as const).map((f) => (
              <button
                key={f}
                onClick={() => onFilter(f)}
                className={`relative h-9 px-3 text-[12px] tracking-wide transition-colors duration-500 ${
                  filter === f
                    ? "text-bone"
                    : "text-bone/45 hover:text-bone/70"
                }`}
              >
                <span>{f === "all" ? "全部" : f === "unread" ? "未读" : "已加星标"}</span>
                {filter === f && (
                  <motion.span
                    layoutId="filter-underline"
                    className="absolute left-2 right-2 -bottom-px h-px bg-starlight"
                    transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                  />
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* List */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto pb-2">
        {loading && items.length === 0 ? (
          <SkeletonList count={total > 0 ? Math.min(total, 10) : 5} />
        ) : items.length === 0 ? (
          <div className="px-6 py-20 text-center">
            <div className="text-display italic font-light text-bone/60 text-lg mb-2">
              {error ? "邮件暂未加载。" : activeLabel ? "已加载邮件中没有匹配标签的邮件。" : searching || filter !== "all" ? "没有匹配的邮件。" : "没有邮件。"}
            </div>
            <p className="text-bone/40 text-[12.5px] leading-relaxed">
              {error ? "可重试加载。" : searching ? "当前搜索范围为此视图，可修改或清空搜索词。" : null}
            </p>
          </div>
        ) : (
          <>
            <ul>
              {items.map((email, i) => (
                <MailRow
                  key={email.id}
                  email={email}
                  index={i}
                  active={email.id === selectedId}
                  onSelect={() => onSelect(email.id)}
                  onStar={() => onStar(email.id, email.starred)}
                />
              ))}
            </ul>
          </>
        )}
        {!loading && (hasMore || loadingMore) && onLoadMore && (
          <LoadMore
            loadingMore={loadingMore}
            autoLoad={!error}
            loaded={items.length}
            total={total}
            showTotal={showTotal}
            onLoadMore={onLoadMore}
            scrollRef={scrollRef}
          />
        )}
      </div>
    </section>
  )
}

/**
 * 列表底部分页触发器。
 * - 进入视口时自动加载下一页（IntersectionObserver）
 * - 同时暴露一个手动按钮作为兜底
 * - 用 reqIdRef 风格的回调 ref 避免 onLoadMore 引用变化导致 observer 重建
 */
function LoadMore({
  loadingMore,
  autoLoad,
  loaded,
  total,
  showTotal,
  onLoadMore,
  scrollRef,
}: {
  loadingMore: boolean
  autoLoad: boolean
  loaded: number
  total: number
  showTotal: boolean
  onLoadMore: () => void
  scrollRef: React.RefObject<HTMLDivElement | null>
}) {
  const triggerRef = useRef<HTMLDivElement | null>(null)
  const onLoadMoreRef = useRef(onLoadMore)
  useEffect(() => {
    onLoadMoreRef.current = onLoadMore
  }, [onLoadMore])

  useEffect(() => {
    const el = triggerRef.current
    const root = scrollRef.current
    if (!el || !autoLoad) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loadingMore) {
          onLoadMoreRef.current()
        }
      },
      {
        root: root ?? null,
        // 提前 160px 触发，避免用户滚到底时还要等网络
        rootMargin: "0px 0px 160px 0px",
        threshold: 0,
      }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [autoLoad, loadingMore, scrollRef])

  return (
    <div
      ref={triggerRef}
      data-api="mail.list.load_more"
      className="relative px-4 md:px-6 py-7 flex flex-col items-center gap-3 min-h-[88px]"
    >
      {/* 顶部细线，营造"翻页"的仪式感 */}
      <span
        aria-hidden
        className="absolute top-0 left-1/2 -translate-x-1/2 w-16 h-px"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, rgba(212,182,140,0.35) 50%, transparent 100%)",
        }}
      />
      {loadingMore ? (
        <div
          className="inline-flex items-center gap-2.5 text-bone/45 text-[12px] tracking-wide"
          role="status"
          aria-live="polite"
        >
          <ArrowsClockwise
            size={11}
            weight="light"
            className="animate-spin text-starlight/80"
          />
          <span>正在加载更多 …</span>
        </div>
      ) : (
        <button
          type="button"
          onClick={onLoadMore}
          className="group relative inline-flex items-center gap-2 px-5 h-9 rounded-full text-[12px] tracking-wide text-bone/65 hover:text-bone border border-white/[0.08] hover:border-starlight/40 bg-white/[0.02] hover:bg-white/[0.05] backdrop-blur-sm transition-all duration-500 focus:outline-none focus-visible:border-starlight/60 focus-visible:text-bone"
        >
          <span>加载更多</span>
          <CaretDown
            size={11}
            weight="light"
            className="transition-transform duration-500 group-hover:translate-y-0.5"
          />
          <span
            aria-hidden
            className="absolute inset-0 -z-10 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-700 blur-md"
            style={{
              background:
                "radial-gradient(60% 100% at 50% 50%, rgba(212, 182, 140, 0.18) 0%, transparent 100%)",
            }}
          />
        </button>
      )}
      {showTotal && total > 0 && (
        <div className="text-mono-cosmic text-bone/30 text-[10px]">
          {String(loaded).padStart(2, "0")} / {String(total).padStart(2, "0")} 封
        </div>
      )}
    </div>
  )
}

function SkeletonList({ count = 5 }: { count?: number }) {
  return (
    <ul>
      {Array.from({ length: count }, (_, i) => (
        <li
          key={i}
          className="px-4 md:px-6 py-3.5 md:py-4 border-b border-white/[0.04]"
        >
          <div className="flex items-start gap-3.5">
            <div className="w-8 h-8 md:w-9 md:h-9 rounded-full bg-white/[0.04] animate-pulse" />
            <div className="flex-1 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div
                  className="h-3 w-24 bg-white/[0.05] rounded animate-pulse"
                  style={{ animationDelay: `${i * 40}ms` }}
                />
                <div
                  className="h-2.5 w-10 bg-white/[0.04] rounded animate-pulse"
                  style={{ animationDelay: `${i * 40}ms` }}
                />
              </div>
              <div
                className="h-3 w-3/4 bg-white/[0.05] rounded animate-pulse"
                style={{ animationDelay: `${i * 40 + 20}ms` }}
              />
              <div
                className="h-2.5 w-2/3 bg-white/[0.04] rounded animate-pulse"
                style={{ animationDelay: `${i * 40 + 40}ms` }}
              />
            </div>
          </div>
        </li>
      ))}
    </ul>
  )
}

function MailRow({
  email,
  index,
  active,
  onSelect,
  onStar,
}: {
  email: Email
  index: number
  active: boolean
  onSelect: () => void
  onStar: () => void
}) {
  return (
    <motion.li
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: Math.min(index * 0.02, 0.2) }}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            onSelect()
          }
        }}
        className={`group relative w-full text-left px-4 md:px-6 py-3.5 md:py-4 border-b border-white/[0.04] transition-colors duration-500 cursor-pointer focus:outline-none focus-visible:bg-white/[0.04] ${
          active
            ? "bg-white/[0.04]"
            : "hover:bg-white/[0.02]"
        }`}
      >
        {/* Active rail */}
        {active && (
          <span className="absolute left-0 top-3 bottom-3 w-px bg-starlight" />
        )}

        <div className="flex items-start gap-3 md:gap-3.5">
          {/* Avatar */}
          <div className="relative flex-shrink-0 w-8 h-8 md:w-9 md:h-9 rounded-full overflow-hidden border border-white/[0.08]">
            <span
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(135deg, #1a1428 0%, #0F0F22 50%, #0A0A1A 100%)",
              }}
            />
            <span className="absolute inset-0 flex items-center justify-center text-display italic font-light text-bone/85 text-[11px] md:text-[12.5px]">
              {email.from.initials}
            </span>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-2 md:gap-3 mb-0.5 md:mb-1">
              <div className="flex items-center gap-1.5 md:gap-2 min-w-0">
                <span
                  className={`truncate font-light tracking-tight ${
                    email.unread
                      ? "text-bone"
                      : "text-bone/55"
                  }`}
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "0.875rem",
                    fontStyle: "italic",
                    fontWeight: 300,
                  }}
                >
                  {email.from.name}
                </span>
                {email.labels.length > 0 && (
                  <div className="hidden lg:flex items-center gap-1">
                    {email.labels.slice(0, 2).map((id) => (
                      <span
                        key={id}
                        className={`w-1 h-1 rounded-full ${labels[id].tone} opacity-70`}
                      />
                    ))}
                  </div>
                )}
              </div>
              <span
                className={`flex-shrink-0 text-mono-cosmic text-[9px] md:text-[10px] ${
                  email.unread ? "text-starlight/80" : "text-bone/30"
                }`}
              >
                {email.stamp}
              </span>
            </div>

            <div
              className={`truncate text-[12.5px] md:text-[13px] leading-snug mb-0.5 md:mb-1 ${
                email.unread ? "text-bone/90" : "text-bone/60"
              }`}
            >
              {email.subject}
            </div>
            <div className="flex items-center gap-2">
              <p className="truncate text-[11px] md:text-[12px] text-bone/45 leading-snug flex-1 min-w-0">
                {email.preview}
              </p>
              {email.attachments && email.attachments.length > 0 && (
                <Paperclip
                  size={11}
                  weight="light"
                  className="flex-shrink-0 text-bone/35"
                />
              )}
            </div>
          </div>

          {/* Star —— 切换瞬间给一个轻微的 spring 弹跳，强化"点亮"反馈 */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onStar()
            }}
            aria-label="切换星标"
            aria-pressed={email.starred}
            className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center transition-colors duration-300 focus:outline-none focus-visible:text-bone active:scale-90 ${
              email.starred
                ? "text-starlight"
                : "text-bone/20 hover:text-bone/50"
            }`}
          >
            <motion.span
              key={email.starred ? "starred" : "plain"}
              initial={email.starred ? { scale: 0.5, opacity: 0.4 } : false}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 500, damping: 16 }}
              className="inline-flex"
            >
              <Star size={14} weight={email.starred ? "fill" : "light"} />
            </motion.span>
          </button>
        </div>
      </div>
    </motion.li>
  )
}
