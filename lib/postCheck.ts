const RETRY_MS = 5_000;
// The server counts checks per minute, so a login never needs to wait this long in practice.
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
 * Asks the server to check one login. HTTP 429 means our own limit was reached and the login
 * was not checked, so this waits and asks again rather than reporting it as failed.
 */
export async function postCheck(
  type: "xtream" | "stalker",
  login: Record<string, string>,
  onWaiting: (waiting: boolean) => void,
  signal?: AbortSignal
): Promise<Response> {
  const giveUpAt = Date.now() + GIVE_UP_MS;
  for (;;) {
    const res = await fetch(`/api/check/${type}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-ZoneNew-Client": "1" },
      body: JSON.stringify(login),
      signal,
    });
    const limited = res.status === 429;
    onWaiting(limited);
    if (!limited || Date.now() > giveUpAt) return res;
    await wait(RETRY_MS, signal);
  }
}
