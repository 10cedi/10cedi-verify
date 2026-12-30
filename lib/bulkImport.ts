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

/** A line that looked like a login but could not be used. */
export type Skipped = { line: number; text: string; reason: string };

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
  // The first lines that looked like a login and were left out, and how many there were in all.
  skipped: Skipped[];
  skippedTotal: number;
};

export type Batch =
  | { type: "xtream"; index: number; lines: string[] }
  | { type: "stalker"; index: number; portal: string; macs: string[] };

const SKIPPED_SHOWN = 100;

// Pairs of hex digits joined by : or -. Six pairs make a MAC; a longer run is a device ID, not a MAC.
const HEX_PAIRS_RE = /(?<![0-9A-Fa-f])[0-9A-Fa-f]{2}(?:[:-][0-9A-Fa-f]{2})+(?![0-9A-Fa-f])/g;
// Without separators only a MAG box address (00:1A:79…) is certain enough to pick out of a line.
const PLAIN_MAG_RE = /(?<![0-9A-Za-z])001A79[0-9A-Fa-f]{6}(?![0-9A-Za-z])/gi;
const PLAIN_LINE_RE = /^[0-9A-Fa-f]{12}$/;
// The word MAC ends in two hex digits, so "MAC:00:1A:…" would read as seven pairs.
const MAC_WORD_RE = /\bmac(?:\s*addr(?:ess)?)?(?=\s*[:=➤>-]*\s*[0-9A-Fa-f]{2}[:-])/gi;

const PORTAL_URL_RE = /https?:\/\/[^\s"'<>|,;]+/i;
// A bare portal token (no scheme): host[.host][:port][/path], as a whole line.
const BARE_PORTAL_RE = /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:\/\S*)?$/i;
const PORTAL_LABEL_RE = /^[^a-z0-9]*(?:portal|panel|server|host|url|dns)(?:\s+url)?\s*[:=➤>-]*\s*/i;

// Links that turn up in scan results and are never the portal: chat groups, paste sites, pictures, streams.
const NOT_PORTAL_HOSTS = /(?:^|\.)(?:t\.me|telegram\.(?:me|org)|discord\.(?:gg|com)|youtube\.com|youtu\.be|facebook\.com|instagram\.com|twitter\.com|x\.com|tiktok\.com|github\.com|paste\.sh|pastebin\.com|wa\.me|whatsapp\.com|bit\.ly)$/i;
const NOT_PORTAL_FILE = /\.(?:ts|m3u8?|mp4|mkv|png|jpe?g|gif|webp|svg)$/i;
// Words in front of a link that say it is something else, such as "Real URL" or "M3U".
const NOT_PORTAL_LABEL = /\b(?:real|m3u|epg|stream|playlist|logo|icon|image|telegram|channel|join|contact|credits?|by|vod|movie)\b/i;

const USER_LINE_RE = /^[^a-z0-9]*(?:user(?:\s*name)?|login)\s*[:=➤>]+\s*(\S+)$/i;
const PASS_LINE_RE = /^[^a-z0-9]*pass(?:word)?\s*[:=➤>]+\s*(\S+)$/i;

type XtreamParsed = { key: string; link: string };

function xtreamLogin(origin: string, username: string, password: string): XtreamParsed {
  // Origin only (scheme + host + non-default port); the type is always m3u_plus,
  // so a login's m3u and m3u_plus lines collapse to one identical entry.
  return {
    key: `${origin.toLowerCase()}|${username}|${password}`,
    link: `${origin}/get.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&type=m3u_plus`,
  };
}

/**
 * Every Xtream login link on a line. A link carries the username and password in its address.
 * `broken` is true when something on the line is plainly meant as a login link but cannot be read.
 */
function xtreamLinks(line: string): { found: XtreamParsed[]; broken: boolean } {
  const found: XtreamParsed[] = [];
  let broken = false;
  if (!/[?&]username=/i.test(line)) return { found, broken };

  // Quotes and angle brackets come from lists copied out of code or chat, never from the link itself.
  for (const word of line.split(/[\s"'<>]+/)) {
    if (!/[?&]username=/i.test(word)) continue;
    const start = word.search(/https?:\/\//i);
    // "host:8080/get.php?…" with the http:// left off is still a link.
    const bare = start < 0 && /^[a-z0-9.-]+(?::\d+)?\/[^?]*\?/i.test(word);
    if (start < 0 && !bare) {
      broken = true;
      continue;
    }
    const link = (bare ? `http://${word}` : word.slice(start)).replace(/[,;]+$/, "");
    try {
      const u = new URL(link);
      const username = (u.searchParams.get("username") || "").trim();
      const password = (u.searchParams.get("password") || "").trim();
      if (username && password) found.push(xtreamLogin(`${u.protocol}//${u.host}`, username, password));
      else broken = true;
    } catch {
      broken = true;
    }
  }
  return { found, broken };
}

/** The MAC addresses on a line, and the line with them taken out. */
function macsIn(line: string): { macs: string[]; rest: string } {
  const macs: string[] = [];
  let rest = line.replace(MAC_WORD_RE, " ");
  const take = (re: RegExp, accept: (m: string) => boolean) => {
    rest = rest.replace(re, (m) => {
      if (!accept(m)) return m;
      try {
        macs.push(normalizeMac(m));
        return " ";
      } catch {
        return m;
      }
    });
  };
  take(HEX_PAIRS_RE, (m) => m.split(/[:-]/).length === 6);
  take(PLAIN_MAG_RE, () => true);
  if (macs.length === 0 && PLAIN_LINE_RE.test(rest.trim())) {
    macs.push(normalizeMac(rest));
    rest = "";
  }
  return { macs, rest };
}

/** The portal address on a line, or null when the line has none or its link is something else. */
function portalIn(line: string, rest: string): string | null {
  const match = line.match(PORTAL_URL_RE);
  if (match) {
    if (NOT_PORTAL_LABEL.test(line.slice(0, match.index))) return null;
    try {
      const u = new URL(match[0]);
      if (NOT_PORTAL_HOSTS.test(u.hostname) || NOT_PORTAL_FILE.test(u.pathname)) return null;
      return normalizeStalkerUrl(match[0]);
    } catch {
      return null;
    }
  }
  // A bare domain with no scheme, e.g. "line.example.vip/c", alone or beside its MAC.
  const token = rest.replace(PORTAL_LABEL_RE, "").replace(/^[\s|,;:=➤>-]+|[\s|,;:=➤>-]+$/g, "");
  if (BARE_PORTAL_RE.test(token) && !NOT_PORTAL_HOSTS.test(token.split(/[:/]/)[0])) {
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
  const addXtream = (x: XtreamParsed) => {
    if (xtreamSeen.has(x.key)) xtreamDuplicates++;
    else {
      xtreamSeen.add(x.key);
      xtream.push(x.link);
    }
  };

  // Stalker: MACs go under the portal above them. Blank lines split the text into blocks, and a block that
  // starts with a MAC is read the other way round: each MAC goes under the portal below it.
  const groupOrder: string[] = [];
  const groups = new Map<string, Set<string>>();
  let currentPortal: string | null = null;
  let blockHasPortal = false;
  let blockMacFirst = false;
  type Waiting = { mac: string; line: number; text: string };
  let waiting: Waiting[] = [];
  let stalkerDuplicates = 0;
  const addMac = (portal: string, mac: string) => {
    let set = groups.get(portal);
    if (!set) {
      set = new Set<string>();
      groups.set(portal, set);
      groupOrder.push(portal);
    }
    if (set.has(mac)) stalkerDuplicates++;
    else set.add(mac);
  };

  // A server address, then "Username:" and "Password:" lines under it.
  let lastServer: string | null = null;
  let user: { name: string; line: number; text: string } | null = null;

  const skipped: Skipped[] = [];
  let skippedTotal = 0;
  const skip = (line: number, text: string, reason: string) => {
    skippedTotal++;
    if (skipped.length < SKIPPED_SHOWN) skipped.push({ line, text: text.length > 120 ? `${text.slice(0, 120)}…` : text, reason });
  };

  // MACs still waiting when a block ends go to the last portal seen. With no portal anywhere above, they cannot be checked.
  const endBlock = () => {
    for (const w of waiting) {
      if (currentPortal) addMac(currentPortal, w.mac);
      else skip(w.line, w.text, "No portal address for this MAC.");
    }
    waiting = [];
    blockHasPortal = false;
    blockMacFirst = false;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      endBlock();
      continue;
    }
    const n = i + 1;

    const links = xtreamLinks(line);
    if (links.found.length > 0 || links.broken) {
      links.found.forEach(addXtream);
      if (links.broken) skip(n, line, "This link has no username or no password.");
      continue;
    }

    const userMatch = USER_LINE_RE.exec(line);
    if (userMatch) {
      user = { name: userMatch[1], line: n, text: line };
      continue;
    }
    const passMatch = PASS_LINE_RE.exec(line);
    if (passMatch && user) {
      if (lastServer) addXtream(xtreamLogin(lastServer, user.name, passMatch[1]));
      else skip(user.line, `${user.text} / ${line}`, "No server address above this username and password.");
      user = null;
      continue;
    }
    // The password belongs on the line right under the username. Anything else there means it was some other "User" line.
    user = null;

    const { macs, rest } = macsIn(line);
    const portal = portalIn(line, rest);

    if (portal) {
      lastServer = new URL(portal).origin;
      if (macs.length > 0) {
        // Portal and MAC on one line belong together.
        for (const mac of macs) addMac(portal, mac);
      } else if (waiting.length > 0) {
        if (!blockHasPortal) blockMacFirst = true;
        for (const w of waiting) addMac(portal, w.mac);
        waiting = [];
      }
      currentPortal = portal;
      blockHasPortal = true;
      continue;
    }

    for (const mac of macs) {
      if (currentPortal && blockHasPortal && !blockMacFirst) addMac(currentPortal, mac);
      else waiting.push({ mac, line: n, text: line });
    }
    // Anything else (labels, counts, channel lists, scan headers) is ignored.
  }
  endBlock();

  const stalker: StalkerGroup[] = [];
  let stalkerMacTotal = 0;
  for (const portal of groupOrder) {
    const macs = [...(groups.get(portal) as Set<string>)];
    stalkerMacTotal += macs.length;
    stalker.push({ portal, macs });
  }

  skipped.sort((a, b) => a.line - b.line);
  return { xtream, stalker, xtreamDuplicates, stalkerDuplicates, stalkerMacTotal, skipped, skippedTotal };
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

/** Names one login, so its result can be found again after the list is edited or the page is reloaded. */
export function xtreamKey(link: string): string {
  return `x ${link}`;
}

export function stalkerKey(portal: string, mac: string): string {
  return `s ${portal} ${mac}`;
}
