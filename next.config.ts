import type { NextConfig } from "next";

// 安全响应头（v1.8 安全加固）。
// 注意：
// - script-src 与 style-src 保留 'unsafe-inline'：Next.js App Router 需要内联
//   启动脚本才能水合（hydration），React 内联 style 也依赖 style 属性；
//   若去掉会直接导致页面交互失效。更严格的 nonce 方案可后续再做。
// - connect-src 只放本站 + Binance 行情 WebSocket（首页 ticker 直连
//   wss://stream.binance.vision；其余行情全部走本站 /api/* 服务端代理）。
// - 本站不加载任何外部脚本、字体、图片与 iframe，因此其余源一律只允许 'self'。
const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self' wss://stream.binance.vision",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "upgrade-insecure-requests",
    ].join("; "),
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};
export default nextConfig;
