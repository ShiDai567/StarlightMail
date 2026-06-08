import Link from "next/link"

const cols: { title: string; items: { label: string; href: string }[] }[] = [
  {
    title: "产品",
    items: [
      { label: "主页", href: "/" },
      { label: "邮箱", href: "/mail" },
      { label: "特性", href: "/#features" },
      { label: "定价", href: "/#pricing" },
    ],
  },
  {
    title: "视野",
    items: [
      { label: "理念", href: "/#manifesto" },
      { label: "印刷物", href: "/#field" },
      { label: "更新日志", href: "#" },
      { label: "天象日历", href: "#" },
    ],
  },
  {
    title: "会员",
    items: [
      { label: "登录", href: "/auth/login" },
      { label: "凭证台", href: "/oauth" },
      { label: "申请入会", href: "#" },
      { label: "客席提名", href: "#" },
      { label: "联系编辑", href: "mailto:editor@nocturne.journal" },
    ],
  },
]

export function SiteFooter() {
  return (
    <footer className="relative z-10 border-t border-white/[0.06] mt-32">
      <div className="max-w-[1280px] mx-auto px-5 md:px-10 pt-20 pb-10">
        <div className="grid grid-cols-1 md:grid-cols-[1.4fr_1fr_1fr_1fr] gap-12 md:gap-10 mb-16">
          <div className="max-w-[28ch]">
            <Link href="/" className="flex items-center gap-2.5 group">
              <span className="relative w-6 h-6 flex items-center justify-center">
                <span className="absolute inset-0 rounded-full bg-starlight/20 blur-md group-hover:bg-starlight/40 transition-all duration-700" />
                <svg viewBox="0 0 24 24" className="relative w-4 h-4 text-starlight">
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
            <p className="mt-6 text-[13.5px] leading-[1.8] text-bone/50 font-light">
              一款在夜空中慢慢读、慢慢写的网页邮箱。
              寄信按天象排期，读信按心情落座。
            </p>
            <div className="mt-8 flex items-center gap-2 text-mono-cosmic text-bone/30">
              <span className="w-1.5 h-1.5 rounded-full bg-starlight shadow-[0_0_8px_rgba(212,182,140,0.6)]" />
              <span>今夜 · 视宁度 0.6 角秒 · 仙女座高悬</span>
            </div>
          </div>

          {cols.map((c) => (
            <div key={c.title}>
              <div className="text-mono-cosmic text-bone/30 mb-5">{c.title}</div>
              <ul className="space-y-3">
                {c.items.map((it) => (
                  <li key={it.label}>
                    <Link
                      href={it.href}
                      className="text-[13px] text-bone/60 hover:text-bone transition-colors duration-500 tracking-wide font-light"
                    >
                      {it.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="editorial-divider" />

        <div className="pt-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-mono-cosmic text-bone/30">
          <div>© 2026 Nocturne Journal · 在冰岛、雷克雅未克</div>
          <div className="flex items-center gap-6">
            <span>北纬 64°08′</span>
            <span>西经 21°56′</span>
            <span>v 0.14 · 印刷中</span>
          </div>
        </div>
      </div>
    </footer>
  )
}
