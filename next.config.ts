import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/*": ["./public/imada-logo.jpg", "./public/imada-logo-document.jpg"],
  },
};

export default nextConfig;
