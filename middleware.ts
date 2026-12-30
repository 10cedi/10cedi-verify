import { NextResponse, type NextRequest } from "next/server";
import { isBlockedAgent } from "@/lib/bots";

// Turns away AI bots and scraping tools before they reach any page or check.
// robots.txt asks them to stay away; this is for the ones that come anyway.
// A bot that pretends to be a normal browser gets past this. The human check still stops it checking logins.
export function middleware(req: NextRequest) {
  if (!isBlockedAgent(req.headers.get("user-agent"))) return NextResponse.next();
  return new NextResponse("Automated access is not allowed.\n", {
    status: 403,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet, noimageindex, noai, noimageai",
    },
  });
}

export const config = {
  // Everything except robots.txt (bots must be able to read it), the site's own static files and Vercel's own paths.
  matcher: ["/((?!robots\\.txt$|_next/static/|_next/image|_vercel/|favicon\\.ico$).*)"],
};
