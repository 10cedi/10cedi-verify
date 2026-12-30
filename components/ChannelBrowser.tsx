"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { canTag } from "@/lib/macApp";
import { detectPlayer, type Player } from "@/lib/player";

export type Group = { id: string; name: string };
export type Channel = { id: string; name: string; logo?: string };

const ROW = 52;
const OVERSCAN = 8;

function logoSrc(logo?: string): string {
  const raw = (logo || "").trim();
  return raw ? `/api/image?client=1&url=${encodeURIComponent(raw)}` : "";
}

/** Draws only the rows in view, so lists with thousands of channels stay quick. */
function ChannelList({ items, render }: { items: Channel[]; render: (c: Channel) => ReactElement }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [size, setSize] = useState({ w: 0, h: 480 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A new category or search starts at the top again.
  useEffect(() => {
    ref.current?.scrollTo(0, 0);
    setScrollTop(0);
  }, [items]);

  const cols = size.w >= 720 ? 2 : 1;
  const start = Math.max(0, Math.floor(scrollTop / ROW) - OVERSCAN);
  const end = start + Math.ceil(size.h / ROW) + OVERSCAN * 2;
  const total = Math.ceil(items.length / cols) * ROW;

  return (
    <div ref={ref} className="channelScroll" tabIndex={0} aria-label="Channels" onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
      <div style={{ height: total, position: "relative" }}>
        <div className="channelGrid" style={{ top: start * ROW, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: ROW }}>
          {items.slice(start * cols, end * cols).map(render)}
        </div>
      </div>
    </div>
  );
}

export default function ChannelBrowser({
  word,
  groups,
  groupId,
  channels,
  busy,
  waiting = false,
  tags,
  onTag,
  onPick,
  streamUrl,
  onCopy,
}: {
  word: "category" | "genre";
  groups: Group[];
  groupId: string;
  channels: Channel[];
  busy: boolean;
  /** The channel list limit was reached and the request is waiting to go again. */
  waiting?: boolean;
  /** Names of the groups marked as tags for Save to Mac. */
  tags: string[];
  /** Marks or unmarks a group. Left out where Save to Mac is not offered. */
  onTag?: (name: string) => void;
  onPick: (id: string) => void;
  streamUrl?: (channelId: string) => string;
  onCopy?: (url: string) => void;
}) {
  const [groupSearch, setGroupSearch] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("name:asc");
  const [player, setPlayer] = useState<Player | null>(null);
  const plural = word === "category" ? "categories" : "genres";

  useEffect(() => setSearch(""), [groupId]);
  useEffect(() => setPlayer(detectPlayer()), []);

  const groupQuery = useDeferredValue(groupSearch.trim().toLowerCase());
  const shownGroups = useMemo(() => groups.filter((g) => g.name.toLowerCase().includes(groupQuery)), [groups, groupQuery]);

  const query = useDeferredValue(search.trim().toLowerCase());
  const shown = useMemo(() => {
    const [key, dir] = sort.split(":") as ["name" | "id", "asc" | "desc"];
    return channels
      .filter((c) => c.name.toLowerCase().includes(query))
      .sort((a, b) => a[key].localeCompare(b[key], undefined, { numeric: true }) * (dir === "asc" ? 1 : -1));
  }, [channels, query, sort]);

  const group = groups.find((g) => g.id === groupId);
  const note = waiting ? "Too many requests this minute. Waiting to continue…" : busy ? "Loading…" : group ? `${shown.length} in ${group.name}` : `${groups.length} ${plural}`;

  return (
    <section className="panel">
      <div className="panelHead">
        <h2 className="eyebrow">Channels</h2>
        <span className="muted" role="status">{note}</span>
      </div>
      <div className="channelBody">
        {groups.length > 8 ? (
          <input value={groupSearch} onChange={(e) => setGroupSearch(e.target.value)} placeholder={`Search ${plural}`} aria-label={`Search ${plural}`} />
        ) : null}
        <div className="chips" role="group" aria-label={plural}>
          {shownGroups.map((g) => (
            <span key={g.id} className="chipPair">
              <button type="button" className="btn chip" aria-pressed={g.id === groupId} onClick={() => onPick(g.id)} disabled={busy}>
                {g.name}
              </button>
              {onTag && canTag(g.name) ? (
                <button type="button" className="btn tagBtn" aria-pressed={tags.includes(g.name)} aria-label={`Tag ${g.name}`} title={tags.includes(g.name) ? "Remove tag" : "Send as a tag with Save to Mac"} onClick={() => onTag(g.name)}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 3h9l9 9-9 9-9-9z" />
                    <path d="M7.5 7.5h.01" />
                  </svg>
                </button>
              ) : null}
            </span>
          ))}
          {shownGroups.length === 0 ? <span className="muted">No {plural} match.</span> : null}
        </div>

        {onTag && tags.length > 0 ? (
          <div className="chips tagRow" role="group" aria-label="Tags for Save to Mac">
            <span className="muted">Tags</span>
            {tags.map((name) => (
              <button key={name} type="button" className="btn chip" aria-label={`Remove tag ${name}`} onClick={() => onTag(name)}>
                {name} <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
        ) : null}

        {!group ? (
          <p className="muted">Pick a {word} to see its channels.</p>
        ) : (
          <>
            <div className="channelTools">
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search channels" aria-label="Search channels" />
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort channels">
                <option value="name:asc">Name, A to Z</option>
                <option value="name:desc">Name, Z to A</option>
                <option value="id:asc">ID, low to high</option>
                <option value="id:desc">ID, high to low</option>
              </select>
            </div>
            {shown.length > 0 ? (
              <ChannelList
                items={shown}
                render={(ch) => (
                  <div key={ch.id} className="channel">
                    <span className="channelLogo">
                      {ch.logo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={logoSrc(ch.logo)}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ) : null}
                    </span>
                    <span className="channelName" title={ch.name}>
                      {ch.name}
                    </span>
                    <span className="muted channelId">{ch.id}</span>
                    {streamUrl && player ? (
                      <a className="iconBtn" href={player.link(streamUrl(ch.id))} title={`Play in ${player.name}`} aria-label={`Play ${ch.name} in ${player.name}`}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M7 4.5v15l12-7.5z" />
                        </svg>
                      </a>
                    ) : null}
                    {streamUrl && onCopy ? (
                      <button type="button" className="iconBtn" title="Copy stream link" aria-label={`Copy stream link for ${ch.name}`} onClick={() => onCopy(streamUrl(ch.id))}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07L11.5 4.43" />
                          <path d="M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 0 0 7.07 7.07L12.5 19.57" />
                        </svg>
                      </button>
                    ) : null}
                  </div>
                )}
              />
            ) : busy ? null : (
              <p className="muted">{channels.length ? "No channels match." : "No channels found."}</p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
