import { NextResponse } from "next/server";
import { fetchWithTimeout, safeJson } from "@/lib/http";
import { normalizeUrl, parsePortFromOrigin } from "@/lib/validation";
import {
  createInMemoryRateLimiter,
  getClientIp,
  RATE_MAX_CHECK_PER_WINDOW,
  RATE_WINDOW_MS,
} from "@/lib/rateLimit";
import { isHumanVerified } from "@/lib/humanVerification";

export const maxDuration = 30;

const rateLimiter = createInMemoryRateLimiter(
  RATE_WINDOW_MS,
  RATE_MAX_CHECK_PER_WINDOW,
);

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

type JsonRecord = Record<string, unknown>;

function requireClient(req: Request): Response | null {
  const v = req.headers.get("x-zonenew-client");
  if (v !== "1") {
    return NextResponse.json(
      { ok: false, error: "Forbidden." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }
  return null;
}

function asObj(v: unknown): JsonRecord {
  return typeof v === "object" && v !== null ? (v as JsonRecord) : {};
}

function formatExpiry(exp: unknown): string {
  const v =
    typeof exp === "string" || typeof exp === "number"
      ? String(exp).trim()
      : "";
  if (!v) return "No Expiry";
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return "No Expiry";
  const d = new Date(n * 1000);
  if (Number.isNaN(d.getTime())) return "No Expiry";
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

async function readJsonBody(req: Request): Promise<JsonRecord> {
  try {
    const body = await req.json();
    return typeof body === "object" && body !== null
      ? (body as JsonRecord)
      : {};
  } catch {
    throw new Error("Invalid JSON body.");
  }
}

function parseXtreamFromUrl(
  rawUrl: string,
  bodyUsername: string,
  bodyPassword: string,
): { baseUrl: string; username: string; password: string } {
  const trimmed = rawUrl.trim();
  let username = (bodyUsername ?? "").trim();
  let password = (bodyPassword ?? "").trim();

  try {
    const u = new URL(trimmed);
    const path = u.pathname.toLowerCase();

    if (!username) {
      const qUser = u.searchParams.get("username");
      if (qUser) username = qUser.trim();
    }
    if (!password) {
      const qPass = u.searchParams.get("password");
      if (qPass) password = qPass.trim();
    }

    const base = `${u.protocol}//${u.host}`;

    if (path === "/get.php" || path === "/player_api.php") {
      return {
        baseUrl: normalizeUrl(base),
        username,
        password,
      };
    }

    return {
      baseUrl: normalizeUrl(base),
      username,
      password,
    };
  } catch {
    return {
      baseUrl: normalizeUrl(trimmed),
      username,
      password,
    };
  }
}

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();

  try {
    const blocked = requireClient(req);
    if (blocked) return blocked;

    if (!(await isHumanVerified(req, Date.now()))) {
      return NextResponse.json(
        {
          requestId,
          ok: false,
          error: "Human verification required.",
          code: "human_verification_required",
        },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }

    const ip = getClientIp(req);
    if (!rateLimiter.allow(ip)) {
      return NextResponse.json(
        { requestId, ok: false, error: "Too many requests." },
        { status: 429, headers: NO_STORE_HEADERS },
      );
    }

    const ct = (req.headers.get("content-type") || "").toLowerCase();
    if (!ct.includes("application/json")) {
      return NextResponse.json(
        { requestId, ok: false, error: "Unsupported content type." },
        { status: 415, headers: NO_STORE_HEADERS },
      );
    }

    const body = await readJsonBody(req);
    const rawUrl =
      typeof body["url"] === "string"
        ? String(body["url"])
        : String(body["url"] ?? "");
    const rawUser =
      typeof body["username"] === "string"
        ? String(body["username"])
        : String(body["username"] ?? "");
    const rawPass =
      typeof body["password"] === "string"
        ? String(body["password"])
        : String(body["password"] ?? "");

    if (rawUrl.length > 2048 || rawUser.length > 256 || rawPass.length > 256) {
      return NextResponse.json(
        { requestId, ok: false, error: "Input too large." },
        { status: 413, headers: NO_STORE_HEADERS },
      );
    }

    const parsed = parseXtreamFromUrl(rawUrl, rawUser, rawPass);
    let { baseUrl, username, password } = parsed;

    if (!username) {
      return NextResponse.json(
        { requestId, ok: false, error: "Username is required." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    if (!password) {
      return NextResponse.json(
        { requestId, ok: false, error: "Password is required." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const qs = new URLSearchParams({
      username,
      password,
    });

    const apiUrl = `${baseUrl.replace(/\/+$/, "")}/player_api.php?${qs.toString()}`;

    const res = await fetchWithTimeout(apiUrl, {
      method: "GET",
      headers: {
        "User-Agent": "IPTVChecker/1.0",
      },
      timeoutMs: 20000,
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          requestId,
          ok: false,
          error:
            res.status === 404
              ? "Xtream endpoint not found (HTTP 404). This server may not expose player_api.php, or the URL is wrong."
              : `Xtream server error (HTTP ${res.status}). Check URL and credentials.`,
        },
        { status: 502, headers: NO_STORE_HEADERS },
      );
    }

    const json = await safeJson(res);
    const jsonObj = asObj(json);
    const userInfo = asObj(jsonObj["user_info"]);
    const serverInfo = asObj(jsonObj["server_info"]);

    if (Object.keys(userInfo).length === 0) {
      const msg =
        typeof jsonObj["message"] === "string"
          ? String(jsonObj["message"])
          : "Invalid credentials or unsupported server.";
      return NextResponse.json(
        { requestId, ok: false, error: msg },
        { status: 401, headers: NO_STORE_HEADERS },
      );
    }

    const expiryDate = formatExpiry(userInfo["exp_date"]);
    const maxConnections = String(userInfo["max_connections"] ?? "N/A");
    const activeConnections = String(userInfo["active_cons"] ?? "N/A");

    const serverUrl = String(serverInfo["url"] ?? "").trim();
    const serverPort = String(serverInfo["port"] ?? "").trim();
    const timezone = String(serverInfo["timezone"] ?? "N/A");

    const realUrl = serverUrl
      ? serverUrl
      : baseUrl.replace(/^https?:\/\//i, "");
    const port = serverPort || parsePortFromOrigin(baseUrl);

    return NextResponse.json(
      {
        requestId,
        ok: true,
        expiryDate,
        maxConnections,
        activeConnections,
        realUrl,
        port,
        timezone,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (e: unknown) {
    const msg =
      typeof e === "object" && e !== null && "name" in e && (e as { name?: unknown }).name === "AbortError"
        ? "Request timed out. Try again."
        : e instanceof Error
        ? e.message
        : "Unknown error.";
    return NextResponse.json(
      { requestId, ok: false, error: msg },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
