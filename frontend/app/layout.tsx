import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "StarlightMail - 企业级多域名邮箱平台",
  description:
    "StarlightMail 是一个集成了多域名 Webmail 客户端、自建 OAuth2 认证服务器以及官方主页的综合性平台。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
