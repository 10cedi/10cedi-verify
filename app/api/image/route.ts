import { NextResponse } from "next/server";
import { fetchPublic, PublicFetchError, sniffImageType } from "@/lib/publicFetch";
import { isHumanVerified } from "@/lib/humanVerification";
import { createInMemoryRateLimiter, getClientIp } from "@/lib/rateLimit";

export const runtime = "nodejs";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

function requireClient(req: Request): Response | null {
  const v = req.headers.get("x-zonenew-client");
  let qp = "";
  try {
    qp = new URL(req.url).searchParams.get("client") || "";
  } catch {
    qp = "";
  }
  if (v !== "1" && qp !== "1") {
    return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403, headers: NO_STORE_HEADERS });
  }
  return null;
}

// A screen of channels asks for a few dozen logos at once.
const rateLimiter = createInMemoryRateLimiter(60_000, 120);

export async function GET(req: Request) {
  const requestId = crypto.randomUUID();
  try {
    const blocked = requireClient(req);
    if (blocked) return blocked;

    // Logos are only shown after a check, so the browser asking for one has the human check's pass.
    // Without this, anyone could have this server fetch pictures for them.
    if (!(await isHumanVerified(req, Date.now()))) {
      return NextResponse.json(
        { requestId, ok: false, error: "Human verification required.", code: "human_verification_required" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const ip = getClientIp(req);
    if (!rateLimiter.allow(ip)) {
      return NextResponse.json({ requestId, ok: false, error: "Too many requests." }, { status: 429, headers: NO_STORE_HEADERS });
    }

    // Simple image proxy for channel logos.
    // Reasons:
    // - many portals block hotlinking
    // - many portals return relative logo URLs
    // - some portals have inconsistent CORS headers
    // We restrict to http/https URLs on the public internet, pass on images only,
    // and let the browser cache successful responses.
    const { searchParams } = new URL(req.url);
    const target = (searchParams.get("url") || "").trim();
    if (!target) {
      return NextResponse.json({ requestId, ok: false, error: "Missing url." }, { status: 400, headers: NO_STORE_HEADERS });
    }
    if (target.length > 2048) {
      return NextResponse.json({ requestId, ok: false, error: "URL too large." }, { status: 413, headers: NO_STORE_HEADERS });
    }

    let u: URL;
    try {
      u = new URL(target);
    } catch {
      return NextResponse.json({ requestId, ok: false, error: "Invalid url." }, { status: 400, headers: NO_STORE_HEADERS });
    }

    if (u.protocol !== "http:" && u.protocol !== "https:") {
      return NextResponse.json({ requestId, ok: false, error: "Unsupported protocol." }, { status: 400, headers: NO_STORE_HEADERS });
    }

    // Only public addresses are fetched, and only real images are passed on. See lib/publicFetch.ts.
    const buf = await fetchPublic(u.toString(), {
      headers: {
        "User-Agent": "IPTVChecker/1.0",
        Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
      },
      maxBytes: MAX_IMAGE_BYTES,
      timeoutMs: 20000,
    });

    const contentType = sniffImageType(buf);
    if (!contentType) {
      return NextResponse.json({ requestId, ok: false, error: "Not an image." }, { status: 415, headers: NO_STORE_HEADERS });
    }

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        // If someone opens this address directly, the browser must treat it as a file from
        // nowhere: no scripts, no access to this site's saved data, no guessing at the type.
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch (e: unknown) {
    if (e instanceof PublicFetchError) {
      return NextResponse.json({ requestId, ok: false, error: e.message }, { status: e.status, headers: NO_STORE_HEADERS });
    }
    const msg =
      typeof e === "object" && e !== null && "name" in e && (e as { name?: unknown }).name === "AbortError"
        ? "Request timed out."
        : e instanceof Error
          ? e.message
          : "Unknown error.";
    return NextResponse.json({ requestId, ok: false, error: msg }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
