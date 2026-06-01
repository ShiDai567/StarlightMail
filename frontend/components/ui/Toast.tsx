/**
 * Toast 通知组件
 * 支持多种类型和自动关闭
 */

"use client";

import { useState, useEffect } from "react";
import { ToastProps } from "@/types";
import { cn } from "@/lib/utils";

const types = {
  success: "bg-green-50 text-green-800 border-green-200",
  error: "bg-red-50 text-red-800 border-red-200",
  warning: "bg-yellow-50 text-yellow-800 border-yellow-200",
  info: "bg-blue-50 text-blue-800 border-blue-200",
};

export function Toast({
  message,
  type = "info",
  duration = 5000,
  onClose,
}: ToastProps) {
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsVisible(false);
      onClose?.();
    }, duration);

    return () => clearTimeout(timer);
  }, [duration, onClose]);

  if (!isVisible) return null;

  return (
    <div
      className={cn(
        "fixed bottom-4 right-4 z-50 px-4 py-3 rounded-lg border shadow-lg",
        "animate-fade-in-up",
        types[type]
      )}
    >
      <div className="flex items-center gap-2">
        <span>{message}</span>
        <button
          onClick={() => {
            setIsVisible(false);
            onClose?.();
          }}
          className="ml-2 opacity-70 hover:opacity-100 cursor-pointer"
        >
          ×
        </button>
      </div>
    </div>
  );
}
