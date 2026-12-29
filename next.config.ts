import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(self), geolocation=(), microphone=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; " +
              "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; " +
              "style-src 'self' 'unsafe-inline'; " +
              "img-src 'self' blob: data:; " +
              "font-src 'self' data:; " +
              "worker-src 'self' blob:; " +
              "child-src 'self' blob:; " +
              "connect-src 'self' https://*.supabase.co wss://*.supabase.co blob: data:; " +
              "frame-src 'none'; " +
              "object-src 'none'; " +
              "base-uri 'self'; " +
              "form-action 'self'",
          },
        ],
      },
      {
        source: "/html-to-pdf.worker.js",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'none'; " +
              "script-src 'none'; " +
              "connect-src 'none'; " +
              "img-src 'none'; " +
              "font-src 'none'; " +
              "style-src 'none'; " +
              "object-src 'none'; " +
              "base-uri 'none'; " +
              "form-action 'none'; " +
              "worker-src 'none'",
          },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
