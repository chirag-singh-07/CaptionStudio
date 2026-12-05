import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@libsql/client", "libsql", "busboy"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
