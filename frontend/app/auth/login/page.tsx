import Link from "next/link"
import { Suspense } from "react"
import { Nebula } from "../../components/Nebula"
import { StarField } from "../../components/StarField"
import { LoginForm } from "../../components/LoginForm"
import { BrandMark } from "../../components/BrandMark"

export default function LoginPage() {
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
        <Suspense>
          <LoginForm />
        </Suspense>
      </main>

      <footer className="relative z-10 pb-8 px-5 md:px-10 text-mono-cosmic text-bone/30 flex flex-col sm:flex-row items-center justify-between gap-3 max-w-[1280px] mx-auto w-full">
        <Link
          href="/"
          className="hover:text-bone transition-colors duration-500 flex items-center gap-2"
        >
          <span>←</span>
          <span>回到夜空</span>
        </Link>
        <div className="flex items-center gap-5">
          <span>登录即同意</span>
          {/* TODO: 章程和隐私政策页面待实现 */}
          <span className="text-bone/15 cursor-default select-none">章程</span>
          <span className="text-bone/15 cursor-default select-none">隐私</span>
        </div>
      </footer>
    </div>
  )
}
