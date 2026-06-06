"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import {
  RefreshCw,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  MailOpen,
  Reply,
  Eye,
  FileText,
  Loader2,
  ArrowLeft,
  User,
  Clock,
  Send,
  ShieldAlert,
  Trash2,
} from "lucide-react";

interface JunkMessage {
  id: string;
  subject: string;
  from: string;
  date: string;
  preview: string;
  is_read: boolean;
}

interface MailDetail {
  id: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  body: string;
  is_read: boolean;
}

function stripHtml(html: string): string {
  if (!html) return "";
  return html
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function truncatePreview(text: string, maxLen: number = 100): string {
  if (!text) return "";
  const cleaned = stripHtml(text);
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.substring(0, maxLen) + "...";
}

function sanitizeHtml(html: string): string {
  if (!html) return "";
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "");
}

function formatDate(dateStr: string): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  if (isToday) {
    return d.toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return d.toLocaleDateString("zh-CN", {
    month: "short",
    day: "numeric",
  });
}

export default function JunkPage() {
  const router = useRouter();

  const [emails, setEmails] = useState<JunkMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [hasMore, setHasMore] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<MailDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [viewMode, setViewMode] = useState<"html" | "text">("html");

  const fetchEmails = useCallback(async (p: number) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<{
        results: JunkMessage[];
        next?: string;
      }>(`/mail/junk?page=${p}&page_size=${pageSize}`);
      const results = data.results.map((m) => ({
        ...m,
        preview: truncatePreview(m.preview),
      }));
      setEmails(results);
      setHasMore(data.results.length === pageSize);
      if (results.length > 0 && !selectedId) {
        setSelectedId(results[0].id);
      }
    } catch (err: any) {
      setError(err.message || "加载垃圾邮件失败");
    } finally {
      setLoading(false);
    }
  }, [selectedId, pageSize]);

  useEffect(() => {
    fetchEmails(page);
  }, [page, fetchEmails]);

  useEffect(() => {
    if (!selectedId) return;
    const fetchDetail = async () => {
      setDetailLoading(true);
      try {
        const data = await api.get<MailDetail>(`/mail/${selectedId}`);
        setDetail(data);
      } catch {
        // ignore
      } finally {
        setDetailLoading(false);
      }
    };
    fetchDetail();
  }, [selectedId]);

  const handleRefresh = () => fetchEmails(page);

  const isHtmlContent =
    viewMode === "html" &&
    detail?.body &&
    (detail.body.includes("<") || detail.body.includes("&lt;"));

  return (
    <div className="flex h-full animate-fade-in">
      {/* Email List Panel */}
      <div className="w-[400px] min-w-[320px] bg-white border-r border-red-200/60 flex flex-col">
        <div className="px-4 py-3 border-b border-red-200/60 flex items-center justify-between bg-red-50/50">
          <div className="flex items-center space-x-2">
            <ShieldAlert className="w-4 h-4 text-red-600" />
            <h2 className="text-sm font-semibold text-red-800">垃圾邮件</h2>
          </div>
          <button
            onClick={handleRefresh}
            disabled={loading}
            className="p-1.5 rounded-lg hover:bg-red-100 text-red-400 hover:text-red-600 transition-colors cursor-pointer"
          >
            <RefreshCw
              className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
            />
          </button>
        </div>

        {error && (
          <div className="px-4 py-3 bg-red-50 border-b border-red-100 text-xs text-red-700 flex items-center space-x-2">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {loading && emails.length === 0 ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="px-4 py-4 animate-pulse border-b border-red-100">
                <div className="flex items-center justify-between mb-2">
                  <div className="h-3.5 bg-red-100 rounded w-1/3" />
                  <div className="h-3 bg-red-100 rounded w-12" />
                </div>
                <div className="h-3 bg-red-100 rounded w-3/4 mb-2" />
                <div className="h-2.5 bg-red-100 rounded w-full" />
              </div>
            ))
          ) : emails.length === 0 ? (
            <div className="px-4 py-16 text-center">
              <MailOpen className="w-10 h-10 mx-auto text-red-200 mb-2" />
              <p className="text-sm text-red-400">暂无垃圾邮件</p>
            </div>
          ) : (
            emails.map((mail) => (
              <div
                key={mail.id}
                onClick={() => {
                  setSelectedId(mail.id);
                  setViewMode("html");
                }}
                className={`px-4 py-3 border-b border-red-100 cursor-pointer transition-all duration-150 ${
                  selectedId === mail.id
                    ? "bg-red-50/60 border-l-4 border-l-red-500"
                    : "border-l-4 border-l-transparent hover:bg-red-50/30"
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span
                    className={`text-sm truncate pr-2 ${
                      !mail.is_read
                        ? "font-bold text-red-900"
                        : "font-medium text-red-800"
                    }`}
                  >
                    {mail.from}
                  </span>
                  <span className="text-xs text-red-400 whitespace-nowrap">
                    {formatDate(mail.date)}
                  </span>
                </div>
                <div className="text-sm text-red-900 truncate mb-1">
                  {mail.subject || "(无主题)"}
                </div>
                <div className="text-xs text-red-400 truncate">
                  {mail.preview}
                </div>
              </div>
            ))
          )}
        </div>

        {emails.length > 0 && (
          <div className="px-4 py-3 border-t border-red-200/60 flex items-center justify-between bg-red-50/50">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1 || loading}
              className="p-1.5 rounded-lg hover:bg-red-100 text-red-500 disabled:opacity-40 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs text-red-500">第 {page} 页</span>
            <button
              onClick={() => setPage((p) => p + 1)}
              disabled={!hasMore || loading}
              className="p-1.5 rounded-lg hover:bg-red-100 text-red-500 disabled:opacity-40 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Content Panel */}
      <div className="flex-1 bg-white flex flex-col overflow-hidden">
        {!selectedId || !detail ? (
          <div className="flex-1 flex items-center justify-center">
            {detailLoading ? (
              <Loader2 className="w-8 h-8 text-red-600 animate-spin" />
            ) : (
              <div className="text-center">
                <MailOpen className="w-16 h-16 mx-auto text-red-200 mb-3" />
                <p className="text-red-400 text-sm">选择一封邮件查看详情</p>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Detail Header */}
            <div className="px-6 py-4 border-b border-red-200/60 flex items-center justify-between shrink-0 bg-red-50/30">
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => setSelectedId(null)}
                  className="lg:hidden p-2 rounded-lg hover:bg-red-100 text-red-500 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="flex items-center space-x-2">
                  <ShieldAlert className="w-5 h-5 text-red-600" />
                  <h1 className="text-lg font-display font-bold text-red-900">
                    {detail.subject || "(无主题)"}
                  </h1>
                </div>
              </div>
              <div className="flex items-center space-x-2">
                <div className="inline-flex rounded-xl border border-red-200 overflow-hidden bg-white shadow-sm">
                  <button
                    onClick={() => setViewMode("html")}
                    className={`px-3 py-1.5 text-xs font-medium flex items-center space-x-1 transition-all cursor-pointer ${
                      viewMode === "html"
                        ? "bg-red-50 text-red-700"
                        : "text-red-500 hover:bg-red-50"
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>HTML</span>
                  </button>
                  <button
                    onClick={() => setViewMode("text")}
                    className={`px-3 py-1.5 text-xs font-medium flex items-center space-x-1 transition-all border-l border-red-200 cursor-pointer ${
                      viewMode === "text"
                        ? "bg-red-50 text-red-700"
                        : "text-red-500 hover:bg-red-50"
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>纯文本</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Spam Warning Banner */}
            <div className="px-6 py-3 bg-red-50 border-b border-red-100 flex items-center space-x-3 shrink-0">
              <ShieldAlert className="w-5 h-5 text-red-600 flex-shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-medium text-red-800">垃圾邮件警告</p>
                <p className="text-xs text-red-600">此邮件已被系统识别为垃圾邮件，请谨慎处理。请勿点击其中的链接或下载附件。</p>
              </div>
            </div>

            {/* Meta Info */}
            <div className="px-6 py-4 border-b border-red-200/60 space-y-3 shrink-0">
              <div className="flex items-center space-x-3">
                <div className="h-9 w-9 rounded-full bg-red-100 flex items-center justify-center">
                  <User className="w-4 h-4 text-red-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-red-900 truncate">
                    {detail.from}
                  </p>
                  <p className="text-xs text-red-400">发件人</p>
                </div>
              </div>
              <div className="flex items-center space-x-3">
                <div className="h-9 w-9 rounded-full bg-red-100 flex items-center justify-center">
                  <Send className="w-4 h-4 text-red-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-red-800 truncate">{detail.to}</p>
                  <p className="text-xs text-red-400">收件人</p>
                </div>
              </div>
              <div className="flex items-center space-x-3">
                <div className="h-9 w-9 rounded-full bg-red-100 flex items-center justify-center">
                  <Clock className="w-4 h-4 text-red-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-red-800">
                    {new Date(detail.date).toLocaleString("zh-CN")}
                  </p>
                  <p className="text-xs text-red-400">时间</p>
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-6">
              {isHtmlContent ? (
                <div
                  className="prose prose-sm max-w-none text-surface-700 leading-relaxed"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeHtml(detail.body),
                  }}
                />
              ) : (
                <div className="whitespace-pre-wrap text-sm text-surface-700 leading-relaxed font-mono bg-red-50/30 rounded-xl p-6 border border-red-200/40">
                  {stripHtml(detail.body) || "(无正文)"}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
