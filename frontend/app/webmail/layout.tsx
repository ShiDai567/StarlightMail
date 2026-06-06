"use client";

import { useEffect, useState, createContext, useContext } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import {
  Inbox,
  Send,
  PenSquare,
  LogOut,
  Mail,
  Menu,
  X,
  Search,
  Settings,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Paperclip,
  FileEdit,
  ShieldAlert,
} from "lucide-react";
import { api } from "@/lib/api";
import { ConfirmDialog } from "@/components/ui";

interface WebmailContextType {
  composeOpen: boolean;
  setComposeOpen: (open: boolean) => void;
}

const WebmailContext = createContext<WebmailContextType>({
  composeOpen: false,
  setComposeOpen: () => {},
});

export const useWebmail = () => useContext(WebmailContext);

export default function WebmailLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [email, setEmail] = useState<string>("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("access_token");
    const userEmail = localStorage.getItem("user_email");
    if (!token) {
      router.replace("/auth/login");
      return;
    }
    if (userEmail) {
      setEmail(userEmail);
    }
  }, [router]);

  const handleLogout = () => {
    setLogoutDialogOpen(true);
  };

  const confirmLogout = () => {
    localStorage.clear();
    router.replace("/auth/login");
  };

  const navItems = [
    { href: "/webmail/inbox", label: "收件箱", icon: Inbox },
    { href: "/webmail/sent", label: "已发送", icon: Send },
    { href: "/webmail/drafts", label: "草稿箱", icon: FileEdit },
    { href: "/webmail/junk", label: "垃圾邮件", icon: ShieldAlert },
  ];

  const isActive = (href: string) => {
    if (href === "/webmail/inbox") {
      return pathname === href || pathname.startsWith("/webmail/message");
    }
    return pathname === href;
  };

  return (
    <WebmailContext.Provider value={{ composeOpen, setComposeOpen }}>
      <div className="h-screen bg-surface-50 flex flex-col overflow-hidden">
        {/* Top Header */}
        <header className="h-16 bg-white border-b border-surface-200/60 flex items-center px-4 lg:px-6 shrink-0 z-30">
          <button
            className="lg:hidden mr-4 text-surface-500 hover:text-surface-700 transition-colors cursor-pointer"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="w-5 h-5" />
          </button>

          <Link href="/" className="flex items-center space-x-3 shrink-0">
            <div className="h-8 w-8 rounded-lg bg-brand-600 flex items-center justify-center shadow-glow">
              <Mail className="w-5 h-5 text-white" />
            </div>
            <span className="font-display font-bold text-lg text-surface-900 hidden sm:block">
              StarlightMail
            </span>
          </Link>

          <div className="flex-1 mx-4 sm:mx-8 max-w-2xl">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-400" />
              <input
                type="text"
                placeholder="搜索邮件..."
                className="w-full rounded-xl bg-surface-100 border-0 py-2.5 pl-10 pr-4 text-sm text-surface-900 placeholder:text-surface-400 focus:bg-white focus:ring-2 focus:ring-brand-500/20 focus:outline-none transition-all"
              />
            </div>
          </div>

          <div className="flex items-center space-x-3 shrink-0">
            <div className="h-8 w-8 rounded-full bg-brand-100 flex items-center justify-center">
              <span className="text-sm font-semibold text-brand-700">
                {email ? email[0].toUpperCase() : "U"}
              </span>
            </div>
            <span className="text-sm text-surface-600 hidden md:block font-medium">
              {email}
            </span>
          </div>
        </header>

        {/* Main Container */}
        <div className="flex flex-1 overflow-hidden">
          {sidebarOpen && (
            <div
              className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40 lg:hidden"
              onClick={() => setSidebarOpen(false)}
            />
          )}

          {/* Sidebar - always visible on desktop */}
          <aside className="w-64 bg-surface-50 border-r border-surface-200/60 flex-col hidden lg:flex">
            <div className="p-4 space-y-1 flex-1 overflow-y-auto">
              <button
                onClick={() => {
                  setComposeOpen(true);
                  setSidebarOpen(false);
                }}
                className="w-full flex items-center justify-center space-x-2 px-6 py-3.5 rounded-2xl bg-brand-100 text-brand-800 font-medium text-sm hover:bg-brand-200 hover:shadow-md transition-all duration-200 mb-4 cursor-pointer"
              >
                <PenSquare className="w-4 h-4" />
                <span>写邮件</span>
              </button>

              {navItems.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setSidebarOpen(false)}
                    className={`flex items-center justify-between px-4 py-2.5 rounded-2xl text-sm font-medium transition-all duration-200 ${
                      active
                        ? "bg-brand-50 text-brand-700 font-semibold"
                        : "text-surface-700 hover:bg-white/60"
                    }`}
                  >
                    <div className="flex items-center space-x-3">
                      <item.icon
                        className={`w-5 h-5 flex-shrink-0 ${
                          active ? "text-brand-600" : "text-surface-500"
                        }`}
                      />
                      <span>{item.label}</span>
                    </div>
                  </Link>
                );
              })}
            </div>

            <div className="p-4 border-t border-surface-200/60 space-y-1">
              <Link
                href="/webmail/settings"
                onClick={() => setSidebarOpen(false)}
                className="w-full flex items-center space-x-3 px-4 py-2.5 rounded-2xl text-sm font-medium text-surface-600 hover:bg-white/60 transition-all"
              >
                <Settings className="w-5 h-5 text-surface-500" />
                <span>设置</span>
              </Link>
              <button
                onClick={handleLogout}
                className="w-full flex items-center space-x-3 px-4 py-2.5 rounded-2xl text-sm font-medium text-red-500 hover:bg-red-50 transition-all cursor-pointer"
              >
                <LogOut className="w-5 h-5" />
                <span>退出登录</span>
              </button>
            </div>
          </aside>

          {/* Mobile Sidebar Drawer */}
          <aside
            className={`fixed inset-y-0 left-0 z-50 w-64 bg-surface-50 border-r border-surface-200/60 transform transition-transform duration-300 ease-in-out lg:hidden flex flex-col ${
              sidebarOpen ? "translate-x-0" : "-translate-x-full"
            }`}
            style={{ top: "64px" }}
          >
            <div className="p-4 space-y-1 flex-1 overflow-y-auto">
              <button
                onClick={() => {
                  setComposeOpen(true);
                  setSidebarOpen(false);
                }}
                className="w-full flex items-center justify-center space-x-2 px-6 py-3.5 rounded-2xl bg-brand-100 text-brand-800 font-medium text-sm hover:bg-brand-200 hover:shadow-md transition-all duration-200 mb-4 cursor-pointer"
              >
                <PenSquare className="w-4 h-4" />
                <span>写邮件</span>
              </button>

              {navItems.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setSidebarOpen(false)}
                    className={`flex items-center justify-between px-4 py-2.5 rounded-2xl text-sm font-medium transition-all duration-200 ${
                      active
                        ? "bg-brand-50 text-brand-700 font-semibold"
                        : "text-surface-700 hover:bg-white/60"
                    }`}
                  >
                    <div className="flex items-center space-x-3">
                      <item.icon
                        className={`w-5 h-5 flex-shrink-0 ${
                          active ? "text-brand-600" : "text-surface-500"
                        }`}
                      />
                      <span>{item.label}</span>
                    </div>
                  </Link>
                );
              })}
            </div>

            <div className="p-4 border-t border-surface-200/60 space-y-1">
              <Link
                href="/webmail/settings"
                onClick={() => setSidebarOpen(false)}
                className="w-full flex items-center space-x-3 px-4 py-2.5 rounded-2xl text-sm font-medium text-surface-600 hover:bg-white/60 transition-all"
              >
                <Settings className="w-5 h-5 text-surface-500" />
                <span>设置</span>
              </Link>
              <button
                onClick={handleLogout}
                className="w-full flex items-center space-x-3 px-4 py-2.5 rounded-2xl text-sm font-medium text-red-500 hover:bg-red-50 transition-all cursor-pointer"
              >
                <LogOut className="w-5 h-5" />
                <span>退出登录</span>
              </button>
            </div>
          </aside>

          {/* Content */}
          <main className="flex-1 overflow-hidden">{children}</main>
        </div>
      </div>

      {/* Compose Overlay */}
      {composeOpen && (
        <ComposeOverlay onClose={() => setComposeOpen(false)} />
      )}

      {/* Logout Confirm Dialog */}
      <ConfirmDialog
        isOpen={logoutDialogOpen}
        onClose={() => setLogoutDialogOpen(false)}
        onConfirm={confirmLogout}
        title="退出登录"
        message="确定要退出登录吗？退出后需要重新输入邮箱和密码才能登录。"
        confirmText="退出登录"
        cancelText="取消"
        variant="danger"
      />
    </WebmailContext.Provider>
  );
}

function ComposeOverlay({ onClose }: { onClose: () => void }) {
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await api.post("/mail/send", { to, subject, body });
      setSuccess(true);
      setTimeout(() => onClose(), 1200);
    } catch (err: any) {
      setError(err.message || "发送失败");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col animate-fade-in-up">
        <div className="flex items-center justify-between px-6 py-4 border-b border-surface-200/60">
          <h2 className="text-lg font-display font-bold text-surface-900">
            新建邮件
          </h2>
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-surface-100 text-surface-400 hover:text-surface-600 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="px-6 py-3 bg-red-50 border-b border-red-100 text-sm text-red-700 flex items-center space-x-2">
            <AlertCircle className="w-4 h-4" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="px-6 py-3 bg-green-50 border-b border-green-100 text-sm text-green-700 flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>发送成功！</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 space-y-4 flex-1 overflow-y-auto">
          <div className="flex items-center border-b border-surface-200 py-2">
            <label className="text-sm text-surface-500 w-16 shrink-0">收件人</label>
            <input
              type="email"
              required
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="flex-1 bg-transparent border-0 outline-none text-sm text-surface-900 placeholder:text-surface-400"
              placeholder="recipient@example.com"
            />
          </div>
          <div className="flex items-center border-b border-surface-200 py-2">
            <label className="text-sm text-surface-500 w-16 shrink-0">主题</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="flex-1 bg-transparent border-0 outline-none text-sm text-surface-900 placeholder:text-surface-400"
              placeholder="请输入邮件主题"
            />
          </div>
          <textarea
            required
            rows={12}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="w-full bg-transparent border-0 outline-none resize-none text-sm text-surface-700 leading-relaxed placeholder:text-surface-400"
            placeholder="在此输入邮件内容..."
          />
        </form>

        <div className="px-6 py-4 border-t border-surface-200/60 flex items-center justify-between">
          <button
            type="button"
            className="p-2 rounded-lg text-surface-400 hover:text-surface-600 hover:bg-surface-100 transition-colors cursor-pointer"
            title="附件功能开发中"
          >
            <Paperclip className="w-5 h-5" />
          </button>
          <div className="flex items-center space-x-3">
            <button
              onClick={onClose}
              className="btn-secondary cursor-pointer"
            >
              取消
            </button>
            <button
              onClick={handleSubmit}
              disabled={loading || success}
              className="btn-primary disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Send className="w-4 h-4 mr-2" />
              )}
              发送
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
