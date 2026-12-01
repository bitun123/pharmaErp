import type { NextConfig } from "next";

// The backend lives on a different domain. The browser only ever talks to this site:
// `/api/*` is forwarded to the backend below, so the session cookie belongs to this
// site and proxy.ts / Server Components can read it. Server-only (no NEXT_PUBLIC_ prefix).
const backendUrl = (process.env.BACKEND_URL ?? "").trim().replace(/\/+$/, "");
if (!backendUrl) {
  throw new Error("BACKEND_URL is not set (e.g. http://localhost:8080). The frontend cannot reach the API without it.");
}

// Headers sent with every page. No script CSP yet: a strict one needs a nonce per request and its own testing.
const securityHeaders = [
  // Nobody can put this app in a frame (stops clickjacking of Delete / Block). `frame-ancestors` is the modern form.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Other sites only learn this site's origin, never the path or the setup-link token in the address.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*` }];
  },
  transpilePackages: ["@repo/contracts"],
  cacheComponents: true,
  partialPrefetching: true,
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
