import { AI_BOTS, SEARCH_ENGINES } from "@/lib/bots";

export const dynamic = "force-static";

// robots.txt: the polite request. middleware.ts enforces it for bots that ignore this.
export function GET() {
  const lines = [
    "# CediCheck is a private tool. Nothing here is for search results, AI training or AI answers.",
    "",
    "# AI crawlers, assistants and agents: stay out.",
    ...AI_BOTS.map((name) => `User-agent: ${name}`),
    "Disallow: /",
    "",
    "# Search engines may fetch pages only so that they see the noindex instruction and never list the site.",
    ...SEARCH_ENGINES.map((name) => `User-agent: ${name}`),
    "Content-Signal: search=no, ai-input=no, ai-train=no",
    "Allow: /",
    "",
    "# Everyone else: stay out.",
    "User-agent: *",
    "Content-Signal: search=no, ai-input=no, ai-train=no",
    "Disallow: /",
    "",
  ];
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
