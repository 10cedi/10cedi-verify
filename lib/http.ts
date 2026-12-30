import http from "node:http";
import https from "node:https";
import zlib from "node:zlib";
import type { Readable } from "node:stream";
import { assertPublicLiteral, checkedLookup, PrivateAddressError } from "@/lib/publicFetch";

const MAX_REDIRECTS = 5;

/** The most a server may send in one answer, unless the caller allows more. */
export const MAX_ANSWER_BYTES = 8 * 1024 * 1024;
/** For the two answers that are long on a big server: every channel of a portal, and every channel of a category. */
export const MAX_LIST_BYTES = 32 * 1024 * 1024;

/**
 * One time limit for a job that makes several requests. left(ms) gives ms, or what remains of the
 * limit when that is less, so the job as a whole ends on time whatever the server does.
 */
export type TimeBudget = { left: (ms: number) => number; spent: () => boolean };
export function timeBudget(totalMs: number): TimeBudget {
  const end = Date.now() + totalMs;
  return { left: (ms) => Math.max(1, Math.min(ms, end - Date.now())), spent: () => Date.now() >= end };
}

/** The server sent more than the caller was willing to read. */
export class AnswerTooLargeError extends Error {
  constructor() {
    super("The server's answer was too large to read.");
    this.name = "AnswerTooLargeError";
  }
}

type Answer = { status: number; headers: Headers; body: Buffer };

function timedOut(): Error {
  return new DOMException("The operation timed out.", "AbortError");
}

/**
 * One request, with no redirects followed. The connection goes only to an address that checkedLookup
 * has just judged, the whole answer has to arrive before the deadline, and reading stops at maxBytes
 * (counted after unpacking, so a small packed answer cannot swell into a huge one).
 */
function requestOnce(
  u: URL,
  init: { method: string; headers: Headers; body?: string },
  maxBytes: number,
  deadline: number
): Promise<Answer> {
  return new Promise<Answer>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (e: unknown, answer?: Answer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (answer) return resolve(answer);
      const known = e instanceof PrivateAddressError || e instanceof AnswerTooLargeError || (e instanceof Error && e.name === "AbortError");
      // The same shape that fetch() gives a network failure, so describeFetchError reads both alike.
      reject(known ? e : new TypeError("fetch failed", { cause: e }));
    };

    try {
      assertPublicLiteral(u.hostname);

      const headers: Record<string, string> = {};
      init.headers.forEach((value, name) => {
        headers[name] = value;
      });
      if (!("accept" in headers)) headers["accept"] = "*/*";
      headers["accept-encoding"] = "gzip, br";
      if (init.body !== undefined) headers["content-length"] = String(Buffer.byteLength(init.body));

      const isHttps = u.protocol === "https:";
      const req = (isHttps ? https : http).request({
        protocol: u.protocol,
        hostname: u.hostname.replace(/^\[|\]$/g, ""),
        port: u.port || (isHttps ? 443 : 80),
        path: `${u.pathname}${u.search}`,
        method: init.method,
        headers,
        lookup: checkedLookup as never,
        agent: false,
      });
      timer = setTimeout(() => req.destroy(timedOut()), Math.max(1, deadline - Date.now()));
      req.on("error", (e) => finish(e));
      req.on("response", (res) => {
        const status = res.statusCode || 0;
        const answerHeaders = new Headers();
        for (let i = 0; i + 1 < res.rawHeaders.length; i += 2) {
          try {
            answerHeaders.append(res.rawHeaders[i], res.rawHeaders[i + 1]);
          } catch {
            // a header the server wrote badly is left out
          }
        }
        // A redirect's own page is not read.
        if (status >= 300 && status < 400 && answerHeaders.get("location")) {
          finish(null, { status, headers: answerHeaders, body: Buffer.alloc(0) });
          req.destroy();
          return;
        }

        const packed = (answerHeaders.get("content-encoding") || "").trim().toLowerCase();
        // The flush settings read a packed answer that was cut short as far as it goes, as browsers and fetch() do.
        const lenient = { flush: zlib.constants.Z_SYNC_FLUSH, finishFlush: zlib.constants.Z_SYNC_FLUSH };
        const unpack =
          packed === "gzip" || packed === "x-gzip"
            ? zlib.createGunzip(lenient)
            : packed === "deflate"
              ? zlib.createInflate(lenient)
              : packed === "br"
                ? zlib.createBrotliDecompress({ flush: zlib.constants.BROTLI_OPERATION_FLUSH, finishFlush: zlib.constants.BROTLI_OPERATION_FLUSH })
                : null;
        let stream: Readable = res;
        if (unpack) {
          res.on("error", (e) => unpack.destroy(e));
          stream = res.pipe(unpack);
          answerHeaders.delete("content-encoding");
          answerHeaders.delete("content-length");
        }

        const chunks: Buffer[] = [];
        let size = 0;
        stream.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            finish(new AnswerTooLargeError());
            req.destroy();
            unpack?.destroy();
          } else {
            chunks.push(chunk);
          }
        });
        stream.on("error", (e) => {
          finish(e);
          req.destroy();
        });
        stream.on("end", () => finish(null, { status, headers: answerHeaders, body: Buffer.concat(chunks) }));
      });
      req.end(init.body);
    } catch (e: unknown) {
      finish(e);
    }
  });
}

/**
 * Asks an address that a visitor typed, and gives the answer back as fetch() would. It is not fetch():
 * - it refuses addresses on a private network, and connects only to the address it checked;
 * - timeoutMs covers the whole exchange, the answer's body included, so a server that sends slowly
 *   cannot hold a serverless function open;
 * - it stops reading at maxBytes, so an endless answer cannot fill the memory;
 * - redirects are followed one step at a time, so each address on the way is checked as well.
 *   With sameHost, a redirect to another host is refused.
 */
export async function fetchWithTimeout(
  input: string | URL,
  init: { method?: string; headers?: HeadersInit; body?: string; timeoutMs?: number; maxBytes?: number; sameHost?: boolean } = {}
): Promise<Response> {
  const { timeoutMs = 20000, maxBytes = MAX_ANSWER_BYTES, sameHost = false } = init;
  const deadline = Date.now() + timeoutMs;
  const method = (init.method || "GET").toUpperCase();

  let url = new URL(input);
  const firstHost = url.hostname;
  let sent = new Headers(init.headers);
  for (let hop = 0; ; hop++) {
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("That is not a web address.");
    if (Date.now() >= deadline) throw timedOut();
    const res = await requestOnce(url, { method, headers: sent, body: init.body }, maxBytes, deadline);

    const location = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!location) {
      if (res.status < 200 || res.status > 599) throw new TypeError("fetch failed", { cause: new Error(`Unusable HTTP status ${res.status}.`) });
      const empty = res.status === 204 || res.status === 205 || res.status === 304;
      return new Response(empty ? null : new Uint8Array(res.body), { status: res.status, headers: res.headers });
    }
    if (hop >= MAX_REDIRECTS) throw new Error("The server redirected too many times.");

    let next: URL;
    try {
      next = new URL(location, url);
    } catch {
      throw new Error("The server redirected to an address that is not valid.");
    }
    if (next.protocol !== "http:" && next.protocol !== "https:") throw new Error("The server redirected to an address that is not a web address.");
    if (sameHost && next.hostname !== firstHost) throw new Error("The server redirected to another website.");
    if (next.origin !== url.origin) {
      // A login's cookie and token belong to the server they were made for, as with a followed redirect.
      sent = new Headers(sent);
      sent.delete("authorization");
      sent.delete("cookie");
    }
    url = next;
  }
}

/**
 * Says in plain words why a server could not be reached. Node throws `TypeError: fetch failed` for every
 * network failure (name not found, connection refused, reset, TLS) and keeps the real reason on `error.cause`.
 * `status` is the HTTP status to answer with, when the failure has an obvious one.
 */
export function describeFetchError(e: unknown, server = "Xtream server"): { message: string; causeCode?: string; status?: number } {
  if (e instanceof PrivateAddressError) return { message: e.message, status: 400 };
  if (e instanceof AnswerTooLargeError) return { message: e.message, status: 502 };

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
