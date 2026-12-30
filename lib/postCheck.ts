const RETRY_MS = 5_000;
// The server counts requests per minute, so nothing needs to wait this long in practice.
const GIVE_UP_MS = 180_000;

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stopped = () => {
      clearTimeout(timer);
      reject(new DOMException("Stopped.", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stopped);
      resolve();
    }, ms);
    if (signal?.aborted) stopped();
    else signal?.addEventListener("abort", stopped, { once: true });
  });
}

/**
 * POSTs to one of this site's own addresses. HTTP 429 means our own limit was reached and nothing
 * was done, so this waits and asks again rather than reporting a failure.
 */
export async function postWithWait(
  path: string,
  body: Record<string, unknown>,
  onWaiting: (waiting: boolean) => void,
  signal?: AbortSignal
): Promise<Response> {
  const giveUpAt = Date.now() + GIVE_UP_MS;
  for (;;) {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-ZoneNew-Client": "1" },
      body: JSON.stringify(body),
      signal,
    });
    const limited = res.status === 429;
    onWaiting(limited);
    if (!limited || Date.now() > giveUpAt) return res;
    await wait(RETRY_MS, signal);
  }
}

/** Asks the server to check one login, waiting at the limit so a good login is never marked as failed. */
export function postCheck(
  type: "xtream" | "stalker",
  login: Record<string, string>,
  onWaiting: (waiting: boolean) => void,
  signal?: AbortSignal
): Promise<Response> {
  return postWithWait(`/api/check/${type}`, login, onWaiting, signal);
}
