const dev = process.env.NODE_ENV !== "production";

// The part of the content policy that browsers enforce. None of it touches what a page may load, so it
// cannot get in the way of Cloudflare's human check.
const CONTENT_SECURITY_POLICY = ["object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"].join("; ");

// What a page of this site should load and where it should send data. Report-only since 2026-12-31: the
// human check became slow when this went live, so browsers only name what it would have blocked, in the
// console, and block nothing. Once it is known what Cloudflare needs, it can be enforced again.
// - Scripts: this site and Cloudflare's human check. Inline scripts stay allowed, because Next.js writes
//   its own start-up data that way; the lines below are what limits them.
// - Connections and pictures: this site only. Channel logos come through /api/image, so they count as this site.
// - Frames: only Cloudflare's human check may be shown in one, and no site may show this one.
const LOADING_POLICY_REPORT_ONLY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${dev ? " 'unsafe-eval' https://va.vercel-scripts.com" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' https://challenges.cloudflare.com${dev ? " ws: wss:" : ""}`,
  "frame-src https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join("; ");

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
          // Another website that is opened from here learns this site's name at most, never the page or anything typed into it.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // Pages only. The logo loader sends a stricter policy of its own with each picture.
        source: "/((?!api/).*)",
        headers: [
          { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
          { key: "Content-Security-Policy-Report-Only", value: LOADING_POLICY_REPORT_ONLY },
        ],
      },
    ];
  },
};

export default nextConfig;
