import type { NextConfig } from "next"
import path from "node:path"

// 开发环境同源代理：
// .env.development 里把 NEXT_PUBLIC_API_BASE_URL 设为相对路径（如 /api/v1），
// 并提供 API_PROXY_TARGET 指向后端。浏览器请求同源地址，由 Next 服务器转发，
// 从根本上绕开 CORS（后端无需为 localhost:3000 配置 CORS_ALLOWED_ORIGINS）。
// 生产环境不设置 API_PROXY_TARGET，rewrites 不生效，nginx 直接反代 /api。
const proxyTarget = process.env.API_PROXY_TARGET?.replace(/\/$/, "")

const nextConfig: NextConfig = {
  reactStrictMode: true,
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
              { source: "/oauth/:path*", destination: `${proxyTarget}/oauth/:path*` },
            ],
            afterFiles: [],
            fallback: [],
          }
        },
      }
    : {}),
}

export default nextConfig
