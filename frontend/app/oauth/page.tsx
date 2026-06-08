"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { OAuthDashboard } from "../components/OAuthDashboard"

export default function OAuthPage() {
  const router = useRouter()
  useEffect(() => {
    // 轻校验 — 未登录直接给一个 client side 提示
    if (typeof window !== "undefined" && !window.localStorage.getItem("slm_token")) {
      const t = window.setTimeout(() => router.replace("/auth/login"), 0)
      return () => window.clearTimeout(t)
    }
  }, [router])

  return <OAuthDashboard />
}
