"use client"

import { motion } from "motion/react"

const stats: { n: string; cap: string; sub: string }[] = [
  { n: "3,247", cap: "待寄出的信", sub: "正排队等月落" },
  { n: "1,409", cap: "已落座的星", sub: "本季度送达" },
  { n: "88", cap: "席 · 秋分", sub: "本季余席" },
  { n: "14", cap: "期印刷中", sub: "今秋付印" },
]

export function MarketingNumbers() {
  return (
    <section className="relative border-y border-white/[0.06] bg-void/20 backdrop-blur-sm">
      <div className="max-w-[1280px] mx-auto px-5 md:px-10">
        <div className="grid grid-cols-2 md:grid-cols-4">
          {stats.map((s, i) => (
            <motion.div
              key={s.cap}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.8, delay: i * 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="py-10 md:py-14 px-4 md:px-8 border-r border-white/[0.04] last:border-r-0 md:[&:nth-child(2)]:border-r md:[&:nth-child(4)]:border-r-0"
            >
              <div className="text-display text-4xl md:text-5xl text-bone tracking-[-0.03em] font-light">
                {s.n}
              </div>
              <div className="mt-4 text-mono-cosmic text-bone/45">
                {s.cap}
              </div>
              <div className="mt-2 text-[12.5px] text-bone/40 font-light">
                {s.sub}
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}
