"use client";

import { useEffect, useRef, useState } from "react";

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

/**
 * Stays in the corner while a long list scrolls: to the top, to any 50 rows or any batch, to the bottom.
 * A list with one place to go, such as the Bulk checker's 50 rows, gets the two buttons and no menu.
 */
export default function JumpBar({ rows, batches = [] }: { rows: number; batches?: string[] }) {
  const [long, setLong] = useState(false);
  const [here, setHere] = useState("");
  // The place last chosen from the menu and where the page came to rest. Near the end of the page a short batch cannot
  // reach the top of the screen, so the place is named from the choice until the page is scrolled again.
  const picked = useRef<{ value: string; y: number } | null>(null);
  const count = batches.length;
  const sets = Math.ceil(rows / STEP);

  useEffect(() => {
    const places = [...Array.from({ length: sets }, (_, i) => `r${i * STEP}`), ...Array.from({ length: count }, (_, i) => `b${i}`)];
    let frame = 0;
    const look = () => {
      frame = 0;
      const page = document.documentElement;
      setLong(page.scrollHeight > window.innerHeight * 2);
      const choice = picked.current;
      if (choice && Math.abs(window.scrollY - choice.y) <= 2 && places.includes(choice.value)) return setHere(choice.value);
      picked.current = null;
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
  }, [sets, count]);

  if (!long) return null;

  const go = (value: string) => {
    const el = target(value);
    if (!el) return;
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - offset(value));
    picked.current = { value, y: window.scrollY };
    setHere(value);
  };
  const leave = (y: number) => {
    picked.current = null;
    window.scrollTo(0, y);
  };

  const rowsName = (i: number) => `${i * STEP + 1}–${Math.min(rows, (i + 1) * STEP)} of ${rows}`;
  const name = here[0] === "r" ? rowsName(Number(here.slice(1)) / STEP) : here ? batches[Number(here.slice(1))] : "";

  return (
    <nav className="jumpBar" aria-label="Move through the list">
      <button type="button" className="btn" onClick={() => leave(0)}>
        <span aria-hidden="true">↑ </span>Top
      </button>
      {sets + count > 1 ? (
        // The menu always rests on its first line, which names the place on screen. Every choice is then a change,
        // so choosing the place already on screen goes back to its start.
        <select
          aria-label="Jump to"
          value=""
          data-here={here}
          onChange={(e) => {
            go(e.target.value);
            e.target.value = "";
          }}
        >
          <option value="" disabled>
            {name ? `At ${name}` : "Jump to…"}
          </option>
          {rows > 0 ? (
            <optgroup label="Results">
              {Array.from({ length: sets }, (_, i) => (
                <option key={i} value={`r${i * STEP}`}>
                  {rowsName(i)}
                </option>
              ))}
            </optgroup>
          ) : null}
          {count > 0 ? (
            <optgroup label="Batches">
              {batches.map((label, i) => (
                <option key={i} value={`b${i}`}>
                  {label}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
      ) : null}
      <button type="button" className="btn" onClick={() => leave(document.documentElement.scrollHeight)}>
        <span aria-hidden="true">↓ </span>Bottom
      </button>
    </nav>
  );
}
