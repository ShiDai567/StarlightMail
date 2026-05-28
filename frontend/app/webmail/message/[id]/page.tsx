"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import {
  ArrowLeft,
  AlertCircle,
  User,
  Clock,
  Send,
  Loader2,
  Eye,
  FileText,
  Mail,
  Reply,
} from "lucide-react";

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

function sanitizeHtml(html: string): string {
  if (!html) return "";
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "");
}

export default function MessageDetailPage() {
  const params = useParams();
  const router = useRouter();
  const msgId = params.id as string;

  const [mail, setMail] = useState<MailDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"html" | "text">("html");

  useEffect(() => {
    if (!msgId) return;

    const fetchDetail = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await api.get<MailDetail>(`/mail/${msgId}`);
        setMail(data);
      } catch (err: any) {
        setError(err.message || "加载邮件详情失败");
      } finally {
        setLoading(false);
      }
    };

    fetchDetail();
  }, [msgId]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 text-brand-600 animate-spin" />
      </div>
    );
  }

  if (error || !mail) {
    return (
      <div className="max-w-4xl mx-auto animate-fade-in">
        <button onClick={() => router.back()} className="btn-secondary mb-4">
          <ArrowLeft className="w-4 h-4 mr-2" />
          返回
        </button>
        <div className="glass-card p-8 text-center">
          <div className="mx-auto h-16 w-16 rounded-2xl bg-red-50 flex items-center justify-center mb-4">
            <AlertCircle className="w-8 h-8 text-red-400" />
          </div>
          <h2 className="text-lg font-medium text-surface-900 mb-1">
            无法加载邮件
          </h2>
          <p className="text-sm text-surface-500">{error || "邮件不存在"}</p>
        </div>
      </div>
    );
  }

  const isHtmlContent =
    viewMode === "html" &&
    mail.body &&
    (mail.body.includes("<") || mail.body.includes("&lt;"));

  return (
    <div className="max-w-4xl mx-auto animate-fade-in">
      <div className="flex items-center justify-between mb-6">
        <button onClick={() => router.back()} className="btn-secondary">
          <ArrowLeft className="w-4 h-4 mr-2" />
          返回收件箱
        </button>
        <div className="flex items-center space-x-2">
          <div className="inline-flex rounded-xl border border-surface-200 overflow-hidden bg-white shadow-sm">
            <button
              onClick={() => setViewMode("html")}
              className={`px-4 py-2 text-xs font-medium flex items-center space-x-1.5 transition-all duration-200 ${
                viewMode === "html"
                  ? "bg-brand-50 text-brand-700"
                  : "bg-white text-surface-500 hover:bg-surface-50"
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>HTML</span>
            </button>
            <button
              onClick={() => setViewMode("text")}
              className={`px-4 py-2 text-xs font-medium flex items-center space-x-1.5 transition-all duration-200 ${
                viewMode === "text"
                  ? "bg-brand-50 text-brand-700"
                  : "bg-white text-surface-500 hover:bg-surface-50"
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>纯文本</span>
            </button>
          </div>
          <button
            onClick={() => router.push(`/webmail/compose?reply=${msgId}`)}
            className="btn-primary"
          >
            <Reply className="w-4 h-4 mr-2" />
            回复
          </button>
        </div>
      </div>

      <div className="glass-card overflow-hidden">
        <div className="px-6 py-6 border-b border-surface-200/60">
          <div className="flex items-start space-x-3 mb-5">
            <div className="h-12 w-12 rounded-xl bg-brand-100 flex items-center justify-center flex-shrink-0">
              <Mail className="w-6 h-6 text-brand-600" />
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-lg font-display font-bold text-surface-900 leading-snug">
                {mail.subject || "(无主题)"}
              </h1>
              <p className="text-xs text-surface-400 mt-1">
                {new Date(mail.date).toLocaleString("zh-CN", {
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center space-x-3 p-3 rounded-xl bg-surface-50/60">
              <div className="h-9 w-9 rounded-full bg-brand-100 flex items-center justify-center flex-shrink-0">
                <User className="w-4 h-4 text-brand-600" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-surface-900 truncate">
                  {mail.from}
                </p>
                <p className="text-xs text-surface-400">发件人</p>
              </div>
            </div>

            <div className="flex items-center space-x-3 p-3 rounded-xl bg-surface-50/60">
              <div className="h-9 w-9 rounded-full bg-surface-100 flex items-center justify-center flex-shrink-0">
                <Send className="w-4 h-4 text-surface-500" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-surface-700 truncate">{mail.to}</p>
                <p className="text-xs text-surface-400">收件人</p>
              </div>
            </div>
          </div>
        </div>

        <div className="px-6 py-8">
          {isHtmlContent ? (
            <div
              className="prose prose-sm max-w-none text-surface-700 leading-relaxed"
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(mail.body) }}
            />
          ) : (
            <div className="whitespace-pre-wrap text-sm text-surface-700 leading-relaxed font-mono bg-surface-50 rounded-xl p-6 border border-surface-200/40">
              {stripHtml(mail.body) || "(无正文)"}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
