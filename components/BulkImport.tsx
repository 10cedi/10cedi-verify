"use client";

import { useMemo, useState } from "react";
import { batchToText, LARGE_PASTE_LINES, makeBatches, parseBulk } from "@/lib/bulkImport";

type Props = {
  // Load a batch into the bulk checker (sets the form up, ready to press Check all).
  onLoadXtream: (lines: string[]) => void;
  onLoadStalker: (portal: string, macs: string[]) => void;
  onCopy: (text: string, message: string) => void;
};

const PLACEHOLDER = [
  "http://domain.com:8080/get.php?username=user1&password=pass1&type=m3u_plus",
  "",
  "Portal : http://portal.example.com/c/",
  "MAC Addr: 00:1A:79:12:34:56",
  "00:1A:79:AB:CD:EF",
].join("\n");

export default function BulkImport({ onLoadXtream, onLoadStalker, onCopy }: Props) {
  const [input, setInput] = useState("");

  const parsed = useMemo(() => parseBulk(input), [input]);
  const batches = useMemo(() => makeBatches(parsed), [parsed]);

  const lineCount = useMemo(() => (input ? input.split(/\r?\n/).length : 0), [input]);
  const isLarge = lineCount > LARGE_PASTE_LINES;

  const hasInput = input.trim().length > 0;
  const nothingFound = hasInput && batches.length === 0;

  return (
    <div className="fields">
      <div className="field">
        <label htmlFor="importBox">Paste decoded logins — Xtream links and Stalker portals/MACs, mixed is fine</label>
        <textarea
          id="importBox"
          className="lines"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={PLACEHOLDER}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
        />
        <div className="under muted">
          <span>
            {parsed.xtream.length} Xtream {parsed.xtream.length === 1 ? "login" : "logins"}
            {parsed.xtreamDuplicates ? ` (${parsed.xtreamDuplicates} duplicate${parsed.xtreamDuplicates === 1 ? "" : "s"} removed)` : ""}
            {" · "}
            {parsed.stalkerMacTotal} Stalker {parsed.stalkerMacTotal === 1 ? "MAC" : "MACs"} across {parsed.stalker.length}{" "}
            {parsed.stalker.length === 1 ? "portal" : "portals"}
            {parsed.stalkerDuplicates ? ` (${parsed.stalkerDuplicates} duplicate${parsed.stalkerDuplicates === 1 ? "" : "s"} removed)` : ""}
          </span>
          <span>
            {batches.length} {batches.length === 1 ? "batch" : "batches"}
          </span>
        </div>
      </div>

      {isLarge ? (
        <p className="note" role="status">
          That&rsquo;s a very large paste (over {LARGE_PASTE_LINES.toLocaleString()} lines). It still works, but may take a moment to process.
        </p>
      ) : null}

      {nothingFound ? (
        <p className="muted" role="status">
          No Xtream links or Stalker portals/MACs found in that text.
        </p>
      ) : null}

      {batches.map((batch) => {
        const text = batchToText(batch);
        const title =
          batch.type === "xtream"
            ? `Xtream batch ${batch.index} · ${batch.lines.length} ${batch.lines.length === 1 ? "login" : "logins"}`
            : `Stalker batch ${batch.index} · ${batch.macs.length} ${batch.macs.length === 1 ? "MAC" : "MACs"}`;
        const key = batch.type === "xtream" ? `x${batch.index}` : `s${batch.index}-${batch.portal}`;
        return (
          <section className="panel" key={key}>
            <div className="panelHead">
              <h2 className="eyebrow">{title}</h2>
            </div>
            {batch.type === "stalker" ? <p className="muted">{batch.portal}</p> : null}
            <pre className="output" style={{ maxHeight: "12rem", overflow: "auto" }}>
              {text}
            </pre>
            <div className="kv">
              <span className="pairInline">
                <button type="button" className="btn" onClick={() => onCopy(text, "Batch copied")}>
                  Copy
                </button>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => (batch.type === "xtream" ? onLoadXtream(batch.lines) : onLoadStalker(batch.portal, batch.macs))}
                >
                  Load into checker
                </button>
              </span>
            </div>
          </section>
        );
      })}

      <div className="actions">
        <div className="pair">
          <button type="button" className="btn" onClick={() => setInput("")} disabled={!hasInput}>
            Clear
          </button>
        </div>
      </div>
    </div>
  );
}
