import type { NextConfig } from "next";

export const ANTI_FRAMING_HEADERS = [
   { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
   { key: "X-Frame-Options", value: "DENY" },
];
const nextConfig: NextConfig = {
   output: process.env.VERCEL ? undefined : "standalone",
   async headers() {
      return [{ source: "/:path*", headers: ANTI_FRAMING_HEADERS }];
   },
};

export default nextConfig;
