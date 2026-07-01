"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { motion, AnimatePresence } from "motion/react"
import { PenNib, X, List } from "@phosphor-icons/react"

const links = [
  { label: "特性", href: "/#features" },
  { label: "理念", href: "/#manifesto" },
  { label: "定价", href: "/#pricing" },
  { label: "视野", href: "/#field" },
]

export function SiteNav() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  useEffect(() => {
    if (!mobileOpen) return
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false)
    }
    document.addEventListener("keydown", onEsc)
    return () => document.removeEventListener("keydown", onEsc)
  }, [mobileOpen])

  return (
    <>
      <motion.header
        initial={{ y: -16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        className={`fixed top-0 inset-x-0 z-50 transition-all duration-700 ${
          scrolled
            ? "backdrop-blur-xl bg-void/55 border-b border-white/[0.06]"
            : "bg-transparent border-b border-transparent"
        }`}
      >
        <div className="max-w-[1280px] mx-auto h-16 md:h-[68px] px-5 md:px-10 flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5 group">
            <span className="relative w-6 h-6 flex items-center justify-center">
              <span className="absolute inset-0 rounded-full bg-starlight/20 blur-md group-hover:bg-starlight/40 transition-all duration-700" />
              <svg viewBox="0 0 24 24" className="relative w-4 h-4 text-starlight" aria-label="StarlightMail 星标">
                <path
                  d="M12 2 L13.5 9 L20 10.5 L13.5 12 L12 19 L10.5 12 L4 10.5 L10.5 9 Z"
                  fill="currentColor"
                  opacity="0.9"
                />
              </svg>
            </span>
            <span className="text-display text-lg text-bone tracking-tight">
              StarlightMail
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 ml-2" aria-label="主导航">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="text-[12.5px] text-bone/55 hover:text-bone transition-colors duration-500 tracking-wide"
              >
                {l.label}
              </Link>
            ))}
          </nav>

          <div className="flex-1" />

          <Link
            href="/oauth"
            className="hidden sm:inline-flex text-[12.5px] text-bone/55 hover:text-bone transition-colors duration-500 tracking-wide"
          >
            凭证台
          </Link>
          <span className="hidden sm:inline text-bone/15">·</span>
          <Link
            href="/auth/login"
            className="hidden sm:inline-flex text-[12.5px] text-bone/55 hover:text-bone transition-colors duration-500 tracking-wide"
          >
            登录
          </Link>

          <Link
            href="/mail"
            className="group relative inline-flex items-center gap-2 h-9 px-4 rounded-full text-[12.5px] font-medium tracking-wide overflow-hidden transition-all duration-500 active:scale-[0.98] bg-bone text-void border border-transparent hover:scale-[1.02]"
          >
            <PenNib size={13} weight="light" className="relative z-10" />
            <span className="relative z-10">写信</span>
            <span className="absolute inset-0 bg-starlight translate-y-full group-hover:translate-y-0 transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]" />
          </Link>

          <button
            onClick={() => setMobileOpen(true)}
            aria-label="打开菜单"
            className="md:hidden w-9 h-9 rounded-full border border-white/[0.06] bg-white/[0.02] text-bone/60 flex items-center justify-center"
          >
            <List size={16} weight="light" />
          </button>
        </div>
      </motion.header>

      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-[60] bg-black/50 md:hidden"
            />
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed top-0 right-0 bottom-0 z-[70] w-[280px] md:hidden bg-void/95 backdrop-blur-xl border-l border-white/[0.06] p-6 flex flex-col"
            >
              <div className="flex items-center justify-between mb-8">
                <span className="text-display text-lg text-bone">StarlightMail</span>
                <button
                  onClick={() => setMobileOpen(false)}
                  aria-label="关闭菜单"
                  className="w-8 h-8 rounded-full border border-white/[0.06] bg-white/[0.02] text-bone/60 flex items-center justify-center"
                >
                  <X size={14} weight="bold" />
                </button>
              </div>
              <nav className="flex flex-col gap-4" aria-label="移动端导航">
                {links.map((l) => (
                  <Link
                    key={l.href}
                    href={l.href}
                    onClick={() => setMobileOpen(false)}
                    className="text-[14px] text-bone/65 hover:text-bone transition-colors duration-500 tracking-wide py-2"
                  >
                    {l.label}
                  </Link>
                ))}
                <div className="h-px bg-white/[0.06] my-2" />
                <Link
                  href="/oauth"
                  onClick={() => setMobileOpen(false)}
                  className="text-[14px] text-bone/65 hover:text-bone transition-colors duration-500 tracking-wide py-2"
                >
                  凭证台
                </Link>
                <Link
                  href="/auth/login"
                  onClick={() => setMobileOpen(false)}
                  className="text-[14px] text-bone/65 hover:text-bone transition-colors duration-500 tracking-wide py-2"
                >
                  登录
                </Link>
              </nav>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  )
}
