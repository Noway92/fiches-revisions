import type { NextConfig } from "next";

const SCHEMAS_CSP =
  "sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src data: https://fonts.gstatic.com; img-src data: blob:; script-src 'unsafe-inline';";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/schemas/:path*",
        headers: [
          { key: "Content-Security-Policy", value: SCHEMAS_CSP },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
