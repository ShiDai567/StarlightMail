"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

function AuthAwareNavbar() {
  const router = useRouter();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  useEffect(() => {
    // Check for auth token in localStorage
    if (typeof window !== "undefined") {
      const token = localStorage.getItem("access_token");
      const email = localStorage.getItem("user_email");
      if (token) {
        setIsLoggedIn(true);
        setUserEmail(email);
      }
    }
  }, []);

  const handleLogout = () => {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    localStorage.removeItem("user_email");
    setIsLoggedIn(false);
    setUserEmail(null);
    router.push("/auth/login");
  };

  return (
    <nav className="fixed top-4 left-4 right-4 z-50 glass-card border border-surface-200/60 bg-white/70 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-6 h-14 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <div className="h-8 w-8 rounded-lg bg-brand-600 flex items-center justify-center shadow-glow">
            <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75" />
            </svg>
          </div>
          <Link href="/" className="font-display font-bold text-lg text-surface-900 hover:text-brand-600 transition-colors">
            StarlightMail
          </Link>
        </div>
        <div className="flex items-center space-x-4">
          {isLoggedIn ? (
            <>
              <span className="text-sm text-surface-500 hidden sm:inline">
                {userEmail}
              </span>
              <Link
                href="/webmail"
                className="text-sm font-medium text-surface-600 hover:text-surface-900 transition-colors"
              >
                进入邮箱
              </Link>
              <button
                onClick={handleLogout}
                className="text-sm font-medium text-red-600 hover:text-red-700 transition-colors"
              >
                退出登录
              </button>
            </>
          ) : (
            <>
              <Link href="/auth/login" className="text-sm font-medium text-surface-600 hover:text-surface-900 transition-colors">
                登录
              </Link>
              <Link href="/auth/login" className="btn-primary text-sm">
                开始使用
              </Link>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}

export default function HomePage() {
  return (
    <div className="min-h-screen bg-surface-50">
      {/* Navbar */}
      <AuthAwareNavbar />

      {/* Hero */}
      <section className="pt-32 pb-20 px-4">
        <div className="max-w-7xl mx-auto text-center">
          <div className="inline-flex items-center rounded-full bg-brand-50 border border-brand-200 px-3 py-1 text-xs font-medium text-brand-700 mb-8">
            <span className="flex h-2 w-2 rounded-full bg-brand-500 mr-2" />
            StarlightMail v1.0
          </div>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-display font-bold text-surface-900 tracking-tight mb-6 leading-tight">
            新一代企业级
            <br />
            <span className="text-brand-600">多域名邮箱平台</span>
          </h1>
          <p className="text-lg text-surface-500 max-w-2xl mx-auto mb-10">
            集成多域名 Webmail、自建 OAuth2 认证中心与现代化官网。
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center space-y-3 sm:space-y-0 sm:space-x-4">
            <Link href="/auth/login" className="btn-primary px-8 py-3 text-base w-full sm:w-auto">
              立即体验
            </Link>
            <Link href="/docs" className="btn-secondary px-8 py-3 text-base w-full sm:w-auto">
              查看文档
            </Link>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-20 px-4 bg-white/50">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-display font-bold text-surface-900 mb-4">核心功能</h2>
            <p className="text-surface-500 max-w-xl mx-auto">
              从多域名邮件管理到 OAuth2 认证，一站式解决企业通信需求
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                title: "多域名邮件",
                desc: "支持多域名智能路由，一行配置即可切换不同邮箱服务商。",
              },
              {
                title: "OAuth2 认证",
                desc: "自建 OAuth2 Provider，支持第三方应用标准化接入。",
              },
              {
                title: "高安全连接池",
                desc: "IMAP/SMTP 连接池复用，TLS 加密传输保障数据安全。",
              },
            ].map((f) => (
              <div key={f.title} className="glass-card p-8 hover:shadow-glass-lg transition-shadow duration-300">
                <h3 className="text-lg font-display font-bold text-surface-900 mb-3">{f.title}</h3>
                <p className="text-surface-500 text-sm leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-10 text-center text-surface-400 text-sm">
        <p>© 2026 StarlightMail. All rights reserved.</p>
      </footer>
    </div>
  );
}
