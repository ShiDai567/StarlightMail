import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

const COOKIE_NAME = "slm_token"
const ADMIN_COOKIE_NAME = "slm_admin_token"

const protectedPaths = ["/mail", "/oauth"]
const adminPaths = ["/admin"]

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // ── /admin 路径保护：只检查管理员 token ──
  const isAdmin = adminPaths.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  )

  if (isAdmin) {
    const adminToken = request.cookies.get(ADMIN_COOKIE_NAME)?.value
    if (!adminToken) {
      return NextResponse.redirect(new URL("/auth/admin-login", request.url))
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
    loginUrl.searchParams.set("redirect", pathname)
    return NextResponse.redirect(loginUrl)
  }

  return NextResponse.next()
}

export const config = {
  matcher: ["/mail/:path*", "/oauth/:path*", "/admin/:path*"],
}
