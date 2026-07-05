import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone output for a minimal production Docker image (only the
  // files needed to run `node server.js`, no full node_modules copy).
  output: "standalone",
};

export default nextConfig;
