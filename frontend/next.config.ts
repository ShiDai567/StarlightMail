import type { NextConfig } from "next";

const BACKEND_URL = process.env.NEXT_PUBLIC_OAUTH_BASE_URL?.replace(/\/oauth\/?$/, "") || "http://localhost:8000";

const nextConfig: NextConfig = {
  output: "standalone",
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
    ],
  },
  async rewrites() {
    return [
      {
        source: "/oauth/token",
        destination: `${BACKEND_URL}/oauth/token`,
      },
      {
        source: "/oauth/authorize",
        destination: `${BACKEND_URL}/oauth/authorize`,
      },
      {
        source: "/oauth/userinfo",
        destination: `${BACKEND_URL}/oauth/userinfo`,
      },
    ];
  },
};

export default nextConfig;
