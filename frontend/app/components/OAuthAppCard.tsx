"use client"

import { motion } from "motion/react"
import Link from "next/link"
import { ArrowUpRight, CheckCircle, Circle, Key } from "@phosphor-icons/react"
import { SCOPE_LABELS } from "@/lib/oauthApi"
import type { OAuthApp } from "@/lib/oauthApi"

function formatStamp(iso?: string | null) {
  if (!iso) return "未曾使用"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "未曾使用"
  const now = Date.now()
  const diff = (now - d.getTime()) / 1000
  if (diff < 60) return "方才"
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} 日前`
  return d.toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" })
}

export function OAuthAppCard({ app, href }: { app: OAuthApp; href: string }) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      className="group relative glass rounded-2xl p-7 md:p-8 overflow-hidden card-noise hover:border-starlight/30 transition-colors duration-700"
    >
      <div
        className="absolute -top-16 -right-16 w-56 h-56 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-1000 pointer-events-none"
        style={{
          background:
            "radial-gradient(circle, rgba(212,182,140,0.14) 0%, transparent 60%)",
        }}
      />

      <div className="relative flex items-start justify-between mb-7">
        <span className="w-11 h-11 rounded-full border border-white/[0.08] bg-white/[0.02] flex items-center justify-center text-starlight group-hover:border-starlight/40 transition-colors duration-700">
          <Key size={18} weight="light" />
        </span>
        <span
          className={`inline-flex items-center gap-1.5 text-[11.5px] tracking-[0.2em] uppercase ${
            app.isActive ? "text-starlight/80" : "text-bone/35"
          }`}
        >
          {app.isActive ? (
            <CheckCircle size={12} weight="fill" className="text-starlight" />
          ) : (
            <Circle size={12} weight="light" className="text-bone/35" />
          )}
          {app.isActive ? "运行中" : "已停用"}
        </span>
      </div>

      <div className="relative">
        <h3 className="text-display text-[clamp(1.375rem,2vw,1.625rem)] leading-[1.2] tracking-[-0.02em] text-bone mb-3 max-w-[22ch]">
          {app.name}
        </h3>
        {app.description ? (
          <p className="text-bone/55 text-[13.5px] leading-[1.8] font-light max-w-[36ch] mb-5 line-clamp-2">
            {app.description}
          </p>
        ) : (
          <p className="text-bone/30 text-[13.5px] italic font-light mb-5">未填写描述</p>
        )}

        <div className="flex flex-wrap gap-1.5 mb-5">
          {app.scopes.slice(0, 4).map((s) => (
            <span
              key={s}
              className="text-[10.5px] font-mono uppercase tracking-[0.18em] px-2 py-1 rounded-md border border-white/[0.08] bg-white/[0.02] text-bone/55"
            >
              {SCOPE_LABELS[s]?.name.split(" · ")[0] ?? s}
            </span>
          ))}
          {app.scopes.length > 4 && (
            <span className="text-[10.5px] font-mono uppercase tracking-[0.18em] px-2 py-1 text-bone/30">
              +{app.scopes.length - 4}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between pt-5 border-t border-white/[0.06]">
          <div className="text-mono-cosmic text-bone/30">
            最后使用 · {formatStamp(app.lastUsedAt)}
          </div>
          <Link
            href={href}
            className="group/link inline-flex items-center gap-1.5 text-[12.5px] text-bone/65 hover:text-bone transition-colors duration-500"
          >
            <span>管理</span>
            <ArrowUpRight
              size={12}
              weight="light"
              className="transition-transform duration-500 group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5"
            />
          </Link>
        </div>
      </div>
    </motion.article>
  )
}
