import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

const COOKIE_NAME = "slm_token"
const ADMIN_COOKIE_NAME = "slm_admin_token"

const protectedPaths = ["/mail", "/oauth"]
const adminPaths = ["/admin"]

/**
 * 后端 OAuth2 API 端点白名单。
 * 开发环境这些路径经 Next rewrites 回源后端，认证由后端自行完成；
 * 不能被前端的登录门禁劫持（middleware 执行顺序先于 rewrites）。
 * 注意：/oauth 与 /oauth/consent 是前端页面，仍走正常登录保护。
 */
const OAUTH_API_PATHS = [
  "/oauth/authorize",
  "/oauth/token",
  "/oauth/userinfo",
  "/oauth/jwks",
  "/oauth/debug",
  "/oauth/.well-known/openid-configuration",
]

function isOAuthApiPath(pathname: string): boolean {
  return OAUTH_API_PATHS.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  )
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // 后端 OAuth2 API 直通，不做前端登录校验
  if (isOAuthApiPath(pathname)) return NextResponse.next()

  // 登录后要回到完整地址：pathname + query（OAuth consent 的
  // client_id/scope/state 全在查询串里，丢了整个授权流程就断了）
  const fullPath = pathname + request.nextUrl.search

  // ── /admin 路径保护：只检查管理员 token ──
  const isAdmin = adminPaths.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  )

  if (isAdmin) {
    const adminToken = request.cookies.get(ADMIN_COOKIE_NAME)?.value
    if (!adminToken) {
      const loginUrl = new URL("/auth/admin-login", request.url)
      loginUrl.searchParams.set("redirect", fullPath)
      return NextResponse.redirect(loginUrl)
    }
    return NextResponse.next()
  }

  // ── 邮箱用户路径保护 ──
  const isProtected = protectedPaths.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  )

  if (!isProtected) return NextResponse.next()

  const token = request.cookies.get(COOKIE_NAME)?.value

  if (!token) {
    const loginUrl = new URL("/auth/login", request.url)
    loginUrl.searchParams.set("redirect", fullPath)
    return NextResponse.redirect(loginUrl)
  }

  return NextResponse.next()
}

export const config = {
  matcher: ["/mail/:path*", "/oauth/:path*", "/admin/:path*"],
}
