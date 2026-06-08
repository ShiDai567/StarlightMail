import type { NextConfig } from "next"
import path from "node:path"

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Match the Vite project's behavior — type-check separately, don't block builds on lint
  eslint: {
    ignoreDuringBuilds: true,
  },
  // This project lives inside a workspace that has a sibling Vite app at ../
  outputFileTracingRoot: path.join(__dirname),
}

export default nextConfig
