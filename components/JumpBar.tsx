"use client";

import { useEffect, useState } from "react";

const STEP = 50;

/** The place in the page an option stands for: "r50" is the 51st row of the results, "b2" the third batch. */
function target(value: string): Element | undefined {
  const i = Number(value.slice(1));
  return value[0] === "r" ? document.querySelectorAll(".bulk tbody tr")[i] : document.querySelectorAll(".batchList")[i]?.closest(".panel") ?? undefined;
}

/** Where the top of a jump lands: under the column names, which stay on screen while the table scrolls. */
function offset(value: string): number {
  return value[0] === "r" ? (document.querySelector(".bulk thead")?.getBoundingClientRect().height ?? 0) : 12;
}

/** Stays in the corner while a long list scrolls: to the top, to any 50 rows or any batch, to the bottom. */
export default function JumpBar({ rows, batches }: { rows: number; batches: string[] }) {
  const [long, setLong] = useState(false);
  const [here, setHere] = useState("");
  const count = batches.length;

  useEffect(() => {
    const places = [
      ...Array.from({ length: Math.ceil(rows / STEP) }, (_, i) => `r${i * STEP}`),
      ...Array.from({ length: count }, (_, i) => `b${i}`),
    ];
    let frame = 0;
    const look = () => {
      frame = 0;
      const page = document.documentElement;
      setLong(page.scrollHeight > window.innerHeight * 2);
      // The last place that has reached the top of the screen. The last batch is too short to get there.
      const atEnd = window.scrollY > 0 && window.scrollY + window.innerHeight >= page.scrollHeight - 2;
      let now = "";
      for (const p of places) {
        const el = target(p);
        if (!el || (!atEnd && el.getBoundingClientRect().top > offset(p) + 2)) break;
        now = p;
      }
      setHere(now);
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(look);
    };
    // Also runs once at the start, and whenever the list grows or shrinks.
    const size = new ResizeObserver(soon);
    size.observe(document.body);
    window.addEventListener("scroll", soon, { passive: true });
    window.addEventListener("resize", soon);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      window.removeEventListener("scroll", soon);
      window.removeEventListener("resize", soon);
    };
  }, [rows, count]);

  if (!long) return null;

  const go = (value: string) => {
    const el = target(value);
    if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - offset(value));
  };

  return (
    <nav className="jumpBar" aria-label="Move through the list">
      <button type="button" className="btn" onClick={() => window.scrollTo(0, 0)}>
        <span aria-hidden="true">↑ </span>Top
      </button>
      <select aria-label="Jump to" value={here} onChange={(e) => go(e.target.value)}>
        <option value="" disabled>
          Jump to…
        </option>
        {rows > 0 ? (
          <optgroup label="Results">
            {Array.from({ length: Math.ceil(rows / STEP) }, (_, i) => (
              <option key={i} value={`r${i * STEP}`}>
                {i * STEP + 1}–{Math.min(rows, (i + 1) * STEP)} of {rows}
              </option>
            ))}
          </optgroup>
        ) : null}
        <optgroup label="Batches">
          {batches.map((name, i) => (
            <option key={i} value={`b${i}`}>
              {name}
            </option>
          ))}
        </optgroup>
      </select>
      <button type="button" className="btn" onClick={() => window.scrollTo(0, document.documentElement.scrollHeight)}>
        <span aria-hidden="true">↓ </span>Bottom
      </button>
    </nav>
  );
}
