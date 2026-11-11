import type { NextConfig } from "next";

const apiOrigin = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Workspace packages ship TypeScript source; Next compiles them in place.
  transpilePackages: ["@careeros/core", "@careeros/validation"],
  poweredByHeader: false,
  // Keeps the dev overlay out of screenshots and out of the product surface.
  devIndicators: false,
  async rewrites() {
    // The browser talks to one origin only. Auth and API traffic is proxied to
    // Fastify, so cookies stay first-party and no CORS is involved.
    return [
      { source: "/api/auth/:path*", destination: `${apiOrigin}/api/auth/:path*` },
      { source: "/api/v1/:path*", destination: `${apiOrigin}/api/v1/:path*` },
    ];
  },
};

export default nextConfig;
