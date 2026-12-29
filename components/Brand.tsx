"use client";

import { cycleTheme, useTheme } from "@/lib/theme";

/** Old-style TV with the cedi sign on its screen, drawn on a 48 unit grid. */
function TvPaths() {
  return (
    <>
      <path d="M15 3l8 9 9-9" />
      <rect x="3" y="12" width="42" height="29" rx="6" />
      <rect x="8" y="17" width="25" height="19" rx="5" />
      <path d="M39 22h.01M39 28h.01" strokeWidth="4" />
      <path d="M12 41l-2 4M36 41l2 4" />
      <path d="M24.5 22.9a5.2 5.2 0 1 0 0 7.2M20.7 19.2v14.6" className="cedi" />
    </>
  );
}

export function Logo() {
  return (
    <span className="logo">
      <svg width="42" height="42" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <TvPaths />
      </svg>
      CediCheck
    </span>
  );
}

export function ThemeButton() {
  const theme = useTheme();
  return (
    <button type="button" className="btn themeBtn" onClick={cycleTheme} aria-label={`Color mode: ${theme}. Change it.`}>
      {theme}
    </button>
  );
}

const SLIDERS = [
  { x: 20, y: 60, w: 112 },
  { x: 70, y: 330, w: 112 },
  { x: 440, y: 202, w: 150, on: true },
  { x: 470, y: 60, w: 112 },
  { x: 430, y: 350, w: 112 },
];

/** What the results side shows before there is a result. */
export function EmptyState({ text }: { text: string }) {
  return (
    <div className="empty">
      <svg viewBox="0 0 620 430" fill="none" aria-hidden="true">
        <g stroke="var(--edge)" strokeWidth="1.5" strokeDasharray="6 6">
          <rect x="120" y="30" width="380" height="370" />
          <rect x="170" y="80" width="280" height="270" />
          <path d="M40 215h540" />
          <path d="M310 105l110 110-110 110-110-110z" fill="var(--panel)" />
        </g>
        <g transform="translate(262 163) scale(2)" stroke="var(--ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <TvPaths />
        </g>
        {SLIDERS.map(({ x, y, w, on }) => (
          <g key={`${x}-${y}`} stroke="var(--edge)">
            <rect x={x} y={y} width={w} height="26" rx="13" fill="var(--panel)" />
            <circle cx={x + 17} cy={y + 13} r="5" fill="var(--edge)" />
            <circle cx={x + 44} cy={y + 13} r="5" fill="var(--edge)" />
            <path d={`M${x + 68} ${y + 13}H${x + w - 18}`} strokeWidth="9" strokeLinecap="round" stroke={on ? "var(--bar)" : undefined} />
            <circle cx={x + w - 17} cy={y + 13} r="7" fill="var(--panel)" strokeWidth="5" stroke={on ? "var(--accent)" : undefined} />
          </g>
        ))}
      </svg>
      <p role="status">{text}</p>
    </div>
  );
}
