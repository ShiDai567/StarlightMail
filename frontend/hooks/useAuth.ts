/**
 * 认证 Hook
 * 管理用户登录状态和 Token
 */

"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { LoginRequest, LoginResponse, User } from "@/types";

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}

export function useAuth() {
  const router = useRouter();
  const [state, setState] = useState<AuthState>({
    user: null,
    token: null,
    isAuthenticated: false,
    isLoading: true,
  });

  // 初始化：检查本地存储的 Token
  useEffect(() => {
    const token = localStorage.getItem("access_token");
    if (token) {
      setState((prev) => ({
        ...prev,
        token,
        isAuthenticated: true,
        isLoading: false,
      }));
    } else {
      setState((prev) => ({
        ...prev,
        isLoading: false,
      }));
    }
  }, []);

  // 登录
  const login = useCallback(
    async (credentials: LoginRequest) => {
      try {
        const response = await api.post<LoginResponse>("/auth/login", credentials);
        localStorage.setItem("access_token", response.access_token);
        setState({
          user: null,
          token: response.access_token,
          isAuthenticated: true,
          isLoading: false,
        });
        return response;
      } catch (error) {
        throw error;
      }
    },
    []
  );

  // 登出
  const logout = useCallback(() => {
    localStorage.removeItem("access_token");
    setState({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
    });
    router.push("/auth/login");
  }, [router]);

  // 获取 Token
  const getToken = useCallback(() => {
    return localStorage.getItem("access_token");
  }, []);

  return {
    ...state,
    login,
    logout,
    getToken,
  };
}
