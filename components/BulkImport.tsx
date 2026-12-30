"use client";

import { useState, type ReactNode } from "react";
import { batchToText, LARGE_PASTE_LINES, type Batch, type ParsedBulk } from "@/lib/bulkImport";

const PLACEHOLDER = [
  "http://domain.com:8080/get.php?username=user1&password=pass1&type=m3u_plus",
  "",
  "Portal : http://portal.example.com/c/",
  "MAC Addr: 00:1A:79:12:34:56",
  "00:1A:79:AB:CD:EF",
].join("\n");

/** How far a run over the whole list has got. `batch` is the first batch that still has logins to check. */
export type ImportProgress = { done: number; total: number; batch: number; batches: number };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The left side: the paste box, what was found in it, and the buttons that check the whole list. */
export function ImportForm({
  text,
  onText,
  parsed,
  batches,
  busy,
  progress,
  unsaved,
  onCheckAll,
  onStop,
  children,
}: {
  text: string;
  onText: (text: string) => void;
  parsed: ParsedBulk;
  batches: Batch[];
  busy: boolean;
  // Null until the list has been checked at least in part.
  progress: ImportProgress | null;
  // True when the list is too big for the browser to keep after a reload.
  unsaved: boolean;
  onCheckAll: () => void;
  onStop: () => void;
  children: ReactNode;
}) {
  const hasInput = text.trim().length > 0;
  const isLarge = hasInput && text.split("\n", LARGE_PASTE_LINES + 1).length > LARGE_PASTE_LINES;
  const finished = progress !== null && progress.done === progress.total;

  return (
    <div className="fields">
      <div className="field">
        <label htmlFor="importBox">Paste decoded logins — Xtream links and Stalker portals/MACs, mixed is fine</label>
        <textarea
          id="importBox"
          className="lines"
          value={text}
          onChange={(e) => onText(e.target.value)}
          placeholder={PLACEHOLDER}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          // The results belong to the list as it was when the run started.
          readOnly={busy}
        />
        <div className="under muted">
          <span>
            {plural(parsed.xtream.length, "Xtream login")}
            {parsed.xtreamDuplicates ? ` (${plural(parsed.xtreamDuplicates, "duplicate")} removed)` : ""}
            {" · "}
            {plural(parsed.stalkerMacTotal, "Stalker MAC")} across {plural(parsed.stalker.length, "portal")}
            {parsed.stalkerDuplicates ? ` (${plural(parsed.stalkerDuplicates, "duplicate")} removed)` : ""}
          </span>
          <span>{plural(batches.length, "batch", "batches")}</span>
        </div>
        {parsed.skippedTotal > 0 ? (
          <details className="skipped">
            <summary>{plural(parsed.skippedTotal, "line")} not used</summary>
            <ul>
              {parsed.skipped.map((s, i) => (
                <li key={i}>
                  <span className="muted">
                    Line {s.line}: {s.reason}
                  </span>
                  <span>{s.text}</span>
                </li>
              ))}
              {parsed.skippedTotal > parsed.skipped.length ? (
                <li className="muted">And {parsed.skippedTotal - parsed.skipped.length} more.</li>
              ) : null}
            </ul>
          </details>
        ) : null}
      </div>

      <div className="actions">
        <div className="run">
          <button type="button" className="btn primary" onClick={onCheckAll} disabled={busy || batches.length === 0}>
            {busy ? "Checking…" : finished ? "Check again" : progress ? "Carry on" : "Check all"}
          </button>
          <button type="button" className="btn" onClick={onStop} disabled={!busy}>
            Stop
          </button>
        </div>
        {progress ? (
          <p className="muted" role="status">
            {finished
              ? `All ${plural(progress.total, "login")} checked`
              : `${busy ? "Batch" : "Stopped at batch"} ${progress.batch} of ${progress.batches} · ${progress.done} of ${progress.total} checked`}
          </p>
        ) : null}
        {isLarge ? (
          <p className="muted" role="status">
            Over {LARGE_PASTE_LINES.toLocaleString()} lines. It still works, but may take a moment.
          </p>
        ) : null}
        {hasInput && batches.length === 0 ? (
          <p className="muted" role="status">
            No Xtream links or Stalker portals/MACs found in that text.
          </p>
        ) : null}
        {unsaved ? (
          <p className="muted" role="status">
            This list is too big to keep after a reload.
          </p>
        ) : null}
        {children}
      </div>
    </div>
  );
}

/** The right side, under the results: every batch of 50, to copy or to load into the ordinary bulk checker. */
export function ImportBatches({
  batches,
  checked,
  busy,
  replaces,
  onLoadXtream,
  onLoadStalker,
  onCopy,
}: {
  batches: Batch[];
  // How many logins of each batch have a result, or null before anything was checked.
  checked: number[] | null;
  busy: boolean;
  // How many results the bulk checker is showing. Loading a batch there replaces them.
  replaces: number;
  onLoadXtream: (lines: string[]) => void;
  onLoadStalker: (portal: string, macs: string[]) => void;
  onCopy: (text: string, message: string) => void;
}) {
  // The batch whose Load button was pressed while the checker still held results.
  const [asking, setAsking] = useState<string | null>(null);

  return (
    <>
      {batches.map((batch, i) => {
        const text = batchToText(batch);
        const size = batch.type === "xtream" ? batch.lines.length : batch.macs.length;
        const title =
          batch.type === "xtream"
            ? `Xtream batch ${batch.index} · ${plural(size, "login")}`
            : `Stalker batch ${batch.index} · ${plural(size, "MAC")}`;
        const key = batch.type === "xtream" ? `x${batch.index}` : `s${batch.index}-${batch.portal}`;
        const load = () => {
          setAsking(null);
          if (batch.type === "xtream") onLoadXtream(batch.lines);
          else onLoadStalker(batch.portal, batch.macs);
        };
        return (
          <section className="panel" key={key}>
            <div className="panelHead">
              <h2 className="eyebrow">{title}</h2>
              {checked ? (
                <span className="muted">
                  {checked[i] ?? 0} of {size} checked
                </span>
              ) : null}
            </div>
            {/* Focusable, so the list can be scrolled from the keyboard. */}
            <pre className="output batchList" tabIndex={0} role="group" aria-label={title}>
              {text}
            </pre>
            {asking === key ? (
              <div className="kv">
                <div className="note" role="alert">
                  <p>This replaces the {plural(replaces, "result")} in the bulk checker.</p>
                  <span className="pairInline">
                    <button type="button" className="btn" onClick={() => setAsking(null)}>
                      Cancel
                    </button>
                    <button type="button" className="btn primary" onClick={load}>
                      Replace
                    </button>
                  </span>
                </div>
              </div>
            ) : (
              <div className="kv">
                <span className="pairInline">
                  <button type="button" className="btn" onClick={() => onCopy(text, "Batch copied")}>
                    Copy
                  </button>
                  <button type="button" className="btn" onClick={() => (replaces > 0 ? setAsking(key) : load())} disabled={busy}>
                    Load into checker
                  </button>
                </span>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}
