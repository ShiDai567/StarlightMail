"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { Check, Copy, Eye, EyeSlash, Sparkle } from "@phosphor-icons/react"

interface OAuthCredentialsRevealProps {
  clientId: string
  clientSecret?: string | null
  /** 首次出现时（创建后）显示「蜡封」动效 */
  ceremony?: boolean
  /** 已展示过之后，是否允许再次切换显隐 */
  revealable?: boolean
}

export function OAuthCredentialsReveal({
  clientId,
  clientSecret,
  ceremony = false,
  revealable = true,
}: OAuthCredentialsRevealProps) {
  const [sealBroken, setSealBroken] = useState(!ceremony)
  const [secretShown, setSecretShown] = useState(!ceremony)
  const [copied, setCopied] = useState<"id" | "secret" | null>(null)
  const [acknowledged, setAcknowledged] = useState(!ceremony)

  const copy = async (text: string, which: "id" | "secret") => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(which)
      window.setTimeout(() => setCopied((c) => (c === which ? null : c)), 1600)
    } catch {
      /* noop */
    }
  }

  return (
    <div className="space-y-4">
      <CredentialRow
        label="client_id"
        note="应用的公开编号 · 可分享"
        value={clientId}
        onCopy={() => copy(clientId, "id")}
        copied={copied === "id"}
      />

      <AnimatePresence mode="wait" initial={false}>
        {!sealBroken ? (
          <motion.div
            key="seal"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="relative rounded-2xl border border-white/[0.08] bg-white/[0.02] p-8 overflow-hidden card-noise"
          >
            <div
              className="absolute -top-20 -right-20 w-56 h-56 rounded-full pointer-events-none opacity-70"
              style={{
                background:
                  "radial-gradient(circle, rgba(212,182,140,0.18) 0%, transparent 60%)",
              }}
            />
            <div className="relative flex flex-col items-center text-center">
              <div className="text-mono-cosmic text-bone/45 mb-5">
                client_secret · 落印
              </div>
              <button
                type="button"
                onClick={() => setSealBroken(true)}
                aria-label="揭开蜡封"
                className="group/seal relative w-20 h-20 mb-5"
              >
                <span
                  className="absolute inset-0 rounded-full opacity-90"
                  style={{
                    background:
                      "radial-gradient(circle at 35% 30%, #E5CFA6 0%, #D4B68C 35%, #A4895E 70%, #6B5436 100%)",
                    boxShadow:
                      "inset 0 2px 4px rgba(255,240,200,0.45), inset 0 -8px 16px rgba(0,0,0,0.45), 0 10px 30px -10px rgba(212,182,140,0.6)",
                  }}
                />
                <span
                  className="absolute inset-2 rounded-full border border-starlight-soft/40 transition-transform duration-700 group-hover/seal:scale-105"
                  style={{
                    background:
                      "radial-gradient(circle, transparent 50%, rgba(0,0,0,0.15) 100%)",
                  }}
                />
                <svg
                  viewBox="0 0 40 40"
                  className="absolute inset-0 m-auto w-9 h-9 text-void/80"
                  aria-hidden
                >
                  <path
                    d="M20 6 L22 17 L33 20 L22 23 L20 34 L18 23 L7 20 L18 17 Z"
                    fill="currentColor"
                    opacity="0.9"
                  />
                </svg>
                <span className="absolute -inset-3 rounded-full border border-starlight/30 scale-75 opacity-0 group-hover/seal:scale-100 group-hover/seal:opacity-100 transition-all duration-700" />
              </button>
              <p className="text-bone/60 text-[13.5px] leading-[1.85] font-light max-w-[34ch]">
                蜡封之下，藏着这只信鸽的密钥。{" "}
                <span className="text-bone/85">点破它，</span>密钥将只此一次完整呈现。
              </p>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="revealed"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            className="relative rounded-2xl border border-starlight/25 bg-starlight/[0.04] p-7 overflow-hidden card-noise"
          >
            <div
              className="absolute -top-12 -right-12 w-40 h-40 rounded-full pointer-events-none opacity-50"
              style={{
                background:
                  "radial-gradient(circle, rgba(212,182,140,0.20) 0%, transparent 60%)",
              }}
            />
            <div className="relative">
              <div className="flex items-center justify-between mb-4">
                <div className="text-mono-cosmic text-starlight/80">
                  client_secret · 已启封
                </div>
                {revealable && (
                  <button
                    type="button"
                    onClick={() => setSecretShown((s) => !s)}
                    className="inline-flex items-center gap-1.5 text-[12px] text-bone/55 hover:text-bone transition-colors duration-500"
                    aria-label={secretShown ? "隐藏密钥" : "显示密钥"}
                  >
                    {secretShown ? (
                      <EyeSlash size={13} weight="light" />
                    ) : (
                      <Eye size={13} weight="light" />
                    )}
                    {secretShown ? "遮住" : "看一眼"}
                  </button>
                )}
              </div>

              <div className="relative font-mono text-[12.5px] leading-[1.7] text-bone/85 break-all select-all p-4 rounded-xl bg-void/40 border border-white/[0.06]">
                {secretShown ? (
                  <RevealText text={clientSecret ?? ""} />
                ) : (
                  <span className="tracking-[0.3em] text-bone/30">
                    •••••••••••••••••••••••••••••••••••••••••••••••••••••
                  </span>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => clientSecret && copy(clientSecret, "secret")}
                  disabled={!clientSecret}
                  className="inline-flex items-center gap-1.5 text-[12.5px] text-bone/70 hover:text-bone transition-colors duration-500 disabled:opacity-40"
                >
                  {copied === "secret" ? (
                    <>
                      <Check size={13} weight="bold" className="text-starlight" />
                      <span className="text-starlight">已抄录</span>
                    </>
                  ) : (
                    <>
                      <Copy size={13} weight="light" />
                      <span>抄录密钥</span>
                    </>
                  )}
                </button>

                {ceremony && (
                  <label className="flex items-center gap-2.5 cursor-pointer select-none group">
                    <span
                      role="checkbox"
                      aria-checked={acknowledged}
                      tabIndex={0}
                      onClick={() => setAcknowledged((a) => !a)}
                      onKeyDown={(e) => {
                        if (e.key === " " || e.key === "Enter") {
                          e.preventDefault()
                          setAcknowledged((a) => !a)
                        }
                      }}
                      className={`relative w-4 h-4 rounded border transition-all duration-500 flex items-center justify-center ${
                        acknowledged
                          ? "border-starlight/60 bg-starlight/20"
                          : "border-white/15 bg-white/[0.02] group-hover:border-white/30"
                      }`}
                    >
                      {acknowledged && (
                        <motion.svg
                          initial={{ pathLength: 0, opacity: 0 }}
                          animate={{ pathLength: 1, opacity: 1 }}
                          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                          viewBox="0 0 16 16"
                          className="w-2.5 h-2.5 text-starlight"
                        >
                          <motion.path
                            d="M3 8.5 L6.5 12 L13 4.5"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </motion.svg>
                      )}
                    </span>
                    <span className="text-[12.5px] text-bone/60">我已妥善保管此密钥</span>
                  </label>
                )}
              </div>

              {ceremony && (
                <div className="mt-5 pt-5 border-t border-white/[0.06] flex items-start gap-2.5">
                  <Sparkle size={13} weight="light" className="text-starlight/70 flex-shrink-0 mt-0.5" />
                  <p className="text-[12px] text-bone/45 leading-[1.7] font-light">
                    密钥仅在创建时完整呈现一次。 若不慎遗失，请使用「刷新密钥」重新铸一只。
                  </p>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function CredentialRow({
  label,
  note,
  value,
  onCopy,
  copied,
}: {
  label: string
  note: string
  value: string
  onCopy: () => void
  copied: boolean
}) {
  return (
    <div className="relative rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6 overflow-hidden card-noise">
      <div className="flex items-center justify-between mb-3">
        <div>
          <div className="text-mono-cosmic text-bone/45">{label}</div>
          <div className="text-[11.5px] text-bone/35 mt-1 font-light">{note}</div>
        </div>
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex items-center gap-1.5 text-[12.5px] text-bone/65 hover:text-bone transition-colors duration-500"
        >
          {copied ? (
            <>
              <Check size={13} weight="bold" className="text-starlight" />
              <span className="text-starlight">已抄录</span>
            </>
          ) : (
            <>
              <Copy size={13} weight="light" />
              <span>抄录</span>
            </>
          )}
        </button>
      </div>
      <div className="font-mono text-[12.5px] leading-[1.7] text-bone/80 break-all select-all p-3.5 rounded-lg bg-void/30 border border-white/[0.04]">
        {value}
      </div>
    </div>
  )
}

function RevealText({ text }: { text: string }) {
  return (
    <span aria-label="client secret">
      {text.split("").map((ch, i) => (
        <motion.span
          key={`${i}-${ch}`}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: i * 0.012, ease: [0.16, 1, 0.3, 1] }}
          className="inline-block"
        >
          {ch}
        </motion.span>
      ))}
    </span>
  )
}
