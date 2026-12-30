import "./globals.css";
import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { THEME_SCRIPT } from "@/lib/themeScript";

// Enable analytics by default in production, opt-out via env var
const enableAnalytics = process.env.NEXT_PUBLIC_ENABLE_VERCEL_ANALYTICS !== "0";
const enableSpeedInsights = process.env.NEXT_PUBLIC_ENABLE_VERCEL_SPEED_INSIGHTS !== "0";

export const metadata: Metadata = {
  title: "CediCheck",
  description: "Professional IPTV credential validator with smart Base64 decoding — Xtream Codes + Stalker/MAG portal checker",
  // The same "do not list or use" instruction as the X-Robots-Tag header, for readers that only look at the page.
  robots: "noindex, nofollow, noarchive, nosnippet, noimageindex, noai, noimageai",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        {children}
        {enableAnalytics ? <Analytics /> : null}
        {enableSpeedInsights ? <SpeedInsights /> : null}
      </body>
    </html>
  );
}
