"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";

interface TokenResponse {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

function CallbackContent() {
  const searchParams = useSearchParams();
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");

  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [tokenData, setTokenData] = useState<TokenResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");

  useEffect(() => {
    if (error) {
      setStatus("error");
      setErrorMsg(errorDescription || error);
      return;
    }

    if (!code) {
      setStatus("error");
      setErrorMsg("缺少授权码参数");
      return;
    }

    const exchangeCode = async () => {
      try {
        const clientId = sessionStorage.getItem("oauth_client_id") || "";
        const redirectUri = sessionStorage.getItem("oauth_redirect_uri") || `${window.location.origin}/auth/callback`;

        const oauthBase = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";
        const response = await fetch(`${oauthBase}/oauth/token`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            grant_type: "authorization_code",
            code,
            redirect_uri: redirectUri,
            client_id: clientId,
          }),
        });

        const data: TokenResponse = await response.json();

        if (!response.ok || data.error) {
          setStatus("error");
          setErrorMsg(data.error_description || data.error || "授权码交换失败");
          return;
        }

        setTokenData(data);
        setStatus("success");

        sessionStorage.removeItem("oauth_client_id");
        sessionStorage.removeItem("oauth_redirect_uri");
      } catch (err: any) {
        setStatus("error");
        setErrorMsg(err.message || "网络请求失败");
      }
    };

    exchangeCode();
  }, [code, error, errorDescription]);

  if (status === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-50">
        <div className="glass-card p-8 max-w-md w-full text-center">
          <div className="animate-pulse flex flex-col items-center space-y-4">
            <div className="h-12 w-12 bg-surface-200 rounded-full" />
            <div className="h-4 w-32 bg-surface-200 rounded" />
            <p className="text-sm text-surface-500">正在处理授权...</p>
          </div>
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-50 px-4">
        <div className="glass-card p-8 max-w-md w-full text-center">
          <div className="mx-auto h-12 w-12 rounded-full bg-red-100 flex items-center justify-center mb-4">
            <svg className="w-6 h-6 text-red-600" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.128zM12 15.75a.75.75 0 0 0-.75.75v.008c0 .414.336.75.75.75h.008a.75.75 0 0 0 .75-.75v-.008a.75.75 0 0 0-.75-.75H12z" />
            </svg>
          </div>
          <h2 className="text-xl font-display font-bold text-surface-900 mb-2">授权失败</h2>
          <p className="text-surface-500 text-sm mb-6">{errorMsg}</p>
          <a href="/" className="btn-primary inline-block">返回首页</a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-50 px-4">
      <div className="glass-card p-8 max-w-md w-full text-center">
        <div className="mx-auto h-12 w-12 rounded-full bg-green-100 flex items-center justify-center mb-4">
          <svg className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <h2 className="text-xl font-display font-bold text-surface-900 mb-2">授权成功</h2>
        <p className="text-surface-500 text-sm mb-6">第三方应用已获得授权访问您的账号信息。</p>

        <div className="bg-surface-50 rounded-xl p-4 mb-6 text-left space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-surface-500">Token 类型</span>
            <span className="font-medium text-surface-900">{tokenData?.token_type}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-surface-500">过期时间</span>
            <span className="font-medium text-surface-900">{tokenData?.expires_in} 秒</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-surface-500">权限范围</span>
            <span className="font-medium text-surface-900">{tokenData?.scope}</span>
          </div>
          {tokenData?.access_token && (
            <div className="pt-2 border-t border-surface-200">
              <p className="text-xs text-surface-500 mb-1">Access Token</p>
              <p className="text-xs font-mono text-surface-700 break-all bg-surface-100 p-2 rounded">
                {tokenData.access_token}
              </p>
            </div>
          )}
        </div>

        <div className="flex space-x-3">
          <a href="/" className="flex-1 btn-secondary text-center">返回首页</a>
          <button
            onClick={() => {
              if (tokenData?.access_token) {
                navigator.clipboard.writeText(tokenData.access_token);
              }
            }}
            className="flex-1 btn-primary"
          >
            复制 Token
          </button>
        </div>
      </div>
    </div>
  );
}

export default function OAuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <div className="animate-pulse">加载中...</div>
        </div>
      }
    >
      <CallbackContent />
    </Suspense>
  );
}
