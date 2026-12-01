import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/*": ["./public/brand/imada-light.png", "./public/brand/imada-dark.png"],
  },
};

export default nextConfig;
