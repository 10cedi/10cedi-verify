import type { BulkRowResult, CheckResult } from "@/lib/types";
import { normalizeMac, parseXtreamFromUrlLine } from "@/lib/validation";

export const PENDING = "Checking...";
const DAY = 86_400_000;

export type RowStatus = "working" | "failed" | "pending";
export type StatusFilter = "all" | "working" | "failed";
/** Days left, both ends included, as typed: an empty box means no limit. `undated` is for logins with no expiry date. */
export type UndatedFilter = "show" | "only" | "hide";
export type ExpiryFilter = { from: string; to: string; undated: UndatedFilter };
export const ANY_EXPIRY: ExpiryFilter = { from: "", to: "", undated: "show" };
export type SortKey = "input" | "status" | "expiry" | "maxConnections" | "timezone" | "portal" | "portalIp" | "channels";
export type SortState = { key: SortKey; dir: "asc" | "desc" } | null;

/** Expiry in unix ms, Infinity when the login never expires, null when the server did not say. */
export function expiryTime(r: CheckResult): number | null {
  if (typeof r.expiryTs === "number" && Number.isFinite(r.expiryTs)) return r.expiryTs;
  const s = (r.expiryDate || "").trim();
  if (s === "No Expiry") return Number.POSITIVE_INFINITY;
  if (!s || s === "N/A") return null;

  // Epoch seconds or milliseconds
  if (/^\d{9,13}$/.test(s)) return s.length >= 13 ? Number(s) : Number(s) * 1000;

  // YYYY-MM-DD, optionally with a time. Portals send UTC.
  const m = /^(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}(?::\d{2})?))?$/.exec(s);
  const t = m ? Date.parse(`${m[1]}T${m[2] || "00:00"}Z`) : Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

/** Calendar days from today to the expiry date. Negative once it has passed. */
export function daysLeft(r: CheckResult, now = new Date()): number | null {
  const t = expiryTime(r);
  if (t === null || t === Number.POSITIVE_INFINITY) return t;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor(t / DAY) - today / DAY;
}

export function daysText(days: number | null): string {
  if (days === null || days === Number.POSITIVE_INFINITY || days < 0) return "";
  if (days === 0) return "Today";
  return days === 1 ? "1 day" : `${days} days`;
}

export function expiryText(r: CheckResult): string {
  const t = expiryTime(r);
  if (t === Number.POSITIVE_INFINITY) return "No expiry";
  if (t === null) return r.expiryDate && r.expiryDate !== "N/A" ? r.expiryDate : "-";
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** A server can still answer for a login whose expiry date has passed, so that counts as failed. */
export function isExpired(r: CheckResult): boolean {
  const d = daysLeft(r);
  return r.ok && d !== null && d < 0;
}

export function rowStatus(r: CheckResult): RowStatus {
  if (r.ok) return isExpired(r) ? "failed" : "working";
  return r.error === PENDING ? "pending" : "failed";
}

export function failReason(r: CheckResult): string {
  if (rowStatus(r) !== "failed") return "";
  return isExpired(r) ? "Expired" : r.error || "Check failed.";
}

export function isStalkerResult(r: CheckResult): boolean {
  return r.portalIp !== undefined;
}

export function filterRows(rows: BulkRowResult[], status: StatusFilter, expiry: ExpiryFilter): BulkRowResult[] {
  return rows.filter(({ result }) => {
    const s = rowStatus(result);
    if (status !== "all" && s !== status) return false;
    const ranged = expiry.undated === "only" || expiry.from !== "" || expiry.to !== "";
    // Days left mean nothing for a login that does not work. A range leaves those out, unless they are what was asked for.
    if (s !== "working") return status === "failed" || !ranged;
    const d = daysLeft(result);
    if (d === null || !Number.isFinite(d)) return expiry.undated !== "hide";
    if (expiry.undated === "only") return false;
    return (expiry.from === "" || d >= Number(expiry.from)) && (expiry.to === "" || d <= Number(expiry.to));
  });
}

/** Names a row by its login, so a tick stays with the login when the list is sorted, filtered or added to. */
export function rowKey(row: BulkRowResult): string {
  return `${row.portal ?? ""}|${row.input}`;
}

/** The login in a row, ready to check, or null for a line that never was one. `portalUrl` is for rows without their own portal. */
export function rowLogin(row: BulkRowResult, portalUrl = ""): Record<string, string> | null {
  try {
    return isStalkerResult(row.result) ? { url: row.portal ?? portalUrl, mac: normalizeMac(row.input) } : { ...parseXtreamFromUrlLine(row.input) };
  } catch {
    return null;
  }
}

export function num(v: unknown): number | null {
  const s = String(v ?? "").trim();
  return s && Number.isFinite(Number(s)) ? Number(s) : null;
}

function ipNumber(v?: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec((v || "").trim());
  return m ? m.slice(1).reduce((n, p) => n * 256 + Number(p), 0) : null;
}

const STATUS_ORDER: Record<RowStatus, number> = { working: 0, failed: 1, pending: 2 };

function sortValue(row: BulkRowResult, key: SortKey): string | number | null {
  const r = row.result;
  switch (key) {
    case "input":
      return row.input.toLowerCase();
    case "status":
      return STATUS_ORDER[rowStatus(r)];
    case "expiry":
      return expiryTime(r);
    case "maxConnections":
      return num(r.maxConnections);
    case "timezone":
      return r.timezone && r.timezone !== "N/A" ? r.timezone.toLowerCase() : null;
    case "portal":
      return row.portal ? row.portal.toLowerCase() : null;
    case "portalIp":
      return ipNumber(r.portalIp);
    case "channels":
      return num(r.channels);
  }
}

/** Rows with no value for the sorted column stay last in both directions. Ties keep the pasted order. */
export function sortRows(rows: BulkRowResult[], sort: SortState): BulkRowResult[] {
  if (!sort) return rows;
  const dir = sort.dir === "asc" ? 1 : -1;
  return rows
    .map((row) => ({ row, v: sortValue(row, sort.key) }))
    .sort((a, b) => {
      if (a.v === b.v) return 0;
      if (a.v === null) return 1;
      if (b.v === null) return -1;
      return (a.v < b.v ? -1 : 1) * dir;
    })
    .map((x) => x.row);
}

type Cell = { text: string; number?: boolean };

const na = (v?: string) => (v && v !== "N/A" ? v : "");

function table(rows: BulkRowResult[], portalUrl: string): Cell[][] {
  const stalker = rows.some((r) => isStalkerResult(r.result));
  const head = [
    ...(stalker ? ["MAC address", "Portal URL"] : ["Login link", "Server", "Username", "Password"]),
    "Status",
    "Reason",
    "Expires",
    "Days left",
    "Max connections",
    ...(stalker ? [] : ["Connections in use"]),
    "Real URL",
    "Port",
    "Timezone",
    ...(stalker ? ["Portal IP", "Channels"] : []),
  ].map((text) => ({ text }));

  const body = rows.map(({ input, portal, result: r }): Cell[] => {
    let login = { url: "", username: "", password: "" };
    if (!stalker) {
      try {
        login = parseXtreamFromUrlLine(input);
      } catch {
        // an invalid line still gets its link and reason
      }
    }
    const status = rowStatus(r);
    const t = expiryTime(r);
    const days = daysLeft(r);
    return [
      { text: input },
      ...(stalker ? [{ text: portal ?? portalUrl }] : [{ text: login.url }, { text: login.username }, { text: login.password }]),
      { text: status === "working" ? "Working" : status === "failed" ? "Failed" : "Not checked" },
      { text: failReason(r) },
      { text: t !== null && Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : t === null ? na(r.expiryDate) : "No expiry" },
      { text: days !== null && Number.isFinite(days) ? String(days) : "", number: true },
      { text: na(r.maxConnections), number: true },
      ...(stalker ? [] : [{ text: na(r.activeConnections), number: true }]),
      { text: na(r.realUrl) },
      { text: na(r.port), number: true },
      { text: na(r.timezone) },
      ...(stalker ? [{ text: na(r.portalIp) }, { text: na(r.channels), number: true }] : []),
    ];
  });
  return [head, ...body];
}

// Some of this text comes from the servers being checked. Without the apostrophe,
// a spreadsheet would run a value that starts with one of these as a formula.
// A spreadsheet takes quotes off a pasted value first, so quotes in front do not hide one.
function safe(c: Cell): string {
  const s = c.text.replace(/[\t\r\n]+/g, " ").trim();
  const isNumber = c.number && /^-?\d+$/.test(s);
  return !isNumber && /^["'\s]*[=+\-@]/.test(s) ? `'${s}` : s;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** The same table twice: tabs for Google Sheets and plain text, HTML so Excel keeps long numeric passwords as text. */
export function resultsForClipboard(rows: BulkRowResult[], portalUrl = ""): { text: string; html: string } {
  const cells = table(rows, portalUrl);
  return {
    text: cells.map((r) => r.map(safe).join("\t")).join("\n"),
    html: `<table>${cells
      .map((r) => `<tr>${r.map((c) => `<td${c.number ? "" : ` style='mso-number-format:"\\@"'`}>${esc(safe(c))}</td>`).join("")}</tr>`)
      .join("")}</table>`,
  };
}

export async function copyRows(rows: BulkRowResult[], portalUrl = ""): Promise<void> {
  const { text, html } = resultsForClipboard(rows, portalUrl);
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/plain": new Blob([text], { type: "text/plain" }),
          "text/html": new Blob([html], { type: "text/html" }),
        }),
      ]);
      return;
    } catch {
      // fall back to plain text
    }
  }
  await navigator.clipboard.writeText(text);
}
