"use client"

import { motion } from "motion/react"
import { ArrowUpRight } from "@phosphor-icons/react"
import { Button } from "./Button"

export function MarketingCTA() {
  return (
    <section className="relative py-32 md:py-44">
      <div className="max-w-[1280px] mx-auto px-5 md:px-10">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-120px" }}
          transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
          className="relative overflow-hidden rounded-3xl glass-strong p-10 md:p-20 card-noise"
        >
          <div
            className="absolute -top-32 -left-32 w-[28rem] h-[28rem] rounded-full pointer-events-none opacity-70"
            style={{
              background:
                "radial-gradient(circle, rgba(184,168,217,0.20) 0%, transparent 60%)",
            }}
          />
          <div
            className="absolute -bottom-40 -right-40 w-[34rem] h-[34rem] rounded-full pointer-events-none opacity-80"
            style={{
              background:
                "radial-gradient(circle, rgba(212,182,140,0.18) 0%, transparent 60%)",
            }}
          />

          <div className="relative max-w-[44ch]">
            <div className="flex items-center gap-3 mb-8">
              <span className="w-1.5 h-1.5 rounded-full bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)] animate-pulse" />
              <span className="text-mono-cosmic text-bone/55">
                9 月 23 日 · 新月期 · 开放
              </span>
            </div>

            <h2 className="text-display text-[clamp(2.25rem,5.5vw,4.25rem)] leading-[1.05] tracking-[-0.03em] text-bone">
              <span>在</span>
              <span className="italic font-light text-starlight/90">秋分</span>
              <span> 那天，</span>
              <br />
              <span>打开</span>
              <span className="italic font-light text-starlight/90">邮箱</span>
              <span>。</span>
            </h2>

            <p className="mt-8 text-bone/60 text-[15.5px] leading-[1.9] font-light">
              我们于新月那天开启今年的席位。 写下你的第一封慢信 — 也许它会在你写完的第二天夜里， 在某扇窗前轻轻落下。
            </p>

            <div className="mt-12 flex flex-col sm:flex-row gap-3">
              <Button
                variant="inverted"
                size="lg"
                href="/mail"
                trailing={<ArrowUpRight size={14} weight="light" />}
              >
                进入邮箱
              </Button>
              <Button
                variant="ghost"
                size="lg"
                href="/auth/login"
              >
                登录现有席位
              </Button>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}
