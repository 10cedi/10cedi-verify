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
          // A private tool: keep it out of search results, caches, previews and AI use.
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, nosnippet, noimageindex, noai, noimageai" },
          // The EU "text and data mining" opt-out that some AI crawlers check.
          { key: "tdm-reservation", value: "1" },
        ],
      },
    ];
  },
};

export default nextConfig;
