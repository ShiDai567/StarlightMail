"use client"

import { motion } from "motion/react"
import { Check } from "@phosphor-icons/react"
import { Button } from "./Button"
import { membershipContact } from "@/lib/accountNavigation"

const tiers = [
  {
    name: "散客",
    cap: "Wanderer",
    price: "免费",
    cadence: "永久",
    pitch: "写一封慢信，先把字句想清楚。",
    perks: [
      "无限制收信",
      "3 封 / 月 慢投递",
      "1 张会员卡 · 印刷级排版",
      "公共视野 · 每周一更",
    ],
    accent: false,
    cta: "开始写信",
    href: "/mail?compose=1",
  },
  {
    name: "会员",
    cap: "Member",
    price: "¥38",
    cadence: "/ 月",
    pitch: "字句在发送后，仍有最后一夜。",
    perks: [
      "无限慢投递 · 6 — 72 小时",
      "星标 · 归档 · 草稿",
      "4 期 / 年 印刷刊物",
      "天象日历 · 月相、节气、潮汐",
    ],
    accent: true,
    cta: "申请入会",
    href: membershipContact,
  },
  {
    name: "通讯会员",
    cap: "Salon",
    price: "¥128",
    cadence: "/ 月",
    pitch: "客席提名 · 雅集 · 印刷物。",
    perks: [
      "会员全部权限",
      "当季一次的客席提名",
      "雅集 · 雷克雅未克、京都、雅典",
      "14 期 / 年 · 平邮寄到府",
    ],
    accent: false,
    cta: "通讯咨询",
    href: "mailto:editor@nocturne.journal",
  },
]

export function MarketingPricing() {
  return (
    <section id="pricing" className="relative py-32 md:py-44">
      <div className="max-w-[1280px] mx-auto px-5 md:px-10">
        <div className="max-w-[60ch] mb-20 md:mb-24">
          <div className="flex items-center gap-3 mb-6">
            <span className="w-8 h-px bg-starlight/60" />
            <span className="text-mono-cosmic text-bone/55">定价</span>
          </div>
          <h2 className="text-display text-[clamp(2rem,4.5vw,3.25rem)] leading-[1.1] tracking-[-0.025em] text-bone">
            <span>三档席位，</span>
            <span className="italic font-light text-starlight/90">按月相</span>
            <span> 排期。</span>
          </h2>
          <p className="mt-6 text-bone/55 text-[15px] leading-[1.85] font-light max-w-[52ch]">
            散客无门槛。 会员与通讯会员按季度续费， 每年 9 月 23 日（秋分）开放新席位， 额满即止。
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-6">
          {tiers.map((t, i) => (
            <motion.div
              key={t.name}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-100px" }}
              transition={{ duration: 0.9, delay: i * 0.1, ease: [0.16, 1, 0.3, 1] }}
              className={`relative rounded-2xl p-8 md:p-10 flex flex-col overflow-hidden card-noise transition-colors duration-700 ${
                t.accent
                  ? "glass-strong border-starlight/30"
                  : "glass hover:border-starlight/20"
              }`}
            >
              {t.accent && (
                <div className="absolute -top-32 -right-20 w-72 h-72 rounded-full opacity-50 pointer-events-none"
                  style={{
                    background:
                      "radial-gradient(circle, rgba(212,182,140,0.18) 0%, transparent 60%)",
                  }}
                />
              )}

              <div className="relative">
                <div className="flex items-baseline justify-between mb-2">
                  <h3 className="text-display text-[1.5rem] text-bone tracking-[-0.015em]">
                    {t.name}
                  </h3>
                  <span className="text-mono-cosmic text-bone/40">
                    {t.cap}
                  </span>
                </div>

                <div className="mt-8 flex items-baseline gap-1.5">
                  <span className="text-display text-[clamp(2.5rem,4vw,3.25rem)] leading-none tracking-[-0.025em] text-bone font-light">
                    {t.price}
                  </span>
                  <span className="text-mono-cosmic text-bone/40 pb-1">
                    {t.cadence}
                  </span>
                </div>

                <p className="mt-5 text-bone/55 text-[13.5px] leading-[1.7] font-light italic font-[var(--font-display)]">
                  {t.pitch}
                </p>

                <div className="editorial-divider my-7" />

                <ul className="space-y-3.5">
                  {t.perks.map((p) => (
                    <li
                      key={p}
                      className="flex items-start gap-3 text-[13.5px] text-bone/70 font-light leading-[1.55]"
                    >
                      <span className="flex-shrink-0 mt-1 w-3.5 h-3.5 rounded-full border border-starlight/30 flex items-center justify-center">
                        <Check size={8} weight="bold" className="text-starlight" />
                      </span>
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>

                <Button
                  variant={t.accent ? "inverted" : "primary"}
                  size="md"
                  href={t.href}
                  className="w-full mt-10"
                >
                  {t.cta}
                </Button>
              </div>
            </motion.div>
          ))}
        </div>

        <p className="mt-12 text-mono-cosmic text-bone/30 max-w-[60ch]">
          秋季席位将于 9 月 23 日 · 新月期开放。 续费按节气，不按年度。
        </p>
      </div>
    </section>
  )
}
