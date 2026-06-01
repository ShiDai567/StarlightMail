/**
 * 输入框组件
 * 支持标签、错误提示
 */

import { InputProps } from "@/types";
import { cn } from "@/lib/utils";

export function Input({
  label,
  placeholder,
  value,
  onChange,
  type = "text",
  error,
  disabled = false,
  className,
}: InputProps) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {label && (
        <label className="label-field">{label}</label>
      )}
      <input
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className={cn(
          "input-field",
          error && "border-red-500 focus:border-red-500 focus:ring-red-500"
        )}
      />
      {error && (
        <p className="text-sm text-red-600">{error}</p>
      )}
    </div>
  );
}
