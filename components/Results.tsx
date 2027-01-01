"use client";

import type { BulkRowResult, CheckResult } from "@/lib/types";
import {
  daysLeft,
  daysText,
  expiryText,
  failReason,
  isExpired,
  isStalkerResult,
  rowKey,
  rowLogin,
  rowStatus,
  type ExpiryFilter,
  type RowStatus,
  type SortKey,
  type SortState,
  type StatusFilter,
  type UndatedFilter,
} from "@/lib/results";
import { parseXtreamFromUrlLine, xtreamPlaylistLink } from "@/lib/validation";

function when(ts: number | null): string {
  return ts ? new Date(ts).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
}

const known = (v?: string) => (v && v !== "N/A" ? v : "Not given");

function Mark({ status, children }: { status: RowStatus; children: React.ReactNode }) {
  return (
    <span className="mark" data-status={status}>
      <i aria-hidden="true" />
      {children}
    </span>
  );
}

function Bar({ value, max }: { value: number; max: number }) {
  return (
    <span className="bar" aria-hidden="true">
      <span style={{ width: `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%` }} />
    </span>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="kv">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Connections({ result }: { result: CheckResult }) {
  const max = Number(result.maxConnections);
  const active = Number(result.activeConnections);
  if (!(max > 0) || !(active >= 0)) {
    return (
      <>
        <Row label="Connections in use" value={known(result.activeConnections)} />
        <Row label="Max connections" value={known(result.maxConnections)} />
      </>
    );
  }
  return (
    <div className="kv meter">
      <dt>Connections in use</dt>
      <dd>
        <Bar value={active} max={max} />
        {active} of {max}
      </dd>
    </div>
  );
}

export function SingleResult({ result, checkedAt }: { result: CheckResult; checkedAt: number | null }) {
  const days = daysLeft(result);
  const expired = isExpired(result);
  const today = days === 0 && !expired;
  const counted = days !== null && Number.isFinite(days) && !expired && !today;

  return (
    <section className="panel">
      <div className="panelHead">
        <h2 className="eyebrow">Result</h2>
        <span className="muted">{when(checkedAt)}</span>
      </div>
      <div className="hero" role="status">
        {counted ? <span className="giant">{days}</span> : null}
        <div>
          <Mark status={expired ? "failed" : "working"}>{expired ? "Expired" : "Working"}</Mark>
          {counted ? (
            <>
              <span className="heroText">{days === 1 ? "day left" : "days left"}</span>
              <span className="muted">Until {expiryText(result)}</span>
            </>
          ) : (
            <>
              <span className="headline">
                {expired ? "This login has run out" : today ? "Expires today" : days === null ? "Expiry date not given" : "No expiry date"}
              </span>
              {expired ? <span className="muted">It ended on {expiryText(result)}</span> : null}
              {today ? <span className="muted">Until {expiryText(result)}</span> : null}
            </>
          )}
        </div>
      </div>
      <dl>
        {isStalkerResult(result) ? null : <Connections result={result} />}
        <Row label="Real URL" value={known(result.realUrl)} />
        <Row label="Port" value={known(result.port)} />
        <Row label="Timezone" value={known(result.timezone)} />
        {isStalkerResult(result) ? (
          <>
            <Row label="Portal IP" value={known(result.portalIp)} />
            <Row label="Channels" value={known(result.channels)} />
          </>
        ) : null}
      </dl>
    </section>
  );
}

export function FailedResult({ reason, checkedAt }: { reason: string; checkedAt: number | null }) {
  return (
    <section className="panel">
      <div className="panelHead">
        <h2 className="eyebrow">Result</h2>
        <span className="muted">{when(checkedAt)}</span>
      </div>
      <div className="hero" role="status">
        <div>
          <Mark status="failed">Failed</Mark>
          <span className="headline">This login didn’t work</span>
        </div>
      </div>
      <dl>
        <div className="kv reason">
          <dt>Reason</dt>
          <dd>{reason}</dd>
        </div>
      </dl>
    </section>
  );
}

/** "one.example.com:8080" and "livingroom" out of a full login link. Never the password. */
function loginParts(input: string): { main: string; sub: string } {
  try {
    const u = new URL(/^https?:\/\//i.test(input) ? input : `http://${input}`);
    return { main: u.host, sub: u.searchParams.get("username") || "" };
  } catch {
    return { main: "Invalid link", sub: "" };
  }
}

const PHONE_SORTS: { value: string; label: string; sort: SortState }[] = [
  { value: "", label: "As pasted", sort: null },
  { value: "status:asc", label: "Working first", sort: { key: "status", dir: "asc" } },
  { value: "status:desc", label: "Failed first", sort: { key: "status", dir: "desc" } },
  { value: "expiry:asc", label: "Expires soonest", sort: { key: "expiry", dir: "asc" } },
  { value: "expiry:desc", label: "Expires latest", sort: { key: "expiry", dir: "desc" } },
];

export function BulkResults({
  all,
  shown,
  busy,
  waiting,
  checkedAt,
  status,
  expiry,
  sort,
  unticked,
  rechecking,
  onStatus,
  onExpiry,
  onSort,
  onUnticked,
  onRecheck,
  onStop,
  onOpen,
  onCopyLink,
}: {
  all: BulkRowResult[];
  shown: BulkRowResult[];
  busy: boolean;
  waiting: boolean;
  checkedAt: number | null;
  status: StatusFilter;
  expiry: ExpiryFilter;
  sort: SortState;
  // Rows left out of Copy results, Save to Mac and Check ticked. Every other row is ticked.
  unticked: ReadonlySet<string>;
  // Rows being checked again that have no new answer yet. They keep their old one until then.
  rechecking: ReadonlySet<string>;
  onStatus: (s: StatusFilter) => void;
  onExpiry: (e: ExpiryFilter) => void;
  onSort: (s: SortState) => void;
  onUnticked: (keys: ReadonlySet<string>) => void;
  onRecheck: (rows: BulkRowResult[]) => void;
  onStop: () => void;
  onOpen: (row: BulkRowResult) => void;
  onCopyLink: (link: string) => void;
}) {
  const count = { working: 0, failed: 0, pending: 0 };
  for (const r of all) count[rowStatus(r.result)]++;
  const done = all.length - count.pending;
  const stalker = all.some((r) => isStalkerResult(r.result));
  // A list that covers several portals says which portal each MAC belongs to.
  const portals = stalker && all.some((r) => r.portal);

  const columns: { key: SortKey; label: string }[] = [
    { key: "input", label: stalker ? "MAC" : "Login" },
    { key: "status", label: "Status" },
    { key: "expiry", label: "Expires" },
    { key: "maxConnections", label: "Max" },
    ...(stalker
      ? [
          portals ? { key: "portal" as const, label: "Portal" } : { key: "portalIp" as const, label: "Portal IP" },
          { key: "channels" as const, label: "Channels" },
        ]
      : [{ key: "timezone" as const, label: "Timezone" }]),
  ];

  function clickHeading(key: SortKey) {
    const first = key === "expiry" ? "desc" : "asc";
    if (!sort || sort.key !== key) onSort({ key, dir: first });
    else if (sort.dir === first) onSort({ key, dir: first === "asc" ? "desc" : "asc" });
    else onSort(null);
  }

  const again = busy && rechecking.size > 0;
  const failed = all.filter((r) => rowStatus(r.result) === "failed" && rowLogin(r));
  const ticked = shown.filter((r) => !unticked.has(rowKey(r)));

  /** Ticks or unticks these rows. Rows hidden by the filters keep the tick they had. */
  function tick(rows: BulkRowResult[], on: boolean) {
    const next = new Set(unticked);
    for (const r of rows) {
      if (on) next.delete(rowKey(r));
      else next.add(rowKey(r));
    }
    onUnticked(next);
  }

  const phoneSort = sort ? `${sort.key}:${sort.dir}` : "";

  return (
    <section className="panel bulk">
      <div className="panelHead">
        <h2 className="eyebrow">Results</h2>
        <span className="muted">{busy ? (waiting ? "Waiting to continue" : again ? `Checking again, ${rechecking.size} left` : "Checking now") : count.pending > 0 ? "Stopped" : when(checkedAt)}</span>
      </div>
      <div className="hero">
        <span className="giant">{count.working}</span>
        <div>
          <Mark status="working">Working</Mark>
          <span className="heroText">
            of {all.length} {all.length === 1 ? "login works" : "logins work"}
          </span>
          <Mark status="failed">{count.failed} failed</Mark>
        </div>
      </div>
      <div className="kv meter">
        <span className="muted">Checked</span>
        <span className="meterValue">
          <Bar value={done} max={all.length} />
          <span role="status">
            {done} of {all.length}
          </span>
        </span>
      </div>

      <div className="filters">
        <div className="chipRow" role="group" aria-label="Filter by status">
          {(
            [
              ["all", "All", all.length],
              ["working", "Working", count.working],
              ["failed", "Failed", count.failed],
            ] as const
          ).map(([key, label, n]) => (
            <button key={key} type="button" className="btn chip" aria-pressed={status === key} onClick={() => onStatus(key)}>
              {label} {n}
            </button>
          ))}
        </div>
        <span className="showing muted" role="status">
          Showing {shown.length} of {all.length}
        </span>
        {/* A failed login has no days left to filter on. */}
        <div className="daysFilter" role="group" aria-label="Filter by days left" data-off={status === "failed"}>
          <span className="daysRange">
            <span className="muted">Days left</span>
            {(["from", "to"] as const).map((end) => (
              <label key={end}>
                {end}
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  placeholder={end === "from" ? "0" : "any"}
                  aria-label={`Days left, ${end}`}
                  value={expiry[end]}
                  disabled={status === "failed" || expiry.undated === "only"}
                  onChange={(e) => onExpiry({ ...expiry, [end]: e.target.value })}
                />
              </label>
            ))}
          </span>
          <label>
            No expiry
            <select value={expiry.undated} disabled={status === "failed"} onChange={(e) => onExpiry({ ...expiry, undated: e.target.value as UndatedFilter })}>
              <option value="show">Show</option>
              <option value="only">Only</option>
              <option value="hide">Hide</option>
            </select>
          </label>
        </div>
        <label className="phoneSort">
          Sort
          <select value={phoneSort} onChange={(e) => onSort(PHONE_SORTS.find((s) => s.value === e.target.value)?.sort ?? null)}>
            {PHONE_SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
            {PHONE_SORTS.some((s) => s.value === phoneSort) ? null : <option value={phoneSort}>By column</option>}
          </select>
        </label>
      </div>

      <div className="tickBar">
        <label className="tick">
          <input
            type="checkbox"
            aria-label="Tick all rows showing"
            checked={shown.length > 0 && ticked.length === shown.length}
            disabled={shown.length === 0}
            ref={(box) => {
              if (box) box.indeterminate = ticked.length > 0 && ticked.length < shown.length;
            }}
            onChange={() => tick(shown, ticked.length < shown.length)}
          />
          <span role="status">
            {ticked.length} of {shown.length} ticked
          </span>
        </label>
        <span className="tickActions">
          {again ? (
            <button type="button" className="btn chip" onClick={onStop}>
              Stop
            </button>
          ) : (
            <>
              <button type="button" className="btn chip" onClick={() => onRecheck(failed)} disabled={busy || failed.length === 0}>
                Retry failed {failed.length}
              </button>
              <button type="button" className="btn chip" onClick={() => onRecheck(ticked)} disabled={busy || ticked.length === 0}>
                Check ticked {ticked.length}
              </button>
            </>
          )}
        </span>
      </div>

      {shown.length === 0 ? (
        <p className="noMatch">No logins match these filters.</p>
      ) : (
        <table className={stalker ? "stalker" : undefined}>
          <thead>
            <tr>
              <th scope="col" aria-label="Ticked" />
              {columns.map((c) => (
                <th key={c.key} scope="col" aria-sort={sort?.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}>
                  <button type="button" onClick={() => clickHeading(c.key)}>
                    {c.label}
                    {sort?.key === c.key ? <span aria-hidden="true">{sort.dir === "asc" ? "↑" : "↓"}</span> : null}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => {
              const s = rowStatus(r.result);
              const portal = (r.portal || "").replace(/^https?:\/\//i, "");
              const login = stalker ? { main: r.input, sub: portal } : loginParts(r.input);
              const cell = (v?: string) => (v && v !== "N/A" ? v : "-");
              const canOpen = s !== "pending" && !busy && rowLogin(r) !== null;
              const key = rowKey(r);
              const on = !unticked.has(key);
              const waitingAgain = again && rechecking.has(key);
              return (
                <tr
                  key={`${r.lineNumber ?? i}-${r.input}`}
                  className={canOpen ? "canOpen" : undefined}
                  data-ticked={on}
                  // The button's click lands here too. Selecting text in a row should not open it.
                  onClick={canOpen ? () => window.getSelection()?.isCollapsed !== false && onOpen(r) : undefined}
                >
                  {/* A tap that just misses the box must not open the row. */}
                  <td className="cTick" onClick={(e) => e.stopPropagation()}>
                    <label className="tick">
                      <input type="checkbox" aria-label={`Tick ${[login.main, login.sub].filter(Boolean).join(", ")}`} checked={on} onChange={(e) => tick([r], e.target.checked)} />
                    </label>
                  </td>
                  <td>
                    <div className="cMain">
                      {canOpen ? (
                        <button type="button" aria-label={`Open ${[login.main, login.sub].filter(Boolean).join(", ")} in the single tester`}>
                          {login.main}
                        </button>
                      ) : (
                        login.main
                      )}
                    </div>
                    {/* The Portal column is hidden once the rows turn into blocks, so the portal is repeated here for those. */}
                    <div className={portals ? "cSub blockOnly muted" : "cSub muted"}>{login.sub}</div>
                  </td>
                  <td>
                    <div className="cStatus">
                      <Mark status={waitingAgain ? "pending" : s}>{waitingAgain ? "Checking" : s === "working" ? "Working" : s === "failed" ? "Failed" : busy ? "Checking" : "Not checked"}</Mark>
                    </div>
                    <div className="cReason muted">{waitingAgain ? "" : failReason(r.result)}</div>
                    {!stalker && s === "working" && !waitingAgain ? (
                      <button
                        type="button"
                        className="btn cCopy"
                        aria-label={`Copy link for ${[login.main, login.sub].filter(Boolean).join(", ")}`}
                        title="Copy the full login link, to paste into VLC or another player"
                        onClick={(e) => {
                          // The row opens when it is clicked. Copying should not.
                          e.stopPropagation();
                          onCopyLink(xtreamPlaylistLink(parseXtreamFromUrlLine(r.input)));
                        }}
                      >
                        Copy link
                      </button>
                    ) : null}
                  </td>
                  <td>
                    <div className="cDate">{expiryText(r.result)}</div>
                    <div className="cDays muted">{daysText(daysLeft(r.result))}</div>
                  </td>
                  <td>{cell(r.result.maxConnections)}</td>
                  {stalker ? (
                    <>
                      {portals ? (
                        <td>
                          <div>{portal || "-"}</div>
                          <div className="muted">{cell(r.result.portalIp) === "-" ? "" : r.result.portalIp}</div>
                        </td>
                      ) : (
                        <td>
                          <div>{cell(r.result.portalIp)}</div>
                          <div className="muted">{cell(r.result.timezone) === "-" ? "" : r.result.timezone}</div>
                        </td>
                      )}
                      <td>{cell(r.result.channels)}</td>
                    </>
                  ) : (
                    <td>{cell(r.result.timezone)}</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
