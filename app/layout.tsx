import "./globals.css";
import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

// Enable analytics by default in production, opt-out via env var
const enableAnalytics = process.env.NEXT_PUBLIC_ENABLE_VERCEL_ANALYTICS !== "0";
const enableSpeedInsights = process.env.NEXT_PUBLIC_ENABLE_VERCEL_SPEED_INSIGHTS !== "0";

export const metadata: Metadata = {
  title: "CediCheck",
  description: "Professional IPTV credential validator with smart Base64 decoding — Xtream Codes + Stalker/MAG portal checker",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        {enableAnalytics ? <Analytics /> : null}
        {enableSpeedInsights ? <SpeedInsights /> : null}
      </body>
    </html>
  );
}
