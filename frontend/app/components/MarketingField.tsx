"use client"

import { motion } from "motion/react"
import Link from "next/link"
import { ArrowUpRight } from "@phosphor-icons/react"

const items = [
  {
    eyebrow: "今夜 · 莫纳克亚",
    title: "天象速报",
    body:
      "残月，照明率 14.2%。 月落 04:12，月升 22:48。 23:00 后仙女座高悬南天。",
    meta: "Mauna Kea Observatory",
    href: "/mail",
  },
  {
    eyebrow: "会员之约 · 秋分",
    title: "余 88 席。",
    body:
      "本季我们做了一处小调整： 在册会员可在自己续费的同一信封中， 附上一位客人的提名，仅限当季一次。",
    meta: "The Constellation Club",
    href: "/mail",
  },
  {
    eyebrow: "野外科考 · 阿塔卡马",
    title: "ALMA 访客台地。",
    body:
      "半晚观测，南天窗口比原营地更宽。 帐篷已换成三人款，给器材箱留出更宽裕的空间。",
    meta: "Atacama Field Expedition",
    href: "/mail",
  },
]

export function MarketingField() {
  return (
    <section id="field" className="relative py-32 md:py-44">
      <div className="max-w-[1280px] mx-auto px-5 md:px-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 mb-16 md:mb-20">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <span className="w-8 h-px bg-starlight/60" />
              <span className="text-mono-cosmic text-bone/55">视野</span>
            </div>
            <h2 className="text-display text-[clamp(2rem,4.5vw,3.25rem)] leading-[1.1] tracking-[-0.025em] text-bone max-w-[16ch]">
              <span>在</span>
              <span className="italic font-light text-starlight/90">第十四期</span>
              <span> 里</span>
              <br />
              <span>我们写到的</span>
              <span className="italic font-light text-starlight/90">天与地</span>
              <span>。</span>
            </h2>
          </div>
          <Link
            href="/mail"
            className="group inline-flex items-center gap-2 text-[12.5px] text-bone/55 hover:text-bone transition-colors duration-500 self-start md:self-end"
          >
            <span>打开收件箱</span>
            <ArrowUpRight
              size={13}
              weight="light"
              className="transition-transform duration-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-6">
          {items.map((it, i) => (
            <motion.div
              key={it.title}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-100px" }}
              transition={{ duration: 0.9, delay: i * 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="group relative"
            >
              <Link
                href={it.href}
                className="block glass rounded-2xl p-7 md:p-8 h-full hover:border-starlight/30 transition-colors duration-700 relative overflow-hidden card-noise"
              >
                <div
                  className="absolute -bottom-16 -left-16 w-56 h-56 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-1000 pointer-events-none"
                  style={{
                    background:
                      "radial-gradient(circle, rgba(184,168,217,0.10) 0%, transparent 60%)",
                  }}
                />
                <div className="relative">
                  <div className="text-mono-cosmic text-bone/40 mb-5">
                    {it.eyebrow}
                  </div>
                  <h3 className="text-display text-[clamp(1.375rem,2.2vw,1.75rem)] leading-[1.2] tracking-[-0.02em] text-bone italic font-light mb-5 max-w-[18ch]">
                    {it.title}
                  </h3>
                  <p className="text-bone/55 text-[13.5px] leading-[1.85] font-light max-w-[36ch]">
                    {it.body}
                  </p>
                  <div className="mt-8 pt-5 border-t border-white/[0.05] flex items-center justify-between">
                    <span className="text-mono-cosmic text-bone/30">
                      {it.meta}
                    </span>
                    <ArrowUpRight
                      size={13}
                      weight="light"
                      className="text-bone/30 group-hover:text-starlight group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-500"
                    />
                  </div>
                </div>
              </Link>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}
