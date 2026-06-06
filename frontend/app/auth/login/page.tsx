"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { Mail, AlertCircle, Loader2 } from "lucide-react";

interface DomainItem {
  label: string;
  value: string;
}

function LoginForm() {
  const searchParams = useSearchParams();
  const returnTo = searchParams.get("return_to");
  const [email, setEmail] = useState("");
  const [domain, setDomain] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [domains, setDomains] = useState<DomainItem[]>([]);
  const [domainsLoading, setDomainsLoading] = useState(true);

  useEffect(() => {
    api
      .get<{ domains: DomainItem[] }>("/mail/domains")
      .then((data) => {
        setDomains(data.domains);
        if (data.domains.length > 0) {
          setDomain(data.domains[0].value);
        }
        setDomainsLoading(false);
      })
      .catch(() => {
        setError("无法加载域名列表，请稍后重试");
        setDomainsLoading(false);
      });
  }, []);

  const fullEmail = email && domain ? `${email}@${domain}` : "";

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const data = await api.post<{
        access_token?: string;
        refresh_token?: string;
        email?: string;
      }>("/auth/login", {
        email: fullEmail,
        password,
      });

      if (data.access_token) {
        localStorage.setItem("access_token", data.access_token);
        localStorage.setItem("refresh_token", data.refresh_token || "");
        localStorage.setItem("user_email", data.email || fullEmail);
        if (returnTo) {
          window.location.href = returnTo;
        } else {
          window.location.href = "/webmail/inbox";
        }
      } else {
        setError("登录响应异常，请稍后重试");
      }
    } catch (err: any) {
      setError(err.message || "登录失败，请检查账号密码");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-50 px-4">
      <div className="w-full max-w-md space-y-8 animate-fade-in-up">
        <div className="text-center">
          <div className="mx-auto h-12 w-12 rounded-xl bg-brand-600 flex items-center justify-center shadow-glow mb-4">
            <Mail className="w-7 h-7 text-white" />
          </div>
          <h2 className="text-3xl font-display font-bold text-surface-900 tracking-tight">
            欢迎回来
          </h2>
          <p className="mt-2 text-sm text-surface-500">登录您的 StarlightMail 邮箱</p>
        </div>

        <div className="glass-card p-8">
          <form onSubmit={handleLogin} className="space-y-6">
            {error && (
              <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700 flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label htmlFor="email" className="label-field">
                邮箱地址
              </label>
              <div className="flex rounded-lg shadow-sm">
                <input
                  id="email"
                  type="text"
                  required
                  autoComplete="username"
                  className="input-field !rounded-r-none !border-r-0 flex-1"
                  placeholder="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <span className="inline-flex items-center px-3 border border-l-0 border-surface-300 bg-surface-100 text-surface-500 text-sm rounded-r-lg select-none">
                  @{domain}
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="domain" className="label-field">
                选择域名
              </label>
              <select
                id="domain"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                className="input-field"
                disabled={domainsLoading}
              >
                {domainsLoading ? (
                  <option>加载中...</option>
                ) : (
                  domains.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label htmlFor="password" className="label-field">
                密码
              </label>
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                className="input-field"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button
              type="submit"
              disabled={loading || domainsLoading}
              className="w-full btn-primary disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  登录中...
                </>
              ) : (
                "登录"
              )}
            </button>
          </form>

          <div className="mt-6 flex items-center justify-between text-sm">
            <a href="#" className="text-brand-600 hover:text-brand-700 font-medium">
              忘记密码?
            </a>
            <a href="#" className="text-surface-500 hover:text-surface-700">
              帮助中心
            </a>
          </div>
        </div>

        <p className="text-center text-sm text-surface-400">
          StarlightMail © 2025
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-brand-600 animate-spin" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
