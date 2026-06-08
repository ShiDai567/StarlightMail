"use client"

import { motion } from "motion/react"

export function MarketingManifesto() {
  return (
    <section id="manifesto" className="relative py-32 md:py-44">
      <div className="max-w-[1280px] mx-auto px-5 md:px-10">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_1.6fr] gap-12 md:gap-20">
          <div className="md:sticky md:top-32 md:self-start">
            <div className="flex items-center gap-3 mb-6">
              <span className="w-8 h-px bg-starlight/60" />
              <span className="text-mono-cosmic text-bone/55">理念</span>
            </div>
            <h2 className="text-display text-[clamp(1.875rem,3.6vw,2.75rem)] leading-[1.1] tracking-[-0.025em] text-bone max-w-[12ch]">
              <span className="italic font-light text-starlight/90">我们</span>
              <span> 不是</span>
              <br />
              <span>新邮件。</span>
              <br />
              <span>我们只是</span>
              <br />
              <span>把邮件</span>
              <span className="italic font-light text-starlight/90">放慢</span>
              <span>。</span>
            </h2>
          </div>

          <div className="space-y-10">
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
              className="text-display italic font-light text-bone/90 text-[clamp(1.5rem,2.6vw,2rem)] leading-[1.45] tracking-[-0.015em] max-w-[28ch]"
            >
              “按了发送之后， 我希望信还会在我身边多待一会儿 — 等我把灯吹灭。”
            </motion.p>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.9, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="text-bone/65 text-[15.5px] leading-[1.95] font-light max-w-[60ch]"
            >
              <span className="text-bone">邮件不必是快的。</span>{" "}
              字句在被读懂之前，需要先被写完；在被写完之前，需要先被想到。 慢，是给这个过程留出位置 — 留出咖啡凉掉的半小时， 留出窗外那只不肯走的猫， 留出我们在按下发送之后、又想补一句、又最终没补的那种克制。
            </motion.p>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.9, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="text-bone/65 text-[15.5px] leading-[1.95] font-light max-w-[60ch]"
            >
              <span className="text-bone">我们替你等。</span>{" "}
              当你写完一封信，按下发送，我们不立即把它放上铁轨。 我们等月落，等一个比发送键更温柔的入口； 我们等收件人从一天的劳作中抬起头， 等他的窗外恰好有星星。
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.9, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="pt-6"
            >
              <div className="editorial-divider mb-8" />
              <div className="text-mono-cosmic text-bone/30 mb-3">
                编辑手记 · 第七期
              </div>
              <p className="text-display italic font-light text-bone/70 text-[15.5px] leading-[1.7] max-w-[58ch]">
                我们之所以选择让软件“等一会儿”， 不是为了技术演示。 是因为我们仍然相信， 一封信在抵达之前的那段沉默，本身就是一种礼节。
              </p>
              <div className="mt-5 text-mono-cosmic text-bone/35">
                — Maren Olafsson · 主编
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  )
}
