import type { Metadata } from "next"
import { Cormorant_Garamond, Manrope, JetBrains_Mono } from "next/font/google"
import "./globals.css"
import { ErrorBoundary } from "./components/ErrorBoundary"

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-display-next",
  display: "swap",
})

const manrope = Manrope({
  subsets: ["latin"],
  weight: ["200", "300", "400", "500", "600", "700"],
  variable: "--font-sans-next",
  display: "swap",
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["300", "400", "500"],
  variable: "--font-mono-next",
  display: "swap",
})

export const metadata: Metadata = {
  title: "StarlightMail — 一封慢慢读的信",
  description:
    "StarlightMail —— 一款在夜空中慢慢读、慢慢写的网页邮箱。",
  icons: {
    icon: "/star.svg",
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html
      lang="zh-CN"
      data-scroll-behavior="smooth"
      className={`dark ${cormorant.variable} ${manrope.variable} ${jetbrainsMono.variable}`}
    >
      <body>
        <a href="#main-content" className="skip-to-content">
          跳到主要内容
        </a>
        <main id="main-content" tabIndex={-1}>
          <ErrorBoundary>{children}</ErrorBoundary>
        </main>
      </body>
    </html>
  )
}
