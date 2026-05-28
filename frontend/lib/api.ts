/**
 * 前端 API 客户端封装
 *
 * 基于环境变量 NEXT_PUBLIC_API_BASE_URL 进行请求，
 * 自动处理 JSON 序列化、错误捕获及 Token 注入。
 */

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000/api/v1";

interface FetchOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
}

/**
 * 通用请求封装
 */
async function request<T = unknown>(url: string, options: FetchOptions = {}): Promise<T> {
  const { body, headers: customHeaders, ...rest } = options;

  const defaultHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  // 注入 Access Token (如果存在)
  const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
  if (token) {
    defaultHeaders["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${url}`, {
    ...rest,
    headers: {
      ...defaultHeaders,
      ...(customHeaders as Record<string, string> || {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || errorData.message || `HTTP ${response.status}`);
  }

  // 处理 204 No Content
  if (response.status === 204) {
    return {} as T;
  }

  return (await response.json()) as T;
}

export const api = {
  get: <T = unknown>(url: string, options?: FetchOptions) =>
    request<T>(url, { ...options, method: "GET" }),

  post: <T = unknown>(url: string, body?: unknown, options?: FetchOptions) =>
    request<T>(url, { ...options, method: "POST", body }),

  put: <T = unknown>(url: string, body?: unknown, options?: FetchOptions) =>
    request<T>(url, { ...options, method: "PUT", body }),

  del: <T = unknown>(url: string, options?: FetchOptions) =>
    request<T>(url, { ...options, method: "DELETE" }),
};
