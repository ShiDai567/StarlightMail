"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";

interface OAuthClientInfo {
  id: string;
  name: string;
  logo?: string;
  scopes: string[];
  redirect_uri: string;
}

function AuthorizeContent() {
  const searchParams = useSearchParams();
  const clientId = searchParams.get("client_id");
  const redirectUri = searchParams.get("redirect_uri");
  const scope = searchParams.get("scope") || "profile";
  const state = searchParams.get("state");
  const responseType = searchParams.get("response_type") || "code";

  const [client, setClient] = useState<OAuthClientInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [userEmail, setUserEmail] = useState<string>("");

  useEffect(() => {
    const token = localStorage.getItem("access_token");
    if (!token) {
      const currentUrl = window.location.href;
      window.location.href = `/auth/login?return_to=${encodeURIComponent(currentUrl)}`;
      return;
    }

    const email = localStorage.getItem("user_email") || "";
    setUserEmail(email);

    if (!clientId) {
      setError("缺少必要的 client_id 参数");
      setLoading(false);
      return;
    }

    const oauthBase = process.env.NEXT_PUBLIC_OAUTH_BASE_URL || "http://localhost:8000/oauth";
    fetch(
      `${oauthBase}/authorize?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(
        redirectUri || ""
      )}&scope=${encodeURIComponent(scope)}&state=${encodeURIComponent(state || "")}`
    )
      .then(async (res) => {
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error_description || errData.error || "无法获取应用信息");
        }
        return res.json();
      })
      .then((data) => {
        setClient({
          id: clientId,
          name: data.client_name,
          scopes: data.scopes,
          redirect_uri: data.redirect_uri,
        });
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "无法获取应用信息");
        setLoading(false);
      });
  }, [clientId]);

  const handleDecision = async (approved: boolean) => {
    setProcessing(true);
    try {
      const oauthBase = process.env.NEXT_PUBLIC_OAUTH_BASE_URL || "http://localhost:8000/oauth";
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const accessToken = localStorage.getItem("access_token");
      if (accessToken) {
        headers["Authorization"] = `Bearer ${accessToken}`;
      }
      const response = await fetch(`${oauthBase}/authorize`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          client_id: clientId,
          redirect_uri: redirectUri,
          scope,
          state,
          approved,
        }),
      }).then(async (res) => {
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error_description || errData.error || "授权请求失败");
        }
        return res.json() as Promise<{ redirect_url: string }>;
      });

      if (response.redirect_url) {
        if (clientId) sessionStorage.setItem("oauth_client_id", clientId);
        if (redirectUri) sessionStorage.setItem("oauth_redirect_uri", redirectUri);
        window.location.href = response.redirect_url;
      } else {
        setError("授权流程发生错误");
      }
    } catch (err: any) {
      setError(err.message || "处理授权请求时出错");
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-pulse flex flex-col items-center space-y-4">
          <div className="h-12 w-12 bg-surface-200 rounded-full" />
          <div className="h-4 w-32 bg-surface-200 rounded" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="glass-card p-8 max-w-md w-full text-center">
          <div className="mx-auto h-12 w-12 rounded-full bg-red-100 flex items-center justify-center mb-4">
            <svg className="w-6 h-6 text-red-600" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.128zM12 15.75a.75.75 0 0 0-.75.75v.008c0 .414.336.75.75.75h.008a.75.75 0 0 0 .75-.75v-.008a.75.75 0 0 0-.75-.75H12z"
              />
            </svg>
          </div>
          <h2 className="text-xl font-display font-bold text-surface-900 mb-2">出错了</h2>
          <p className="text-surface-500 text-sm">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-50 px-4">
      <div className="w-full max-w-md animate-fade-in-up">
        <div className="glass-card p-8">
          <div className="text-center mb-8">
            <div className="mx-auto h-16 w-16 rounded-2xl bg-brand-100 flex items-center justify-center mb-4">
              {client?.logo ? (
                <img src={client.logo} alt={client.name} className="h-10 w-10 object-contain" />
              ) : (
                <svg className="w-8 h-8 text-brand-600" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.103 4.39 9.63 8.954 9.63 1.666 0 3.31-.29 4.837-.835L18.545 21l-1.898-4.667a11.968 11.968 0 0 0 1.011-3.127c0-5.104-4.39-9.631-8.954-9.631Z"
                  />
                </svg>
              )}
            </div>
            <h2 className="text-2xl font-display font-bold text-surface-900">{client?.name || "第三方应用"}</h2>
            <p className="mt-1 text-sm text-surface-500">请求访问您的 StarlightMail 账号信息</p>
          </div>

          <div className="bg-surface-50 rounded-xl p-4 mb-6 space-y-3">
            <h3 className="text-xs font-semibold text-surface-500 uppercase tracking-wider">申请权限</h3>
            {(client?.scopes || scope.split(" ")).map((s) => (
              <div key={s} className="flex items-start space-x-3">
                <div className="mt-0.5 h-5 w-5 rounded-full bg-brand-100 flex items-center justify-center flex-shrink-0">
                  <svg className="w-3 h-3 text-brand-600" fill="currentColor" viewBox="0 0 20 20">
                    <path
                      fillRule="evenodd"
                      d="M16.707 5.293a1 1 0 0 1 0 1.414l-8 8a1 1 0 0 1-1.414 0l-4-4a1 1 0 0 1 1.414-1.414L8 12.586l7.293-7.293a1 1 0 0 1 1.414 0z"
                      clipRule="evenodd"
                    />
                  </svg>
                </div>
                <div>
                  <p className="text-sm font-medium text-surface-900">{scopeLabel(s)}</p>
                  <p className="text-xs text-surface-500">{scopeDescription(s)}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center space-x-3 mb-6 p-3 bg-surface-50 rounded-xl">
            <div className="h-10 w-10 rounded-full bg-brand-600 flex items-center justify-center text-white font-medium text-sm">
              {userEmail ? userEmail.charAt(0).toUpperCase() : "U"}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-surface-900 truncate">{userEmail || "未登录"}</p>
              <p className="text-xs text-surface-500">登录账号</p>
            </div>
          </div>

          <div className="flex space-x-3">
            <button onClick={() => handleDecision(false)} disabled={processing} className="flex-1 btn-secondary disabled:opacity-50">
              拒绝
            </button>
            <button onClick={() => handleDecision(true)} disabled={processing} className="flex-1 btn-primary disabled:opacity-50">
              {processing ? "处理中..." : "授权"}
            </button>
          </div>

          <p className="mt-4 text-xs text-center text-surface-400">
            授权后，该应用将获得您上述信息的访问权限。您随时可以在个人设置中撤销授权。
          </p>
        </div>
      </div>
    </div>
  );
}

function scopeLabel(scope: string): string {
  const labels: Record<string, string> = {
    profile: "基本信息",
    email: "邮箱地址",
    "read:mail": "读取邮件",
    "write:mail": "发送邮件",
  };
  return labels[scope] || scope;
}

function scopeDescription(scope: string): string {
  const desc: Record<string, string> = {
    profile: "访问您的用户名、头像等基本信息",
    email: "访问您的主邮箱地址",
    "read:mail": "读取您的收件箱邮件列表和详情",
    "write:mail": "代表您发送新邮件",
  };
  return desc[scope] || "";
}

export default function AuthorizePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <div className="animate-pulse">加载中...</div>
        </div>
      }
    >
      <AuthorizeContent />
    </Suspense>
  );
}
