export async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit & { timeoutMs?: number } = {}) {
  // Wrapper around fetch() that aborts the request after timeoutMs.
  // This keeps Vercel serverless functions from hanging on slow IPTV portals.
  const { timeoutMs = 20000, ...rest } = init;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    // Use no-store so we don't accidentally cache credential-bound responses.
    const res = await fetch(input, { ...rest, signal: controller.signal, cache: "no-store" });
    return res;
  } finally {
    clearTimeout(timeout);
  }
}

/** The server answered, but not with the data that was asked for. */
export class NotJsonError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotJsonError";
  }
}

/** Says in plain words what a server sent in place of data, without showing raw HTML. */
export function describeNotJson(text: string): string {
  const t = text.trim();
  if (!t) return "The server sent an empty answer.";
  if (/^<|<html[\s>]/i.test(t.slice(0, 500))) {
    // A web page: usually an error page from the server or from something in front of it.
    const title = (/<title[^>]*>([^<]{1,200})<\/title>/i.exec(t)?.[1] || "").replace(/\s+/g, " ").trim().slice(0, 80);
    return title
      ? `The server answered with a web page (“${title}”) instead of data. It may be down, or not an IPTV server.`
      : "The server answered with a web page instead of data. It may be down, or not an IPTV server.";
  }
  return `The server answered with text instead of data: “${t.replace(/\s+/g, " ").slice(0, 120)}”`;
}

export async function safeJson(res: Response): Promise<unknown> {
  // Some IPTV portals return HTML error pages while still responding with HTTP 200.
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new NotJsonError(describeNotJson(text));
  }
}
