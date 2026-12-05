import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@libsql/client", "libsql", "busboy", "@grpc/grpc-js", "@grpc/proto-loader"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
