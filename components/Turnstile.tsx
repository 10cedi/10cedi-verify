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
 * What Cloudflare's error codes mean, by how they start. A family that is not "final" is retried by Cloudflare's box itself.
 * https://developers.cloudflare.com/turnstile/troubleshooting/client-side-errors/error-codes/
 */
const CAUSES: { code: RegExp; why: string; final?: boolean }[] = [
  { code: /^[36]00/, why: "Cloudflare is not sure yet that you are a person" },
  { code: /^1106/, why: "Cloudflare's check ran out of time" },
  { code: /^2001/, why: "Cloudflare says this device's clock is wrong, or an old copy of the check was used", final: true },
  { code: /^200/, why: "Cloudflare's box could not load. A content blocker or the network may be stopping it" },
  { code: /^110/, why: "This site's Cloudflare settings are wrong", final: true },
];

/** Says why the check failed and names every code so far, so that a screenshot is enough to find the cause. */
function describeFailures(codes: string[]): string {
  const last = codes[codes.length - 1];
  const cause = CAUSES.find((c) => c.code.test(last));
  const why = cause?.why ?? "Cloudflare's check failed";
  const next = cause?.final ? "Reload the page to try again." : "It is still trying. If it shows a tick box, tick it.";
  const seen = [...new Set(codes)];
  return `${why}. ${next} (Code ${seen.join(", ")}${codes.length > 1 ? `, failed ${codes.length} times` : ""})`;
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
    const codes: string[] = [];
    const id = api.render(box.current, {
      sitekey: siteKey,
      theme,
      // The normal box is 300px wide, too wide for the form on an upright iPad.
      size: box.current.clientWidth < 300 ? "compact" : "normal",
      callback: (token: string) => handlers.current.onToken(token),
      "error-callback": (code?: unknown) => {
        codes.push(/^\w{1,20}$/.test(String(code ?? "")) ? String(code) : "none given");
        handlers.current.onError(describeFailures(codes));
        return true; // tells Cloudflare's script that the page has dealt with it
      },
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
