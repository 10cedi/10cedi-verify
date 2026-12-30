/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // No other website may show this one inside a frame.
          { key: "X-Frame-Options", value: "DENY" },
          // Browsers must not guess at file types.
          { key: "X-Content-Type-Options", value: "nosniff" },
          // A private tool: keep it out of search results.
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
