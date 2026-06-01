"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import {
  Send,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  Loader2,
  Paperclip,
  Bold,
  Italic,
  List,
  Link as LinkIcon,
  PenSquare,
} from "lucide-react";

function ComposeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const replyId = searchParams.get("reply");

  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (replyId) {
      api
        .get<{ subject: string; from: string; body: string }>(
          `/mail/${replyId}`
        )
        .then((data) => {
          setTo(data.from);
          setSubject(
            data.subject.startsWith("Re:") ? data.subject : `Re: ${data.subject}`
          );
          setBody(
            `\n\n--- 原始邮件 ---\n发件人: ${data.from}\n主题: ${data.subject}\n\n${stripHtml(data.body)}`
          );
        })
        .catch(() => {
          // ignore reply preload error
        });
    }
  }, [replyId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(false);

    try {
      await api.post("/mail/send", {
        to,
        subject,
        body,
      });
      setSuccess(true);
      setTimeout(() => {
        router.push("/webmail/sent");
      }, 1200);
    } catch (err: any) {
      setError(err.message || "发送失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  };

  const insertTag = (tag: string) => {
    const textarea = document.getElementById("body") as HTMLTextAreaElement;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const before = body.substring(0, start);
    const after = body.substring(end);
    const selected = body.substring(start, end);

    let replacement = "";
    switch (tag) {
      case "b":
        replacement = `<b>${selected || "粗体文字"}</b>`;
        break;
      case "i":
        replacement = `<i>${selected || "斜体文字"}</i>`;
        break;
      case "ul":
        replacement = `\n<ul>\n  <li>${selected || "列表项"}</li>\n</ul>\n`;
        break;
      case "a":
        replacement = `<a href="https://">${selected || "链接文字"}</a>`;
        break;
    }

    const newBody = before + replacement + after;
    setBody(newBody);
    setTimeout(() => {
      textarea.focus();
      const newCursor = start + replacement.length;
      textarea.setSelectionRange(newCursor, newCursor);
    }, 0);
  };

  return (
    <div className="max-w-3xl mx-auto animate-fade-in py-8">
      <div className="flex items-center justify-between mb-6">
        <button onClick={() => router.back()} className="btn-secondary">
          <ArrowLeft className="w-4 h-4 mr-2" />
          返回
        </button>
        <div className="flex items-center space-x-3">
          <div className="h-10 w-10 rounded-xl bg-brand-100 flex items-center justify-center">
            <PenSquare className="w-5 h-5 text-brand-600" />
          </div>
          <h1 className="text-xl font-display font-bold text-surface-900">
            写邮件
          </h1>
        </div>
        <div className="w-20" />
      </div>

      <div className="glass-card overflow-hidden">
        {error && (
          <div className="px-6 py-3 bg-red-50 border-b border-red-100 flex items-center space-x-2 text-red-700 text-sm">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="px-6 py-3 bg-green-50 border-b border-green-100 flex items-center space-x-2 text-green-700 text-sm">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>邮件发送成功！正在跳转...</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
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

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm text-surface-500">正文</label>
              <div className="inline-flex items-center rounded-lg border border-surface-200 overflow-hidden bg-white shadow-sm">
                <button
                  type="button"
                  onClick={() => insertTag("b")}
                  className="px-3 py-1.5 text-xs font-medium text-surface-500 hover:bg-surface-50 transition-colors flex items-center space-x-1 cursor-pointer"
                  title="粗体"
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertTag("i")}
                  className="px-3 py-1.5 text-xs font-medium text-surface-500 hover:bg-surface-50 transition-colors flex items-center space-x-1 border-l border-surface-200 cursor-pointer"
                  title="斜体"
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertTag("ul")}
                  className="px-3 py-1.5 text-xs font-medium text-surface-500 hover:bg-surface-50 transition-colors flex items-center space-x-1 border-l border-surface-200 cursor-pointer"
                  title="列表"
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertTag("a")}
                  className="px-3 py-1.5 text-xs font-medium text-surface-500 hover:bg-surface-50 transition-colors flex items-center space-x-1 border-l border-surface-200 cursor-pointer"
                  title="链接"
                >
                  <LinkIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <textarea
              id="body"
              required
              rows={14}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full bg-transparent border-0 outline-none resize-none text-sm text-surface-700 leading-relaxed font-mono placeholder:text-surface-400"
              placeholder="在此输入邮件内容..."
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              className="p-2 rounded-lg text-surface-400 hover:text-surface-600 hover:bg-surface-100 transition-all cursor-pointer"
              title="附件功能开发中"
            >
              <Paperclip className="w-5 h-5" />
            </button>
            <button
              type="submit"
              disabled={loading || success}
              className="btn-primary disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  发送中...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 mr-2" />
                  发送邮件
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function stripHtml(html: string): string {
  if (!html) return "";
  return html.replace(/<[^>]+>/g, "").substring(0, 500);
}

export default function ComposePage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-3xl mx-auto flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 text-brand-600 animate-spin" />
        </div>
      }
    >
      <ComposeContent />
    </Suspense>
  );
}
