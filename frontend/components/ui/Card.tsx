/**
 * 卡片组件
 * 支持毛玻璃效果和悬停动画
 */

import { CardProps } from "@/types";
import { cn } from "@/lib/utils";

export function Card({
  children,
  className,
  hover = false,
}: CardProps) {
  return (
    <div
      className={cn(
        "glass-card p-6",
        hover && "transition-all duration-300 hover:shadow-lg hover:-translate-y-1",
        className
      )}
    >
      {children}
    </div>
  );
}
