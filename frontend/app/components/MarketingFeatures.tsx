"use client"

import { motion } from "motion/react"
import { MoonStars, Hourglass, UserCirclePlus, BookOpenText } from "@phosphor-icons/react"

const features = [
  {
    Icon: MoonStars,
    eyebrow: "天象排期",
    title: "字句，穿越一整夜。",
    body:
      "我们按月相、潮汐、节气替你排期。 发送键按下之后，你的信件在站台上等月落， 等一个比通知更温柔的入口。",
    spec: "I",
  },
  {
    Icon: Hourglass,
    eyebrow: "慢投递",
    title: "收件人不会知道它何时来。",
    body:
      "6 至 72 小时之间任选。 你写完一封信，它自己决定哪一夜、 哪一阵风抵达那扇窗。",
    spec: "II",
  },
  {
    Icon: UserCirclePlus,
    eyebrow: "客席提名",
    title: "在续费的同一信封里，附上一位朋友。",
    body:
      "在册会员可提名一位客人，仅限当季。 不结转，不立先例。 这是一封只允许写一次的请柬。",
    spec: "III",
  },
  {
    Icon: BookOpenText,
    eyebrow: "月相刻度",
    title: "按天体的规制，刻下字句。",
    body:
      "字号、行距、字间距， 按月相、节气、潮汐的刻度来。 你的信箱看上去，像一卷摊开的天体图。",
    spec: "IV",
  },
]

export function MarketingFeatures() {
  return (
    <section id="features" className="relative py-32 md:py-44">
      <div className="max-w-[1280px] mx-auto px-5 md:px-10">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_1.4fr] gap-12 md:gap-20 mb-20 md:mb-28">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <span className="w-8 h-px bg-starlight/60" />
              <span className="text-mono-cosmic text-bone/55">特性</span>
            </div>
            <h2 className="text-display text-[clamp(2rem,4.5vw,3.25rem)] leading-[1.1] tracking-[-0.025em] text-bone max-w-[14ch]">
              <span className="italic font-light text-starlight/90">慢</span>
              <span> 是给</span>
              <br />
              <span>这个过程</span>
              <br />
              <span>留出位置。</span>
            </h2>
          </div>
          <p className="text-bone/55 text-[15px] md:text-[16px] leading-[1.9] font-light max-w-[52ch] self-end">
            邮件不必是快的。 字句在被读懂之前，需要先被写完； 在被写完之前，需要先被想到。 我们替你想到了这一层 —
            <span className="text-bone/85">剩下的，我们替你等。</span>
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6">
          {features.map((f, i) => (
            <motion.article
              key={f.eyebrow}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-100px" }}
              transition={{ duration: 0.9, delay: i * 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="group relative glass rounded-2xl p-8 md:p-10 overflow-hidden card-noise hover:border-starlight/30 transition-colors duration-700"
            >
              <div
                className="absolute -top-12 -right-12 w-48 h-48 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-1000 pointer-events-none"
                style={{
                  background:
                    "radial-gradient(circle, rgba(212,182,140,0.12) 0%, transparent 60%)",
                }}
              />

              <div className="relative flex items-start justify-between mb-12">
                <span className="w-11 h-11 rounded-full border border-white/[0.08] bg-white/[0.02] flex items-center justify-center text-starlight group-hover:border-starlight/40 transition-colors duration-700">
                  <f.Icon size={18} weight="light" />
                </span>
                <span className="text-mono-cosmic text-bone/25 pt-1">
                  {f.spec}
                </span>
              </div>

              <div className="relative">
                <div className="text-mono-cosmic text-starlight/70 mb-4">
                  {f.eyebrow}
                </div>
                <h3 className="text-display text-[clamp(1.5rem,2.4vw,1.875rem)] leading-[1.2] tracking-[-0.02em] text-bone mb-5 max-w-[20ch]">
                  {f.title}
                </h3>
                <p className="text-bone/55 text-[14px] leading-[1.85] font-light max-w-[40ch]">
                  {f.body}
                </p>
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  )
}
