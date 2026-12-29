"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { useTheme } from "@/lib/theme";

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string | undefined;
  remove: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/**
 * Cloudflare human check. Rendered explicitly so it can be drawn again in the
 * other color when the mode changes, and again when a check expires later on.
 */
export default function Turnstile({
  siteKey,
  onToken,
  onError,
}: {
  siteKey: string;
  onToken: (token: string) => void;
  onError: (message: string) => void;
}) {
  const theme = useTheme();
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const handlers = useRef({ onToken, onError });

  useEffect(() => {
    handlers.current = { onToken, onError };
  });

  useEffect(() => {
    const api = window.turnstile;
    if (!ready || !api || !box.current) return;
    const id = api.render(box.current, {
      sitekey: siteKey,
      theme,
      // The normal box is 300px wide, too wide for the form on an upright iPad.
      size: box.current.clientWidth < 300 ? "compact" : "normal",
      callback: (token: string) => handlers.current.onToken(token),
      "error-callback": () => handlers.current.onError("Verification failed to load. Please refresh and try again."),
      "expired-callback": () => handlers.current.onError("Verification expired. Please try again."),
      "timeout-callback": () => handlers.current.onError("Verification timed out. Please try again."),
    });
    return () => {
      if (id) api.remove(id);
    };
  }, [ready, siteKey, theme]);

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setReady(true)}
        onError={() => handlers.current.onError("The human check could not load. If you use a content blocker, turn it off for this site.")}
      />
      <div ref={box} className="turnstile" />
    </>
  );
}
