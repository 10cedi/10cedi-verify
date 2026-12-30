/**
 * What the server logs may say about a failed request. Error messages, stacks and full
 * URLs are left out, because each of them can contain the username and password.
 */
export function safeLogDetails(e: unknown, url?: string) {
  const cause = e instanceof Error ? e.cause : undefined;
  const code = typeof cause === "object" && cause !== null && "code" in cause ? String(cause.code) : undefined;

  return {
    host: url ? hostOf(url) : undefined,
    error: e instanceof Error ? e.name : typeof e,
    code,
  };
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "invalid URL";
  }
}
