"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Logo, ThemeButton } from "@/components/Brand";
import Turnstile from "@/components/Turnstile";
import { HUMAN_COOKIE_MAX_AGE_SECONDS } from "@/lib/humanVerification";

export default function VerifyClient() {
  const router = useRouter();
  const sp = useSearchParams();

  const returnTo = useMemo(() => {
    // Only ever go back to a page on this site. "//example.com" and "/\\example.com" start
    // with a slash too, but a browser reads them as another website.
    const v = sp.get("returnTo") || "/";
    if (typeof window === "undefined") return "/";
    const here = window.location.origin;
    try {
      const u = new URL(v, here);
      const path = `${u.pathname}${u.search}${u.hash}`;
      // "/.//example.com" is on this site as written, but its path is "//example.com", which is not.
      // So the path that will be used is read once more, the way the browser will read it.
      return u.origin === here && !path.startsWith("//") && !path.includes("\\") && new URL(path, here).origin === here ? path : "/";
    } catch {
      return "/";
    }
  }, [sp]);

  const [token, setToken] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>("");

  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";

  // Auto-redirect if Turnstile is not configured (local development)
  useEffect(() => {
    if (!siteKey) {
      router.replace(returnTo);
    }
  }, [siteKey, router, returnTo]);

  const [attempt, setAttempt] = useState(0);
  const rejectToken = useCallback((message: string) => {
    setError(message);
    setToken("");
  }, []);

  useEffect(() => {
    if (!token || busy) return;

    (async () => {
      setError("");
      setBusy(true);
      try {
        const res = await fetch("/api/verify-human", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-ZoneNew-Client": "1" },
          body: JSON.stringify({ token }),
        });
        const json: unknown = await res.json().catch(() => ({}));
        const obj = typeof json === "object" && json !== null ? (json as Record<string, unknown>) : {};

        if (!res.ok || obj["ok"] !== true) {
          throw new Error(typeof obj["error"] === "string" ? String(obj["error"]) : "Verification failed.");
        }

        setToken("");
        router.replace(returnTo);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Unknown error.");
        setToken("");
      } finally {
        setBusy(false);
      }
    })();
  }, [token, busy, router, returnTo]);

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <Logo />
        </div>
        <ThemeButton />
      </header>
      <main className="verifyPage">
        <h1 className="eyebrow">Human check</h1>
        <p className="muted">This protects the checker from abuse. You will be asked again after about {Math.round(HUMAN_COOKIE_MAX_AGE_SECONDS / 60)} minutes.</p>

        {siteKey ? (
          <Turnstile key={attempt} siteKey={siteKey} onToken={setToken} onError={rejectToken} />
        ) : (
          <p className="fieldError">Server not configured.</p>
        )}

        {busy ? <p className="muted" role="status">Verifying…</p> : null}
        {error ? <p className="fieldError" role="alert">{error}</p> : null}

        <div className="toggle">
          {error ? (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setError("");
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </button>
          ) : null}
          <button type="button" className="btn" onClick={() => router.replace(returnTo)} disabled={busy}>
            Back
          </button>
        </div>
        <p className="muted">If nothing appears, turn off your content blocker for this site or open a new tab.</p>
      </main>
    </div>
  );
}
