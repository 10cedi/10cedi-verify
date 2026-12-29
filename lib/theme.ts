"use client";

import { useSyncExternalStore } from "react";
import { THEME_KEY } from "@/lib/themeScript";

export type Theme = "dark" | "light" | "auto";

const NEXT: Record<Theme, Theme> = { dark: "light", light: "auto", auto: "dark" };

const listeners = new Set<() => void>();

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function current(): Theme {
  const t = document.documentElement.dataset.theme;
  return t === "light" || t === "auto" ? t : "dark";
}

export function cycleTheme() {
  const next = NEXT[current()];
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // storage may be blocked
  }
  listeners.forEach((fn) => fn());
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, current, () => "dark");
}
