// Reads the Base64 codes out of a paste that may hold several of them, with other words around them.
// Used by the Base64 tab when more than one word is pasted. A single code keeps its older, more forgiving reading.

export type ReadCode = { code: string; decoded: string; urls: string[] };

export type ReadCodes = {
  /** One entry per different code, in the order they were pasted. */
  codes: ReadCode[];
  /** Codes that came up more than once and were left out. */
  repeats: number;
  /** Lines with words on them that held no code. */
  skipped: number;
};

/** A word that could be Base64 from end to end. Twelve characters is the shortest that is taken for a code. */
const BARE = /^[A-Za-z0-9+/_-]{12,}={0,2}$/;
const RUNS = /[A-Za-z0-9+/_-]{12,}={0,2}/g;
/** How every code for a link starts: "http" in Base64. */
const LINK_START = "aHR0";

export function extractUrls(text: string): string[] {
  return text.match(/https?:\/\/[^\s<>"{}|\\^`\[\]]+/gi) || [];
}

/** The text inside a code, or null when it is not Base64 or does not hold readable text. */
function textOf(code: string): string | null {
  const plain = code.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  if (plain.length % 4 === 1) return null;
  try {
    const binary = atob(plain + "=".repeat((4 - (plain.length % 4)) % 4));
    const text = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
    // Ordinary words read as Base64 come out as control characters and broken letters. Real codes hold text.
    return text.trim() && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ufffd]/.test(text) ? text : null;
  } catch {
    return null;
  }
}

function isOneLink(text: string | null): boolean {
  return !!text && /^https?:\/\/\S+$/i.test(text.trim());
}

/** Reads one run of Base64 characters. Words stuck to the front of a link's code are cut off. */
function readRun(run: string): ReadCode | null {
  let text = textOf(run);
  let code = run;
  const at = run.indexOf(LINK_START);
  if (text === null && at > 0) {
    code = run.slice(at);
    text = textOf(code);
  }
  return text === null ? null : { code, decoded: text, urls: extractUrls(text) };
}

/**
 * Whether the next line is the rest of a code that was broken over two lines, and not a code of its own.
 * It is when either half cannot be read alone, or when the first half is a link and the two together are still one link.
 */
function continues(soFar: string, next: string): boolean {
  if (soFar.endsWith("=") || next.startsWith(LINK_START)) return false;
  const whole = textOf(soFar + next);
  if (whole === null) return false;
  const first = textOf(soFar);
  if (first === null || textOf(next) === null) return true;
  return isOneLink(first) && isOneLink(whole);
}

export function readCodes(input: string): ReadCodes {
  const lines = input.split(/\r?\n/).map((l) => l.trim());
  const found: ReadCode[] = [];
  let skipped = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;

    if (BARE.test(line)) {
      // A code alone on its line. Lines right under it may be the rest of it.
      let code = line;
      while (i + 1 < lines.length && BARE.test(lines[i + 1]) && continues(code, lines[i + 1])) code += lines[++i];
      const read = readRun(code);
      if (read) found.push(read);
      else skipped++;
      continue;
    }

    // A line of several words: each word, or each run of Base64 characters inside a word, is tried.
    const before = found.length;
    for (const word of line.split(/\s+/)) {
      for (const run of BARE.test(word) ? [word] : (word.match(RUNS) ?? [])) {
        const read = readRun(run);
        if (read) found.push(read);
      }
    }
    if (found.length === before) skipped++;
  }

  const seen = new Set<string>();
  const codes = found.filter((c) => !seen.has(c.decoded) && seen.add(c.decoded));
  return { codes, repeats: found.length - codes.length, skipped };
}
