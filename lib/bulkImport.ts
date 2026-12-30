import { normalizeMac, normalizeStalkerUrl } from "./validation";

// Bulk import: turn a pasted blob of already-decoded logins (Xtream links and
// Stalker portals/MACs, in several messy formats, possibly mixed) into
// ready-to-check batches of 50. It only parses, dedupes and batches — it never
// decodes Base64, follows paste.sh links, or checks anything.

export const BATCH_SIZE = 50;

// No hard cap on input: parsing runs in the browser. This only triggers a
// non-blocking heads-up for an unusually large paste.
export const LARGE_PASTE_LINES = 20000;

export type StalkerGroup = { portal: string; macs: string[] };

export type ParsedBulk = {
  // Deduped Xtream login links, one per account, in m3u_plus form.
  xtream: string[];
  // Stalker MACs grouped by portal (first-seen order), deduped within each portal.
  stalker: StalkerGroup[];
  // How many duplicate Xtream logins were dropped.
  xtreamDuplicates: number;
  // How many duplicate Stalker MACs were dropped (within their portal).
  stalkerDuplicates: number;
  // Total unique Stalker MACs across all portals.
  stalkerMacTotal: number;
};

export type Batch =
  | { type: "xtream"; index: number; lines: string[] }
  | { type: "stalker"; index: number; portal: string; macs: string[] };

const MAC_RE = /([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}/;
const URL_RE = /https?:\/\/\S+/i;
// A bare portal token (no scheme): host[.host][:port][/path], as a whole line.
const BARE_PORTAL_RE = /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:\/\S*)?$/i;

type XtreamParsed = { key: string; link: string };

function parseXtreamLink(line: string): XtreamParsed | null {
  // An Xtream login link carries username and password as query params.
  if (!/[?&]username=/i.test(line) || !/[?&]password=/i.test(line)) return null;
  const match = line.match(URL_RE);
  if (!match) return null;

  let u: URL;
  try {
    u = new URL(match[0]);
  } catch {
    return null;
  }

  const username = (u.searchParams.get("username") || "").trim();
  const password = (u.searchParams.get("password") || "").trim();
  if (!username || !password) return null;

  // Origin only (scheme + host + non-default port); the type is always m3u_plus,
  // so a login's m3u and m3u_plus lines collapse to one identical entry.
  const origin = `${u.protocol}//${u.host}`;
  const key = `${origin.toLowerCase()}|${username}|${password}`;
  const link = `${origin}/get.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&type=m3u_plus`;
  return { key, link };
}

function portalFromLine(line: string): string | null {
  const match = line.match(URL_RE);
  if (match) {
    try {
      return normalizeStalkerUrl(match[0]);
    } catch {
      return null;
    }
  }
  // Allow a bare domain on its own line (no scheme), e.g. "line.example.vip/c".
  const token = line.trim();
  if (BARE_PORTAL_RE.test(token)) {
    try {
      return normalizeStalkerUrl(token);
    } catch {
      return null;
    }
  }
  return null;
}

export function parseBulk(text: string): ParsedBulk {
  const lines = (text || "").split(/\r?\n/);

  // Xtream: dedupe by origin + username + password (type ignored).
  const xtreamSeen = new Set<string>();
  const xtream: string[] = [];
  let xtreamDuplicates = 0;

  // Stalker: group MACs under the most recent portal seen above them.
  const groupOrder: string[] = [];
  const groups = new Map<string, Set<string>>();
  let currentPortal: string | null = null;
  let stalkerDuplicates = 0;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    const xt = parseXtreamLink(line);
    if (xt) {
      if (xtreamSeen.has(xt.key)) {
        xtreamDuplicates++;
      } else {
        xtreamSeen.add(xt.key);
        xtream.push(xt.link);
      }
      continue;
    }

    const macMatch = line.match(MAC_RE);
    if (macMatch) {
      if (!currentPortal) continue; // a MAC with no portal above it can't be batched
      let mac: string;
      try {
        mac = normalizeMac(macMatch[0]);
      } catch {
        continue;
      }
      const set = groups.get(currentPortal);
      if (!set) continue;
      if (set.has(mac)) stalkerDuplicates++;
      else set.add(mac);
      continue;
    }

    const portal = portalFromLine(line);
    if (portal) {
      currentPortal = portal;
      if (!groups.has(portal)) {
        groups.set(portal, new Set<string>());
        groupOrder.push(portal);
      }
      continue;
    }
    // Anything else (labels, counts, channel lists, scan headers) is ignored.
  }

  const stalker: StalkerGroup[] = [];
  let stalkerMacTotal = 0;
  for (const portal of groupOrder) {
    const macs = [...(groups.get(portal) as Set<string>)];
    if (macs.length === 0) continue; // a portal with no MACs is nothing to check
    stalkerMacTotal += macs.length;
    stalker.push({ portal, macs });
  }

  return { xtream, stalker, xtreamDuplicates, stalkerDuplicates, stalkerMacTotal };
}

export function makeBatches(parsed: ParsedBulk): Batch[] {
  const batches: Batch[] = [];

  let xi = 0;
  for (let i = 0; i < parsed.xtream.length; i += BATCH_SIZE) {
    batches.push({ type: "xtream", index: ++xi, lines: parsed.xtream.slice(i, i + BATCH_SIZE) });
  }

  // A Stalker batch is one portal plus up to 50 of its MACs; a portal with more
  // than 50 MACs splits across batches. Portals never share a batch, because the
  // checker runs one portal at a time.
  let si = 0;
  for (const group of parsed.stalker) {
    for (let i = 0; i < group.macs.length; i += BATCH_SIZE) {
      batches.push({ type: "stalker", index: ++si, portal: group.portal, macs: group.macs.slice(i, i + BATCH_SIZE) });
    }
  }

  return batches;
}

export function batchToText(batch: Batch): string {
  if (batch.type === "xtream") return batch.lines.join("\n");
  return `${batch.portal}\n${batch.macs.join("\n")}`;
}
