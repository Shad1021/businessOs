import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const common = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
];

const config: NextConfig = {
  // Lets test builds use a separate folder (e.g. NEXT_DIST_DIR=.next-test) so they never clash with `next dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  typedRoutes: false,
  poweredByHeader: false,
  serverExternalPackages: ["pdfjs-dist", "nodemailer"],
  async headers() {
    return [
      // Everything except the embeddable chat widget frame must not be framed.
      { source: "/((?!widget/|widget\\.js).*)", headers: [...common, { key: "X-Frame-Options", value: "DENY" }, { key: "Content-Security-Policy", value: `${csp}; frame-ancestors 'none'` }] },
      // /widget/:key sets its own nonce-based CSP and frame-ancestors from the workspace's allowed origins.
      { source: "/widget.js", headers: [{ key: "Cache-Control", value: "public, max-age=300" }, { key: "Access-Control-Allow-Origin", value: "*" }] },
    ];
  },
};

export default config;
