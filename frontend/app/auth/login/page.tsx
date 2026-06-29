import Link from "next/link"
import { Suspense } from "react"
import { Nebula } from "../../components/Nebula"
import { StarField } from "../../components/StarField"
import { LoginForm } from "../../components/LoginForm"

export default function LoginPage() {
  return (
    <div className="relative min-h-screen text-bone overflow-hidden flex flex-col">
      <Nebula />
      <StarField density={120} />

      <header className="relative z-10 h-16 md:h-[68px] px-5 md:px-10 flex items-center">
        <Link href="/" className="flex items-center gap-2.5 group">
          <span className="relative w-6 h-6 flex items-center justify-center">
            <span className="absolute inset-0 rounded-full bg-starlight/20 blur-md group-hover:bg-starlight/40 transition-all duration-700" />
            <svg viewBox="0 0 24 24" className="relative w-4 h-4 text-starlight" aria-label="StarlightMail">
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
          <a href="#" className="hover:text-bone transition-colors duration-500">
            章程
          </a>
          <a href="#" className="hover:text-bone transition-colors duration-500">
            隐私
          </a>
        </div>
      </footer>
    </div>
  )
}
