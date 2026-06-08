"use client"

import { Check } from "@phosphor-icons/react"
import { SCOPE_GROUPS, SCOPE_LABELS } from "@/lib/oauthApi"

interface OAuthScopeListProps {
  scopes: string[]
  /** 是否处于可编辑模式（带 checkbox 风格） */
  editable?: boolean
  selected?: string[]
  onToggle?: (scope: string) => void
  /** 紧凑模式（用于卡片中显示） */
  compact?: boolean
}

export function OAuthScopeList({
  scopes,
  editable = false,
  selected = [],
  onToggle,
  compact = false,
}: OAuthScopeListProps) {
  if (compact) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {scopes.map((s) => (
          <span
            key={s}
            className="text-[10.5px] font-mono uppercase tracking-[0.18em] px-2 py-1 rounded-md border border-white/[0.08] bg-white/[0.02] text-bone/55"
          >
            {SCOPE_LABELS[s]?.name.split(" · ")[0] ?? s}
          </span>
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-7">
      {SCOPE_GROUPS.map((g) => {
        const groupScopes = g.scopes.filter((s) => editable || scopes.includes(s))
        if (groupScopes.length === 0) return null
        return (
          <div key={g.key}>
            <div className="text-mono-cosmic text-bone/40 mb-3.5">{g.label}</div>
            <ul className="space-y-2.5">
              {groupScopes.map((s) => {
                const meta = SCOPE_LABELS[s] ?? { name: s, desc: "" }
                const isOn = editable ? selected.includes(s) : scopes.includes(s)
                return (
                  <li
                    key={s}
                    className={`relative rounded-xl border transition-colors duration-500 ${
                      isOn
                        ? "border-starlight/25 bg-starlight/[0.04]"
                        : "border-white/[0.06] bg-white/[0.015]"
                    }`}
                  >
                    {editable ? (
                      <button
                        type="button"
                        onClick={() => onToggle?.(s)}
                        className="w-full text-left p-4 flex items-start gap-3.5"
                      >
                        <ScopeCheckbox checked={isOn} />
                        <div className="flex-1 min-w-0">
                          <div className="text-mono-cosmic text-bone/65 mb-1">
                            {meta.name}
                          </div>
                          <div className="text-[13px] text-bone/55 leading-[1.7] font-light">
                            {meta.desc}
                          </div>
                        </div>
                      </button>
                    ) : (
                      <div className="p-4 flex items-start gap-3.5">
                        <ScopeCheckbox checked={isOn} readOnly />
                        <div className="flex-1 min-w-0">
                          <div className="text-mono-cosmic text-bone/65 mb-1">
                            {meta.name}
                          </div>
                          <div className="text-[13px] text-bone/55 leading-[1.7] font-light">
                            {meta.desc}
                          </div>
                        </div>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

function ScopeCheckbox({ checked, readOnly }: { checked: boolean; readOnly?: boolean }) {
  return (
    <span
      className={`relative w-4 h-4 rounded border flex-shrink-0 mt-0.5 flex items-center justify-center transition-all duration-500 ${
        checked
          ? "border-starlight/60 bg-starlight/20"
          : "border-white/15 bg-white/[0.02]"
      } ${readOnly ? "" : ""}`}
    >
      {checked && (
        <svg viewBox="0 0 16 16" className="w-2.5 h-2.5 text-starlight">
          <path
            d="M3 8.5 L6.5 12 L13 4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  )
}
