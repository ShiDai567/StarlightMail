import Link from "next/link"
import { Nebula } from "../../components/Nebula"
import { StarField } from "../../components/StarField"
import { AdminLoginForm } from "../../components/AdminLoginForm"
import { BrandMark } from "../../components/BrandMark"

export default function AdminLoginPage() {
  return (
    <div className="relative min-h-screen text-bone overflow-hidden flex flex-col">
      <Nebula />
      <StarField density={120} />

      <header className="relative z-10 h-16 md:h-[68px] px-5 md:px-10 flex items-center">
        <Link href="/" className="flex items-center gap-2.5 group">
          <BrandMark />
          <span className="text-display text-lg text-bone tracking-tight">
            StarlightMail
          </span>
        </Link>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-5 py-12">
        <AdminLoginForm />
      </main>

      <footer className="relative z-10 pb-8 px-5 md:px-10 text-mono-cosmic text-bone/30 flex flex-col sm:flex-row items-center justify-between gap-3 max-w-[1280px] mx-auto w-full">
        <Link
          href="/auth/login"
          className="hover:text-bone transition-colors duration-500 flex items-center gap-2"
        >
          <span>←</span>
          <span>邮箱登录</span>
        </Link>
        <div className="flex items-center gap-5">
          <span>管理员专属入口</span>
        </div>
      </footer>
    </div>
  )
}
