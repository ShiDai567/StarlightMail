"use client"

import { Component, type ReactNode } from "react"

interface Props {
  children: ReactNode
  fallback?: ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback
      return (
        <div className="min-h-screen flex items-center justify-center bg-void text-bone">
          <div className="glass-strong rounded-3xl p-10 md:p-14 max-w-lg text-center card-noise">
            <div className="text-mono-cosmic text-starlight/80 mb-5">页面渲染异常</div>
            <h1 className="text-display text-[clamp(1.5rem,3vw,2rem)] leading-[1.15] text-bone mb-4">
              星图暂且隐去了。
            </h1>
            <p className="text-bone/55 text-[14px] leading-[1.85] font-light mb-7 max-w-[40ch] mx-auto">
              页面渲染时遇到了意外。请尝试刷新，或回到首页重新开始。
            </p>
            {this.state.error && (
              <details className="mb-7 text-left">
                <summary className="text-mono-cosmic text-bone/30 cursor-pointer text-[11px]">
                  详细信息
                </summary>
                <pre className="mt-2 p-3 rounded-lg bg-void/50 border border-white/[0.06] text-[11px] text-bone/50 overflow-auto max-h-40">
                  {this.state.error.message}
                </pre>
              </details>
            )}
            <button
              onClick={() => window.location.assign("/")}
              className="inline-flex items-center gap-2 h-10 px-6 rounded-full bg-bone text-void text-[13px] font-medium tracking-wide hover:brightness-110 transition-all duration-300"
            >
              回到夜空
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
