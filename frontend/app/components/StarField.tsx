"use client"

import { useEffect, useRef } from "react"

interface Star {
  x: number
  y: number
  size: number
  baseAlpha: number
  phase: number
  twinkleSpeed: number
  drift: number
}

export function StarField({ density = 120 }: { density?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const animationRef = useRef<number>(0)
  const starsRef = useRef<Star[]>([])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches

    let dpr = Math.min(window.devicePixelRatio || 1, 2)
    let width = 0
    let height = 0

    const seedStars = () => {
      starsRef.current = Array.from({ length: density }, () => ({
        x: Math.random(),
        y: Math.random(),
        size: Math.random() < 0.85 ? 0.5 + Math.random() * 0.8 : 1.2 + Math.random() * 1.6,
        baseAlpha: 0.3 + Math.random() * 0.7,
        phase: Math.random() * Math.PI * 2,
        twinkleSpeed: 0.4 + Math.random() * 1.4,
        drift: (Math.random() - 0.5) * 0.00003,
      }))
    }

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = width * dpr
      canvas.height = height * dpr
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.scale(dpr, dpr)
    }

    resize()
    seedStars()

    const handleResize = () => {
      resize()
      seedStars()
    }
    window.addEventListener("resize", handleResize)

    if (prefersReducedMotion) {
      ctx.clearRect(0, 0, width, height)
      for (const s of starsRef.current) {
        const alpha = s.baseAlpha * 0.6
        ctx.beginPath()
        ctx.arc(s.x * width, s.y * height, s.size, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(240, 237, 229, ${alpha})`
        ctx.fill()
      }
      return () => {
        window.removeEventListener("resize", handleResize)
      }
    }

    const start = performance.now()
    const render = (t: number) => {
      const elapsed = (t - start) / 1000
      ctx.clearRect(0, 0, width, height)

      for (const s of starsRef.current) {
        const twinkle = (Math.sin(elapsed * s.twinkleSpeed + s.phase) + 1) / 2
        const alpha = s.baseAlpha * (0.4 + 0.6 * twinkle)
        const yDrift = (s.y + s.drift * elapsed + 1) % 1

        ctx.beginPath()
        ctx.arc(s.x * width, yDrift * height, s.size, 0, Math.PI * 2)

        if (s.size > 1.4) {
          const glow = ctx.createRadialGradient(
            s.x * width,
            yDrift * height,
            0,
            s.x * width,
            yDrift * height,
            s.size * 6,
          )
          glow.addColorStop(0, `rgba(240, 237, 229, ${alpha})`)
          glow.addColorStop(0.3, `rgba(212, 182, 140, ${alpha * 0.3})`)
          glow.addColorStop(1, "rgba(212, 182, 140, 0)")
          ctx.fillStyle = glow
          ctx.fill()
        }

        ctx.fillStyle = `rgba(240, 237, 229, ${alpha})`
        ctx.fill()
      }

      animationRef.current = requestAnimationFrame(render)
    }

    animationRef.current = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(animationRef.current)
      window.removeEventListener("resize", handleResize)
    }
  }, [density])

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 z-[1] pointer-events-none"
      aria-hidden
    />
  )
}
