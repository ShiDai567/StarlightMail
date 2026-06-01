/**
 * StarlightMail 类型定义
 * 统一管理前端 TypeScript 类型
 */

// ==================== 用户相关 ====================

export interface User {
  id: number;
  email: string;
  username: string;
  display_name: string;
  avatar_url: string;
  is_active: boolean;
  created_at: string;
}

export interface UserSession {
  id: string;
  user_id: number;
  email: string;
  expires_at: string;
  created_at: string;
}

// ==================== 邮件相关 ====================

export interface MailMessage {
  id: string;
  subject: string;
  from: string;
  to?: string;
  date: string;
  preview: string;
  body?: string;
  is_read: boolean;
  is_starred?: boolean;
  has_attachments?: boolean;
  folder?: string;
}

export interface MailFolder {
  name: string;
  display_name: string;
  unread_count: number;
  total_count: number;
}

// ==================== 域名相关 ====================

export interface MailDomain {
  label: string;
  value: string;
}

export interface DomainListResponse {
  domains: MailDomain[];
}

// ==================== OAuth2 相关 ====================

export interface OAuth2Application {
  client_id: string;
  client_secret: string;
  redirect_uris: string[];
  name: string;
  scopes: string[];
}

export interface OAuth2AuthorizationCode {
  code: string;
  client_id: string;
  user_id: number | null;
  redirect_uri: string;
  scope: string;
  expires_at: string;
}

export interface OAuth2AccessToken {
  token: string;
  client_id: string;
  user_id: number | null;
  scope: string;
  expires_at: string;
}

export interface OAuth2RefreshToken {
  token: string;
  client_id: string;
  user_id: number | null;
  scope: string;
  expires_at: string;
}

// ==================== API 响应 ====================

export interface ApiResponse<T = unknown> {
  data?: T;
  error?: string;
  message?: string;
  detail?: string;
}

export interface PaginatedResponse<T> {
  results: T[];
  count?: number;
  next?: string;
  previous?: string;
}

// ==================== 邮件发送 ====================

export interface SendMailRequest {
  to: string;
  subject: string;
  body: string;
  cc?: string;
  bcc?: string;
}

export interface SendMailResponse {
  message: string;
  message_id: string;
  to: string;
  subject: string;
}

// ==================== 邮件同步 ====================

export interface SyncMailRequest {
  folder?: string;
  full?: boolean;
}

export interface SyncMailResponse {
  sync_type: "full" | "incremental";
  synced_count: number;
  message: string;
}

// ==================== 登录相关 ====================

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  email: string;
}

// ==================== OAuth2 授权 ====================

export interface OAuth2AuthorizeRequest {
  client_id: string;
  redirect_uri: string;
  scope: string;
  state?: string;
}

export interface OAuth2AuthorizeResponse {
  client_name: string;
  scopes: string[];
  redirect_uri: string;
  state?: string;
}

export interface OAuth2TokenRequest {
  grant_type: "authorization_code" | "refresh_token";
  client_id: string;
  client_secret: string;
  code?: string;
  redirect_uri?: string;
  refresh_token?: string;
}

export interface OAuth2TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token: string;
  scope: string;
}

// ==================== 组件 Props ====================

export interface ButtonProps {
  children: React.ReactNode;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  loading?: boolean;
  onClick?: () => void;
  className?: string;
  type?: "button" | "submit" | "reset";
}

export interface InputProps {
  label?: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  error?: string;
  disabled?: boolean;
  className?: string;
}

export interface CardProps {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
}

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  size?: "sm" | "md" | "lg";
}

export interface ToastProps {
  message: string;
  type?: "success" | "error" | "warning" | "info";
  duration?: number;
  onClose?: () => void;
}
