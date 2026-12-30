import { expiryTime, failReason, isStalkerResult, num, rowStatus } from "@/lib/results";
import type { BulkRowResult } from "@/lib/types";
import { normalizeMac, parseXtreamFromUrlLine } from "@/lib/validation";

/** What the CediCheck Mac app receives for one login. Described in docs/save-to-mac.md. */
export type SavedLogin = (
  | { type: "xtream"; server: string; username: string; password: string; loginLink: string }
  | { type: "stalker"; portalUrl: string; mac: string }
) & {
  status: "working" | "failed";
  /** Why it failed, as shown on the page. Null for a working login. */
  reason: string | null;
  /** YYYY-MM-DD in UTC, "never", or null when the server did not say. */
  expires: string | null;
  maxConnections: number | null;
  connectionsInUse: number | null;
  timezone: string | null;
};

function expires(t: number | null): string | null {
  if (t === null) return null;
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : "never";
}

/** Leaves out rows that were never checked: the ones still waiting, and lines that are not a login. */
export function savedLogins(rows: BulkRowResult[], portalUrl: string): SavedLogin[] {
  return rows.flatMap(({ input, result: r }): SavedLogin[] => {
    const status = rowStatus(r);
    if (status === "pending") return [];
    const checked = {
      status,
      reason: failReason(r) || null,
      expires: expires(expiryTime(r)),
      maxConnections: num(r.maxConnections),
      connectionsInUse: num(r.activeConnections),
      timezone: r.timezone && r.timezone !== "N/A" ? r.timezone : null,
    };
    try {
      if (isStalkerResult(r)) return [{ type: "stalker", portalUrl, mac: normalizeMac(input), ...checked }];
      const { url, username, password } = parseXtreamFromUrlLine(input);
      return [{ type: "xtream", server: url, username, password, loginLink: input, ...checked }];
    } catch {
      return [];
    }
  });
}

/** The logins travel inside the link, so they go straight to the app and never to a server. */
export function appLink(data: string): string {
  const binary = Array.from(new TextEncoder().encode(data), (b) => String.fromCharCode(b)).join("");
  return `cedicheck://save?data=${btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

// A plain binary type, so the browser keeps the .cedicheck ending that the app opens.
export function appFile(data: string): Blob {
  return new Blob([data], { type: "application/octet-stream" });
}
