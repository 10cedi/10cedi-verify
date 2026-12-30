import { assertPublicHost, PrivateAddressError } from "@/lib/publicFetch";

const MAX_REDIRECTS = 5;

/**
 * fetch() for an address that a visitor typed. It gives up after timeoutMs, so a slow IPTV portal
 * cannot hold a serverless function open, and it refuses addresses on a private network.
 * Redirects are followed one step at a time, so each address on the way is checked as well.
 */
export async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit & { timeoutMs?: number } = {}) {
  const { timeoutMs = 20000, headers, ...rest } = init;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    let sent = new Headers(headers);
    for (let hop = 0; ; hop++) {
      await assertPublicHost(url.hostname);
      // Use no-store so we don't accidentally cache credential-bound responses.
      const res = await fetch(url, { ...rest, headers: sent, redirect: "manual", signal: controller.signal, cache: "no-store" });
      const location = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (!location) return res;
      if (hop >= MAX_REDIRECTS) throw new Error("The server redirected too many times.");
      await res.body?.cancel().catch(() => {});

      let next: URL;
      try {
        next = new URL(location, url);
      } catch {
        throw new Error("The server redirected to an address that is not valid.");
      }
      if (next.protocol !== "http:" && next.protocol !== "https:") throw new Error("The server redirected to an address that is not a web address.");
      if (next.origin !== url.origin) {
        // A login's cookie and token belong to the server they were made for, as with a followed redirect.
        sent = new Headers(sent);
        sent.delete("authorization");
        sent.delete("cookie");
      }
      url = next;
    }
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Says in plain words why a server could not be reached. Node throws `TypeError: fetch failed` for every
 * network failure (name not found, connection refused, reset, TLS) and keeps the real reason on `error.cause`.
 * `status` is the HTTP status to answer with, when the failure has an obvious one.
 */
export function describeFetchError(e: unknown, server = "Xtream server"): { message: string; causeCode?: string; status?: number } {
  if (e instanceof PrivateAddressError) return { message: e.message, status: 400 };

  const isAbort = typeof e === "object" && e !== null && "name" in e && (e as { name?: unknown }).name === "AbortError";
  if (isAbort) return { message: "Request timed out. Try again.", status: 502 };

  const cause = typeof e === "object" && e !== null && "cause" in e ? (e as { cause?: unknown }).cause : undefined;
  const causeCode = typeof cause === "object" && cause !== null && "code" in cause ? String((cause as { code?: unknown }).code) : undefined;
  if (causeCode) return { message: `Network error contacting ${server} (${causeCode}).`, causeCode, status: 502 };

  const causeMessage = cause instanceof Error ? cause.message : typeof cause === "string" ? cause : undefined;
  if (causeMessage) return { message: `Network error contacting ${server}: ${causeMessage}`, status: 502 };

  return { message: e instanceof Error ? e.message : "Unknown error." };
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
