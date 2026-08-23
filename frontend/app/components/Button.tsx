import Link from "next/link"
import type { ReactNode } from "react"

type Variant = "primary" | "inverted" | "ghost"
type Size = "sm" | "md" | "lg"

const sizeClass: Record<Size, string> = {
  sm: "h-9 px-4 text-[12.5px]",
  md: "h-11 px-6 text-[12.5px]",
  lg: "h-12 px-7 text-[13px]",
}

const variantClass: Record<Variant, { base: string; hover: string }> = {
  primary: {
    base: "bg-bone text-void border border-transparent",
    hover: "bg-starlight",
  },
  inverted: {
    base: "bg-starlight text-void border border-starlight",
    hover: "bg-bone",
  },
  ghost: {
    base: "bg-white/[0.02] text-bone/70 border border-white/[0.1] hover:border-starlight/30",
    hover: "",
  },
}

interface ButtonProps {
  variant?: Variant
  size?: Size
  leading?: ReactNode
  trailing?: ReactNode
  children?: ReactNode
  className?: string
  href?: string
  onClick?: () => void
  type?: "button" | "submit"
  ariaLabel?: string
  disabled?: boolean
}

export function Button({
  variant = "primary",
  size = "md",
  leading,
  trailing,
  children,
  className = "",
  href,
  onClick,
  type = "button",
  ariaLabel,
  disabled = false,
}: ButtonProps) {
  const v = variantClass[variant]
  const cls = `group relative inline-flex items-center justify-center gap-2.5 rounded-full font-medium tracking-wide overflow-hidden transition-[transform,background-color,border-color,color] duration-200 ease-out hover:scale-[1.02] active:scale-[0.97] active:duration-100 disabled:opacity-40 disabled:hover:scale-100 disabled:pointer-events-none focus-visible:ring-2 focus-visible:ring-starlight/50 focus-visible:ring-offset-1 focus-visible:ring-offset-void outline-none ${sizeClass[size]} ${v.base} ${className}`

  const inner = (
    <>
      {leading !== undefined && (
        <span className="relative z-10 inline-flex flex-shrink-0">
          {leading}
        </span>
      )}
      {children !== undefined && (
        <span className="relative z-10">{children}</span>
      )}
      {trailing !== undefined && (
        <span className="relative z-10 inline-flex flex-shrink-0 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
          {trailing}
        </span>
      )}
      {v.hover && !disabled && (
        <span
          aria-hidden
          className={`absolute inset-0 ${v.hover} translate-y-full group-hover:translate-y-0 transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]`}
        />
      )}
    </>
  )

  if (href !== undefined) {
    return (
      <Link
        href={disabled ? "#" : href}
        className={cls}
        aria-label={ariaLabel}
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : undefined}
        onClick={disabled ? (e) => { e.preventDefault() } : undefined}
      >
        {inner}
      </Link>
    )
  }
  return (
    <button
      type={type}
      onClick={onClick}
      className={cls}
      aria-label={ariaLabel}
      disabled={disabled}
    >
      {inner}
    </button>
  )
}
