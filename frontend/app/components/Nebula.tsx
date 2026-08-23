"use client"

import { useEffect, useRef, useState } from "react"

/**
 * Liquid nebula — WebGL fragment shader on a small render-target canvas
 * upscaled to fullscreen. Uses domain-warped fractal Brownian motion (fbm)
 * to create the slow, flowing cosmic cloud. Single draw call, ~60fps.
 */

const vertexShader = /* glsl */ `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`

const fragmentShader = /* glsl */ `
precision highp float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_resolution;

// hash + value noise
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p *= 2.0;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = v_uv;
  vec2 p = (uv - 0.5);
  p.x *= u_resolution.x / u_resolution.y;

  float t = u_time * 0.04;

  // domain warp
  vec2 q = vec2(
    fbm(p * 1.2 + vec2(0.0, t)),
    fbm(p * 1.2 + vec2(5.2, -t * 0.8))
  );
  vec2 r = vec2(
    fbm(p * 1.5 + 4.0 * q + vec2(1.7, 9.2) + t * 0.6),
    fbm(p * 1.5 + 4.0 * q + vec2(8.3, 2.8) - t * 0.4)
  );
  float n = fbm(p * 2.0 + 4.0 * r);

  // distance to centre for radial falloff
  float d = length(p);
  float vignette = smoothstep(1.4, 0.2, d);

  // cosmic palette — deep plum to aurora teal to warm starlight
  vec3 deep = vec3(0.02, 0.02, 0.06);
  vec3 plum = vec3(0.18, 0.10, 0.22);
  vec3 aurora = vec3(0.10, 0.18, 0.28);
  vec3 warm = vec3(0.55, 0.42, 0.28);
  vec3 mist = vec3(0.42, 0.38, 0.52);

  vec3 col = deep;
  col = mix(col, plum, smoothstep(0.35, 0.75, n) * vignette);
  col = mix(col, aurora, smoothstep(0.45, 0.85, q.x) * vignette * 0.7);
  col = mix(col, mist, smoothstep(0.5, 0.9, r.y) * vignette * 0.4);
  col += warm * smoothstep(0.7, 1.0, n) * vignette * 0.35;

  // soft glow centres
  col += vec3(0.10, 0.07, 0.16) * pow(vignette, 4.0) * 0.5;

  // grain
  float grain = (hash(uv * u_resolution + u_time) - 0.5) * 0.015;
  col += grain;

  gl_FragColor = vec4(col, 1.0);
}
`

export function Nebula({ fps }: { fps?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const animationRef = useRef<number>(0)
  const [noWebGL, setNoWebGL] = useState(false)

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const canvas = canvasRef.current
    if (!canvas) return
    if (prefersReducedMotion) return
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false })
    if (!gl) {
      setNoWebGL(true)
      return
    }

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error(gl.getShaderInfoLog(s))
      }
      return s
    }

    const vs = compile(gl.VERTEX_SHADER, vertexShader)
    const fs = compile(gl.FRAGMENT_SHADER, fragmentShader)
    const program = gl.createProgram()!
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    gl.useProgram(program)

    // fullscreen quad
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    )
    const loc = gl.getAttribLocation(program, "a_position")
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)

    const uTime = gl.getUniformLocation(program, "u_time")
    const uRes = gl.getUniformLocation(program, "u_resolution")

    // render at low resolution, scale up for that liquid, dreamy blur
    const SCALE = 0.5
    let renderWidth = 0
    let renderHeight = 0

    const resize = () => {
      const w = window.innerWidth
      const h = window.innerHeight
      renderWidth = Math.max(1, Math.floor(w * SCALE))
      renderHeight = Math.max(1, Math.floor(h * SCALE))
      canvas.width = renderWidth
      canvas.height = renderHeight
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      gl.viewport(0, 0, renderWidth, renderHeight)
    }

    resize()
    window.addEventListener("resize", resize)

    const start = performance.now()
    // fps 上限：工具视图（如 /mail）可传入较低帧率，星云本身漂移极慢，30fps 足够丝滑
    const frameInterval = fps ? 1000 / fps : 0
    let lastFrame = 0
    const render = (t: number) => {
      if (frameInterval === 0 || t - lastFrame >= frameInterval) {
        lastFrame = t
        const elapsed = (t - start) / 1000
        gl.uniform1f(uTime, elapsed)
        gl.uniform2f(uRes, renderWidth, renderHeight)
        gl.drawArrays(gl.TRIANGLES, 0, 6)
      }
      animationRef.current = requestAnimationFrame(render)
    }
    animationRef.current = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(animationRef.current)
      window.removeEventListener("resize", resize)
    }
  }, [fps])

  if (noWebGL) {
    return (
      <div
        className="fixed inset-0 z-0 pointer-events-none"
        aria-hidden
        style={{
          background:
            "radial-gradient(ellipse 80% 60% at 20% 0%, rgba(184, 168, 217, 0.08) 0%, transparent 50%), radial-gradient(ellipse 60% 50% at 80% 30%, rgba(143, 168, 199, 0.06) 0%, transparent 50%), radial-gradient(ellipse 50% 40% at 50% 100%, rgba(212, 182, 140, 0.05) 0%, transparent 50%)",
        }}
      />
    )
  }

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 z-0 pointer-events-none"
      style={{
        filter: "blur(0.5px)",
        imageRendering: "auto",
      }}
      aria-hidden
    />
  )
}
