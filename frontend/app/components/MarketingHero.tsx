"use client"

import { motion } from "motion/react"
import { ArrowUpRight, Sparkle } from "@phosphor-icons/react"
import { Button } from "./Button"
import { membershipContact } from "@/lib/accountNavigation"

export function MarketingHero() {
  return (
    <section className="relative min-h-screen flex flex-col">
      <div className="flex-1 flex flex-col w-full max-w-[1280px] mx-auto px-5 md:px-10 pt-28 md:pt-40">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
          className="flex items-center gap-3 mb-10"
        >
          <span className="w-8 h-px bg-starlight/60" />
          <span className="text-mono-cosmic text-bone/55">
            致 · 在月落时分抬头的人
          </span>
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.3, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          className="text-display text-[clamp(2.75rem,7.5vw,6.25rem)] leading-[1.02] tracking-[-0.035em] text-bone max-w-[18ch]"
        >
          <span className="block">一封</span>
          <span className="block">
            <span className="italic font-light text-starlight/90">慢慢读</span>
            <span className="text-bone">的信。</span>
          </span>
        </motion.h1>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.2, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="mt-12 grid grid-cols-1 md:grid-cols-[1.1fr_1fr] gap-12 md:gap-20 items-end"
        >
          <p className="text-bone/65 text-[15.5px] md:text-[16.5px] leading-[1.85] font-light max-w-[44ch]">
            我们把寄信按天象排期，把读信按心情落座。 在按下发送的下一瞬，让字句先穿越一整夜的寂静 —
            <span className="text-bone/90">等到月落，等到有人在窗前醒着，再把信封轻轻放下。</span>
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 md:justify-end">
            <Button
              variant="primary"
              size="lg"
              href="/mail"
              leading={<Sparkle size={14} weight="light" />}
            >
              进入邮箱
            </Button>
            <Button
              variant="ghost"
              size="lg"
              href={membershipContact}
              trailing={<ArrowUpRight size={14} weight="light" />}
            >
              申请入会
            </Button>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.5, delay: 0.7 }}
          className="mt-auto pt-8 md:pt-12 pb-4 md:pb-8 flex flex-wrap items-center gap-x-10 gap-y-3 text-mono-cosmic text-bone/30"
        >
          <span>慢投递 · 6 — 72 小时</span>
          <span className="hidden sm:inline w-1 h-1 rounded-full bg-bone/20" />
          <span>按月相、节气、潮汐排期</span>
          <span className="hidden sm:inline w-1 h-1 rounded-full bg-bone/20" />
          <span>无通知 · 无横幅 · 无小红点</span>
        </motion.div>
      </div>
    </section>
  )
}
