import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";

// Fetching a web address that a visitor chose is only safe when the address is on the public internet.
// Everything here exists so that the image route cannot be pointed at this server's own network.

export class PublicFetchError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "PublicFetchError";
    this.status = status;
  }
}

function isPrivateIpv4Parts(a: number, b: number, c: number): boolean {
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
  if (a === 169 && b === 254) return true; // link-local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && c === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true; // multicast and reserved
  return false;
}

function parseIpv4(ip: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const parts = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  return parts.some((p) => p > 255) ? null : parts;
}

function expandIpv6(input: string): number[] | null {
  let ip = input.split("%")[0];
  const lastColon = ip.lastIndexOf(":");
  const tail = ip.slice(lastColon + 1);
  if (tail.includes(".")) {
    const v4 = parseIpv4(tail);
    if (!v4) return null;
    ip = `${ip.slice(0, lastColon + 1)}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = ip.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...rest].map((g) =>
    /^[0-9a-f]{1,4}$/i.test(g) ? parseInt(g, 16) : NaN
  );
  return groups.length === 8 && groups.every((g) => Number.isFinite(g)) ? groups : null;
}

/** True for loopback, private, link-local and other addresses that are not on the public internet. */
export function isPrivateAddress(address: string): boolean {
  const ip = address.trim().replace(/^\[|\]$/g, "");
  const v4 = parseIpv4(ip);
  if (v4) return isPrivateIpv4Parts(v4[0], v4[1], v4[2]);

  const g = expandIpv6(ip);
  if (!g) return true; // not an address we understand, so not one we connect to
  const embedded = () => isPrivateIpv4Parts(g[6] >> 8, g[6] & 0xff, g[7] >> 8);
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0 || g[5] === 0xffff)) {
    // ::, ::1, IPv4-compatible and IPv4-mapped addresses
    return g[5] === 0 && g[6] === 0 ? true : embedded();
  }
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return embedded(); // NAT64
  if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) return true; // NAT64 for a local network
  if (g.slice(0, 4).every((x) => x === 0) && g[4] === 0xffff && g[5] === 0) return embedded(); // IPv4-translated
  if (g[0] === 0x2002) return isPrivateIpv4Parts(g[1] >> 8, g[1] & 0xff, g[2] >> 8); // 6to4 wraps an IPv4 address
  if (g[0] === 0x2001 && g[1] === 0) return true; // Teredo tunnels to an IPv4 address
  if ((g[0] & 0xfe00) === 0xfc00) return true; // unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true; // link-local
  if ((g[0] & 0xff00) === 0xff00) return true; // multicast
  return false;
}

/** Thrown when a login check is pointed at this server's own network instead of the internet. */
export class PrivateAddressError extends Error {
  constructor() {
    super("That address is on a private network, so it was not checked.");
    this.name = "PrivateAddressError";
  }
}

/**
 * Host names that may be checked although they are private, separated by commas. Empty on the live site.
 * The browser tests name their fake server here, and someone running their own copy can name a server at home.
 */
function allowedPrivateHosts(): string[] {
  return (process.env.CHECK_ALLOW_PRIVATE_HOSTS || "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

/** True when the host is named in CHECK_ALLOW_PRIVATE_HOSTS. */
function isAllowedPrivateHost(host: string): boolean {
  return Boolean(host) && allowedPrivateHosts().includes(host);
}

/**
 * Refuses an address written as numbers, or the name "localhost", when it is on a private network.
 * Other names are judged by checkedLookup at the moment of connecting.
 */
export function assertPublicLiteral(hostname: string): void {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (isAllowedPrivateHost(host)) return;
  if (!host || host === "localhost" || host.endsWith(".localhost")) throw new PrivateAddressError();
  if (isIP(host) && isPrivateAddress(host)) throw new PrivateAddressError();
}

type LookupDone = (err: Error | null, address?: string | { address: string; family: number }[], family?: number) => void;

/**
 * Stands in for Node's own name lookup when a login check connects. The connection can only go to an
 * address handed over here, and every address is checked first, so there is no second lookup that a
 * server could answer differently. A name that cannot be found fails here too, in the usual words.
 */
export function checkedLookup(hostname: string, options: unknown, done?: LookupDone): void {
  const callback = (typeof options === "function" ? options : done) as LookupDone;
  const wantsAll = typeof options === "object" && options !== null && (options as { all?: boolean }).all === true;
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  lookup(host, { all: true }).then(
    (found) => {
      if (!found.length) return callback(Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: "ENOTFOUND" }));
      // One private answer is enough to refuse, as for images.
      if (!isAllowedPrivateHost(host) && found.some((a) => isPrivateAddress(a.address))) return callback(new PrivateAddressError());
      if (wantsAll) callback(null, found);
      else callback(null, found[0].address, found[0].family);
    },
    (e: unknown) => callback(e instanceof Error ? e : new Error("Lookup failed."))
  );
}

async function resolvePublicAddress(hostname: string): Promise<{ address: string; family: number }> {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost")) throw new PublicFetchError("Blocked host.", 400);

  const literal = isIP(host);
  const found = literal
    ? [{ address: host, family: literal }]
    : await lookup(host, { all: true }).catch(() => {
        throw new PublicFetchError("Host not found.", 502);
      });
  if (!found.length) throw new PublicFetchError("Host not found.", 502);
  // One private answer is enough to refuse: a name that points at both a public and a private address is not trusted.
  if (found.some((a) => isPrivateAddress(a.address))) throw new PublicFetchError("Blocked host.", 400);
  return found[0];
}

type Hop = { status: number; location: string; body: Buffer };

function requestOnce(u: URL, headers: Record<string, string>, maxBytes: number, deadline: number): Promise<Hop> {
  return new Promise<Hop>((resolve, reject) => {
    resolvePublicAddress(u.hostname).then(({ address, family }) => {
      const isHttps = u.protocol === "https:";
      const hostname = u.hostname.replace(/^\[|\]$/g, "");
      // Connect to the address that was just checked, not to the name, so a second DNS answer cannot swap it.
      const req = (isHttps ? https : http).request({
        host: address,
        family,
        port: u.port || (isHttps ? 443 : 80),
        path: `${u.pathname}${u.search}`,
        method: "GET",
        headers: { ...headers, Host: u.host },
        ...(isHttps && !isIP(hostname) ? { servername: hostname } : {}),
        agent: false,
      });
      const timer = setTimeout(() => req.destroy(new PublicFetchError("Request timed out.", 504)), Math.max(1, deadline - Date.now()));
      const fail = (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof PublicFetchError ? e : new PublicFetchError("Fetch failed.", 502));
      };
      req.on("error", fail);
      req.on("response", (res) => {
        const status = res.statusCode || 0;
        const location = typeof res.headers.location === "string" ? res.headers.location : "";
        if (status < 200 || status >= 300) {
          clearTimeout(timer);
          res.resume();
          req.destroy();
          resolve({ status, location, body: Buffer.alloc(0) });
          return;
        }
        if (Number(res.headers["content-length"] || 0) > maxBytes) {
          req.destroy(new PublicFetchError("File too large.", 413));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) req.destroy(new PublicFetchError("File too large.", 413));
          else chunks.push(chunk);
        });
        res.on("error", fail);
        res.on("end", () => {
          clearTimeout(timer);
          resolve({ status, location, body: Buffer.concat(chunks) });
        });
      });
      req.end();
    }, reject);
  });
}

/**
 * GET a file from the public internet. Every address on the way, redirects included, is checked
 * before it is contacted, and the download stops once it passes maxBytes.
 */
export async function fetchPublic(
  target: string,
  opts: { headers?: Record<string, string>; maxBytes: number; timeoutMs: number; maxRedirects?: number }
): Promise<Buffer> {
  const deadline = Date.now() + opts.timeoutMs;
  let current = target;
  for (let hop = 0; hop <= (opts.maxRedirects ?? 3); hop++) {
    let u: URL;
    try {
      u = new URL(current);
    } catch {
      throw new PublicFetchError("Invalid url.", 400);
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") throw new PublicFetchError("Unsupported protocol.", 400);

    const res = await requestOnce(u, opts.headers || {}, opts.maxBytes, deadline);
    if (res.status >= 300 && res.status < 400 && res.location) {
      try {
        current = new URL(res.location, u).toString();
      } catch {
        throw new PublicFetchError("Invalid redirect.", 502);
      }
      continue;
    }
    if (res.status < 200 || res.status >= 300) throw new PublicFetchError(`Image fetch failed (HTTP ${res.status}).`, 502);
    return res.body;
  }
  throw new PublicFetchError("Too many redirects.", 502);
}

/**
 * Work out what kind of image a file is from its first bytes. The sending server's own label is
 * ignored: IPTV servers often get it wrong, and trusting it would let any web page pass as an image.
 */
export function sniffImageType(b: Uint8Array): string | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((v, k) => b[i + k] === v);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (at(4, 0x66, 0x74, 0x79, 0x70) && (at(8, 0x61, 0x76, 0x69, 0x66) || at(8, 0x61, 0x76, 0x69, 0x73))) return "image/avif";
  if (at(0, 0x00, 0x00, 0x01, 0x00)) return "image/x-icon";
  if (at(0, 0x42, 0x4d)) return "image/bmp";

  const head = Buffer.from(b.subarray(0, 2048)).toString("utf8").replace(/^\uFEFF/, "").trimStart();
  if (/^<svg[\s>]/i.test(head)) return "image/svg+xml";
  if (/^<(\?xml|!--|!doctype\s+svg)/i.test(head) && /<svg[\s>]/i.test(head) && !/<html[\s>]/i.test(head)) return "image/svg+xml";
  return null;
}
