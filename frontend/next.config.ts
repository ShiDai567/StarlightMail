import type { NextConfig } from "next"
import path from "node:path"

// 开发环境同源代理：
// .env.development 里把 NEXT_PUBLIC_API_BASE_URL 设为相对路径（如 /api/v1），
// 并提供 API_PROXY_TARGET 指向后端。浏览器请求同源地址，由 Next 服务器转发，
// 从根本上绕开 CORS（后端无需为 localhost:3000 配置 CORS_ALLOWED_ORIGINS）。
// 生产环境不设置 API_PROXY_TARGET，rewrites 不生效，nginx 直接反代 /api。
const proxyTarget = process.env.API_PROXY_TARGET?.replace(/\/$/, "")
const isStaticExport = process.env.NEXT_OUTPUT === "export"
const basePath = isStaticExport ? process.env.NEXT_BASE_PATH || "" : ""

// 后端 OAuth2 API 端点白名单。
// /oauth 与 /oauth/consent 是前端自己的页面，绝不能代理到后端，
// 因此这里不用 /oauth/:path* 通配，而是精确枚举 Django 侧路由。
// 每个端点同时登记带/不带尾斜杠两种形式（前端 buildUrl 会补斜杠，
// 外部直连则可能不带）。
const OAUTH_API_ENDPOINTS = [
  "authorize",
  "token",
  "userinfo",
  "jwks",
  "debug",
  "debug/apps",
  ".well-known/openid-configuration",
]

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(isStaticExport ? { output: "export" as const, trailingSlash: true } : {}),
  ...(basePath ? { basePath } : {}),
  eslint: {
    ignoreDuringBuilds: true,
  },
  outputFileTracingRoot: path.join(__dirname),
  ...(proxyTarget
    ? {
        async rewrites() {
          return {
            beforeFiles: [
              { source: "/api/v1/:path*", destination: `${proxyTarget}/api/v1/:path*` },
              ...OAUTH_API_ENDPOINTS.flatMap((p) => [
                { source: `/oauth/${p}`, destination: `${proxyTarget}/oauth/${p}` },
                { source: `/oauth/${p}/`, destination: `${proxyTarget}/oauth/${p}` },
              ]),
            ],
            afterFiles: [],
            fallback: [],
          }
        },
      }
    : {}),
}

export default nextConfig
