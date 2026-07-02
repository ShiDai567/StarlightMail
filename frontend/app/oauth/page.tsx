"use client"

/**
 * OAuth 凭证台入口页面
 *
 * 用户访问 /oauth 查看自己授权过的第三方应用列表。
 * 实际内容由 OAuthDashboard 组件渲染。
 */

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { OAuthDashboard } from "../components/OAuthDashboard"

export default function OAuthPage() {
  const router = useRouter()

  // 轻校验 — 未登录直接跳转登录页
  useEffect(() => {
    if (typeof window !== "undefined" && !window.localStorage.getItem("slm_token")) {
      const t = window.setTimeout(() => router.replace("/auth/login"), 0)
      return () => window.clearTimeout(t)
    }
  }, [router])

  return <OAuthDashboard />
}
