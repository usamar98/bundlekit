import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  outputFileTracingRoot: process.cwd(),
  serverExternalPackages: ["sharp", "playwright", "pdfjs-dist", "mammoth", "yauzl", "@sparticuz/chromium"],
  outputFileTracingIncludes: {
    "/.well-known/workflow/**": [
      "./node_modules/@sparticuz/chromium/bin/**",
      "./node_modules/@fontsource/dm-sans/files/dm-sans-latin-{400,700}-normal.woff2",
      "./node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2",
    ],
  },
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ] }];
  },
};

export default withWorkflow(config, { workflows: { local: { port: 3100 } } });
