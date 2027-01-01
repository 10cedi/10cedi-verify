"use client";

import { startTransition, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { EmptyState, Logo, ThemeButton } from "@/components/Brand";
import ChannelBrowser, { type Channel, type Group } from "@/components/ChannelBrowser";
import { BulkResults, FailedResult, SingleResult } from "@/components/Results";
import { ImportBatches, ImportForm, type ImportProgress } from "@/components/BulkImport";
import JumpBar from "@/components/JumpBar";
import Turnstile from "@/components/Turnstile";
import {
  PENDING,
  copyRows,
  filterRows,
  isStalkerResult,
  sortRows,
  ANY_EXPIRY,
  rowKey,
  rowLogin,
  rowStatus,
  type ExpiryFilter,
  type SortState,
  type StatusFilter,
} from "@/lib/results";
import { extractUrls, readCodes, type ReadCode } from "@/lib/base64Codes";
import { makeBatches, parseBulk, stalkerKey, xtreamKey } from "@/lib/bulkImport";
import { appFile, appLink, LINK_MAX_LOGINS, savedLogins } from "@/lib/macApp";
import { isMac } from "@/lib/player";
import type { Base64Operation, BulkRowResult, CheckResult, Mode, RunMode } from "@/lib/types";
import {
  normalizeMac,
  normalizeStalkerUrl,
  normalizeUrl,
  parsePastedLogin,
  parseXtreamFromUrlLine,
  xtreamPlaylistLink,
} from "@/lib/validation";
import { postCheck, postWithWait } from "@/lib/postCheck";

type PlaylistPrefs = {
  xtream: Record<string, { lastCategoryId?: string }>;
  stalker: Record<string, { lastGenreId?: string }>;
};

type XtreamSingleState = { url: string; username: string; password: string };
type StalkerSingleState = { url: string; mac: string };

type XtreamBulkState = { lines: string };
type StalkerBulkState = { url: string; macs: string };

const LS_KEY_V2 = "iptv_checker_v2";
const LS_KEY_V1 = "iptv_checker_v1";
const LS_PLAYLIST_PREFS = "iptv_checker_v2_playlist_prefs";

// The Bulk import tab keeps its pasted list and results under a key of its own, because the list can be large.
const LS_IMPORT = "cedicheck_import_v1";
// Marks an interrupted run as the Bulk import one. A bulk checker run is marked by what it was checking.
const IMPORT_RUN = "import";
const NO_KEYS: ReadonlySet<string> = new Set();
const CONCURRENCY = 5;

type ImportResults = Record<string, CheckResult>;
type CheckType = "xtream" | "stalker";

/** The address endings that open a page: see docs/open-from-the-app.md. */
const APP_PAGES = ["#xtream", "#stalker", "#single", "#bulk"] as const;
type AppPage = (typeof APP_PAGES)[number];

/** How one check ended: with an answer, with the human check asked for again, or stopped before an answer. */
type Outcome = { kind: "result"; result: CheckResult } | { kind: "verify" } | { kind: "stopped" };

/** A row with no answer. Stalker rows carry their two extra fields, which is how a row is known to be one. */
function blankResult(type: CheckType, error: string): CheckResult {
  return {
    ok: false,
    error,
    expiryDate: "N/A",
    maxConnections: "N/A",
    realUrl: "N/A",
    port: "N/A",
    timezone: "N/A",
    ...(type === "stalker" ? { portalIp: "N/A", channels: "N/A" } : {}),
  };
}

/** A result read back from the browser's storage, where anything could have been put. */
function readResult(o: Record<string, unknown>): CheckResult {
  return {
    ok: o["ok"] === true,
    error: typeof o["error"] === "string" ? o["error"] : "",
    expiryDate: typeof o["expiryDate"] === "string" ? o["expiryDate"] : "",
    expiryTs: typeof o["expiryTs"] === "number" ? o["expiryTs"] : undefined,
    maxConnections: typeof o["maxConnections"] === "string" ? o["maxConnections"] : "",
    activeConnections: typeof o["activeConnections"] === "string" ? o["activeConnections"] : undefined,
    realUrl: typeof o["realUrl"] === "string" ? o["realUrl"] : "",
    port: typeof o["port"] === "string" ? o["port"] : "",
    timezone: typeof o["timezone"] === "string" ? o["timezone"] : "",
    portalIp: typeof o["portalIp"] === "string" ? o["portalIp"] : undefined,
    channels: typeof o["channels"] === "string" ? o["channels"] : undefined,
  };
}

/** Row names read back from the browser's storage. */
function readKeys(v: unknown): ReadonlySet<string> {
  return new Set(Array.isArray(v) ? v.filter((k) => typeof k === "string") : []);
}

function emptyResult(): CheckResult {
  return { ok: false, error: "", expiryDate: "", maxConnections: "", realUrl: "", port: "", timezone: "" };
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : "Unknown error.";
}

/** False on touch screens, where putting the cursor in a box can bring up the keyboard. */
function hasMouse(): boolean {
  return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

function asObj(v: unknown): Record<string, unknown> {
  return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
}

export default function HomePage() {
  const [mode, setMode] = useState<Mode>("xtream");
  const [runMode, setRunMode] = useState<RunMode>("single");



  const [xtreamSingle, setXtreamSingle] = useState<XtreamSingleState>({ url: "", username: "", password: "" });
  const [stalkerSingle, setStalkerSingle] = useState<StalkerSingleState>({ url: "", mac: "" });

  const [xtreamBulk, setXtreamBulk] = useState<XtreamBulkState>({ lines: "" });
  const [stalkerBulk, setStalkerBulk] = useState<StalkerBulkState>({ url: "", macs: "" });

  // Base64 decoder state
  const [base64Input, setBase64Input] = useState<string>("");
  const [base64Output, setBase64Output] = useState<string>("");
  const [base64Error, setBase64Error] = useState<string>("");
  const [base64Urls, setBase64Urls] = useState<string[]>([]);
  // Results when several codes are decoded at once (one entry per pasted code).
  const [base64Results, setBase64Results] = useState<ReadCode[]>([]);
  // What a paste of several codes held besides the codes that are shown: lines with no code, and repeated codes.
  const [base64Left, setBase64Left] = useState<{ skipped: number; repeats: number } | null>(null);
  // Links opened since the page loaded, so a long list shows which ones are done.
  const [openedLinks, setOpenedLinks] = useState<ReadonlySet<string>>(() => new Set());
  const [hasInput, setHasInput] = useState<boolean>(false);
  
  // Smart validation state
  const [validationStatus, setValidationStatus] = useState<"empty" | "invalid" | "partial" | "valid">("empty");
  const [detectedType, setDetectedType] = useState<"none" | "base64" | "url" | "xtream" | "stalker">("none");
  const [isFirstTimeUser, setIsFirstTimeUser] = useState<boolean>(false);
  const [showHint, setShowHint] = useState<boolean>(false);
  
  // Base64 operation mode (decode/encode)
  const [base64Operation, setBase64Operation] = useState<Base64Operation>("decode");

  const [busy, setBusy] = useState(false);
  // True while a check is held back by the limit on checks per minute.
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string>("");

  const [singleResult, setSingleResult] = useState<CheckResult>(emptyResult());
  const [bulkResults, setBulkResults] = useState<BulkRowResult[]>([]);
  const [failure, setFailure] = useState<{ mode: Mode; reason: string } | null>(null);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  // What the results belong to, so Copy stays right after the form is edited.
  const [checkedLogin, setCheckedLogin] = useState({ input: "", portalUrl: "" });
  // Kept apart from the single check, which can run while bulk results are still there.
  const [bulkRun, setBulkRun] = useState<{ checkedAt: number | null; portalUrl: string }>({ checkedAt: null, portalUrl: "" });

  // Bulk import: the pasted list, and one result per login in it. Kept apart from the bulk checker's own 50.
  const [importText, setImportText] = useState("");
  const [importResults, setImportResults] = useState<ImportResults>({});
  const [importCheckedAt, setImportCheckedAt] = useState<number | null>(null);
  const [importView, setImportView] = useState<CheckType>("xtream");
  const [importStatus, setImportStatus] = useState<StatusFilter>("all");
  const [importExpiry, setImportExpiry] = useState<ExpiryFilter>(ANY_EXPIRY);
  const [importSort, setImportSort] = useState<SortState>(null);
  const [importUnticked, setImportUnticked] = useState(NO_KEYS);
  const [importUnsaved, setImportUnsaved] = useState(false);
  const importLoadedRef = useRef(false);

  // Field messages wait until the person has pressed Check once, or typed something wrong.
  const [submitted, setSubmitted] = useState(false);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [expiryFilter, setExpiryFilter] = useState<ExpiryFilter>(ANY_EXPIRY);
  const [bulkSort, setBulkSort] = useState<SortState>(null);
  const [bulkUnticked, setBulkUnticked] = useState(NO_KEYS);
  // Rows of either table being checked again that have no new answer yet. After the human check it says what is left.
  const [rechecking, setRechecking] = useState(NO_KEYS);

  const [onMac, setOnMac] = useState(false);
  // The page last asked for by the address. A new object each time, so asking for the same page twice counts.
  const [opened, setOpened] = useState<{ page: AppPage } | null>(null);
  // The logins last sent to the Mac app, kept so they can be downloaded if the app did not open.
  const [sentToMac, setSentToMac] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // Set when the human check ran out in the middle of a bulk run: what was being checked, so the run can carry on.
  const interruptedBulkRef = useRef<string | null>(null);
  const resumeBulkRef = useRef<() => boolean>(() => false);
  // True while a bulk or Bulk import run is going. A ref, because the human check can be passed before the page has drawn again.
  const runningRef = useRef(false);
  const playlistAbortRef = useRef<AbortController | null>(null);

  const [playlistBusy, setPlaylistBusy] = useState(false);
  const [playlistWaiting, setPlaylistWaiting] = useState(false);
  const [playlistError, setPlaylistError] = useState<string>("");

  const [xtreamCats, setXtreamCats] = useState<Group[]>([]);
  const [xtreamCatId, setXtreamCatId] = useState<string>("");
  const [xtreamChannels, setXtreamChannels] = useState<Channel[]>([]);

  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" | "warning" } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string, type: "success" | "error" | "info" | "warning" = "info") => {
    setToast({ message: msg, type });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2500);
  }, []);

  const [stalkerGenres, setStalkerGenres] = useState<Group[]>([]);
  const [stalkerGenreId, setStalkerGenreId] = useState<string>("");
  const [stalkerNoList, setStalkerNoList] = useState(false);
  const [stalkerChannels, setStalkerChannels] = useState<Channel[]>([]);

  // Channel groups of the checked login that Save to Mac sends along as tags.
  const [tags, setTags] = useState<string[]>([]);



  // Proactive verification state
  const [isVerified, setIsVerified] = useState<boolean | null>(null); // null = checking, false = unverified, true = verified
  const [turnstileToken, setTurnstileToken] = useState<string>("");
  const [turnstileError, setTurnstileError] = useState<string>("");
  const [verifying, setVerifying] = useState(false);
  const [turnstileTry, setTurnstileTry] = useState(0);
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";

  const handleMaybeVerifyRequired = useCallback(
    (res: Response, jsonObj: Record<string, unknown>): boolean => {
      if (res.status === 403 && jsonObj["code"] === "human_verification_required") {
        abortRef.current?.abort();
        setBusy(false);
        setPlaylistBusy(false);
        // Instead of redirect, show inline verification
        setIsVerified(false);
        setTurnstileToken("");
        setTurnstileError("");
        return true;
      }
      return false;
    },
    []
  );

  useEffect(() => setOnMac(isMac()), []);

  // Puts the cursor in the address box when the single form opens, and when the window is returned to, so a login can be
  // pasted straight away. Touch screens are left alone, because there it can bring up the keyboard.
  const singleForm = runMode === "single" && (mode === "xtream" || mode === "stalker");
  useEffect(() => {
    if (!singleForm || !hasMouse()) return;
    const focusAddress = () => formRef.current?.querySelector("input")?.focus({ preventScroll: true });
    const onReturn = () => {
      if (document.activeElement === document.body) focusAddress();
    };
    focusAddress();
    window.addEventListener("focus", onReturn);
    return () => window.removeEventListener("focus", onReturn);
  }, [singleForm, mode]);

  // Check verification status on mount (proactive verification)
  useEffect(() => {
    // Skip if no site key configured (local development)
    if (!siteKey) {
      setIsVerified(true);
      return;
    }

    const checkVerification = async () => {
      try {
        const res = await fetch("/api/check-verification");
        const json = await res.json().catch(() => ({}));
        setIsVerified(json.verified === true);
      } catch {
        // On error, assume unverified to be safe
        setIsVerified(false);
      }
    };

    checkVerification();
  }, [siteKey]);

  // Coming back to Bulk import lands where the list was left, for instance after opening a row in the single tester.
  // The place is noted as the list scrolls. Leaving the tab stops the noting before the shorter page can move it.
  const importScroll = useRef(0);
  useLayoutEffect(() => {
    if (mode !== "import") return;
    if (importScroll.current > 0) window.scrollTo(0, importScroll.current);
    const note = () => {
      importScroll.current = window.scrollY;
    };
    window.addEventListener("scroll", note, { passive: true });
    return () => window.removeEventListener("scroll", note);
  }, [mode]);

  // First-time user detection
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hasUsedBase64 = localStorage.getItem("zone_checker_base64_used");
    if (!hasUsedBase64) {
      setIsFirstTimeUser(true);
      setShowHint(true);
      // Auto-hide hint after 8 seconds
      const timer = setTimeout(() => setShowHint(false), 8000);
      return () => clearTimeout(timer);
    }
  }, []);

  // Smart input validation and type detection
  useEffect(() => {
    const trimmed = base64Input.trim();
    
    if (!trimmed) {
      setValidationStatus("empty");
      setDetectedType("none");
      return;
    }

    // Several words pasted: valid when at least one of them is a code. Lines that are not codes are left out on decoding.
    if (/\s/.test(trimmed) && readCodes(trimmed).codes.length > 0) {
      setDetectedType("base64");
      setValidationStatus("valid");
      return;
    }

    // Auto-trim whitespace detection
    const hasWhitespace = /\s/.test(base64Input);
    if (hasWhitespace && trimmed !== base64Input) {
      // Silently clean the input after a brief delay
      const timer = setTimeout(() => {
        setBase64Input(trimmed);
        showToast("Auto-removed extra spaces", "info");
      }, 500);
      return () => clearTimeout(timer);
    }
    
    // Detect input type
    const isUrl = /^https?:\/\//i.test(trimmed);
    const isXtream = isUrl && (/\/get\.php/i.test(trimmed) || trimmed.includes("username=") || trimmed.includes("password="));
    const isStalker = isUrl && (/\/c\/|\/portal/i.test(trimmed) || /[a-f0-9]{2}:[a-f0-9]{2}/i.test(trimmed));
    const isBase64 = /^[A-Za-z0-9+/=_-]+$/.test(trimmed) && trimmed.length >= 4;
    
    // Check if valid Base64
    const isValidBase64 = (str: string): boolean => {
      try {
        const normalized = str.replace(/-/g, "+").replace(/_/g, "/");
        const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");
        atob(padded);
        return true;
      } catch {
        return false;
      }
    };
    
    if (isXtream) {
      setDetectedType("xtream");
      setValidationStatus("invalid");
    } else if (isStalker) {
      setDetectedType("stalker");
      setValidationStatus("invalid");
    } else if (isUrl && !isBase64) {
      setDetectedType("url");
      setValidationStatus("invalid");
    } else if (isBase64) {
      setDetectedType("base64");
      if (isValidBase64(trimmed)) {
        setValidationStatus("valid");
      } else {
        // Check if it's close (partial padding issue)
        const cleanBase64 = trimmed.replace(/[^A-Za-z0-9+/]/g, "");
        if (cleanBase64.length >= trimmed.length * 0.8) {
          setValidationStatus("partial");
        } else {
          setValidationStatus("invalid");
        }
      }
    } else {
      setDetectedType("none");
      setValidationStatus("invalid");
    }
  }, [base64Input, showToast]);

  const acceptToken = useCallback((token: string) => {
    setTurnstileToken(token);
    setTurnstileError("");
  }, []);

  const rejectToken = useCallback((message: string) => {
    setTurnstileError(message);
    setTurnstileToken("");
  }, []);

  // Submit verification when token is received
  useEffect(() => {
    if (!turnstileToken || verifying) return;

    const submitVerification = async () => {
      setVerifying(true);
      try {
        const res = await fetch("/api/verify-human", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-ZoneNew-Client": "1" },
          body: JSON.stringify({ token: turnstileToken }),
        });
        const json = await res.json().catch(() => ({}));

        if (res.ok && json.ok === true) {
          // A token works once. Left in place, it would be sent again straight away.
          setTurnstileToken("");
          setIsVerified(true);
          setTurnstileError("");
          showToast(resumeBulkRef.current() ? "Thanks. Carrying on with the rest." : "Thanks, you can check logins now.", "success");
        } else {
          throw new Error(json.error || "Verification failed.");
        }
      } catch (e: unknown) {
        setTurnstileError(e instanceof Error ? e.message : "Verification failed.");
        setTurnstileToken("");
      } finally {
        setVerifying(false);
      }
    };

    submitVerification();
  }, [turnstileToken, verifying, showToast]);

  useEffect(() => {
    try {
      const rawV2 = localStorage.getItem(LS_KEY_V2);
      const rawV1 = rawV2 ? null : localStorage.getItem(LS_KEY_V1);
      const raw = rawV2 || rawV1;
      if (!raw) return;
      const parsed = JSON.parse(raw);

      const p = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};

      const m = p["mode"];
      if (m === "xtream" || m === "stalker" || m === "import") setMode(m);

      const rm = p["runMode"];
      if (rm === "single" || rm === "bulk") setRunMode(rm);

      const xs = p["xtreamSingle"];
      if (typeof xs === "object" && xs !== null) {
        const o = xs as Record<string, unknown>;
        setXtreamSingle({
          url: typeof o["url"] === "string" ? o["url"] : "",
          username: typeof o["username"] === "string" ? o["username"] : "",
          password: typeof o["password"] === "string" ? o["password"] : "",
        });
      }

      const ss = p["stalkerSingle"];
      if (typeof ss === "object" && ss !== null) {
        const o = ss as Record<string, unknown>;
        setStalkerSingle({
          url: typeof o["url"] === "string" ? o["url"] : "",
          mac: typeof o["mac"] === "string" ? o["mac"] : "",
        });
      }

      const xb = p["xtreamBulk"];
      if (typeof xb === "object" && xb !== null) {
        const o = xb as Record<string, unknown>;
        setXtreamBulk({ lines: typeof o["lines"] === "string" ? o["lines"] : "" });
      }

      const sb = p["stalkerBulk"];
      if (typeof sb === "object" && sb !== null) {
        const o = sb as Record<string, unknown>;
        setStalkerBulk({
          url: typeof o["url"] === "string" ? o["url"] : "",
          macs: typeof o["macs"] === "string" ? o["macs"] : "",
        });
      }

      const sr = p["singleResult"];
      if (typeof sr === "object" && sr !== null) setSingleResult(readResult(sr as Record<string, unknown>));

      if (typeof p["checkedAt"] === "number") setCheckedAt(p["checkedAt"]);
      const cl = asObj(p["checkedLogin"]);
      if (typeof cl["input"] === "string" && typeof cl["portalUrl"] === "string") {
        setCheckedLogin({ input: cl["input"], portalUrl: cl["portalUrl"] });
      }
      // Results saved before bulkRun existed kept these two with the single check.
      const run = typeof p["bulkRun"] === "object" && p["bulkRun"] !== null ? asObj(p["bulkRun"]) : { checkedAt: p["checkedAt"], portalUrl: cl["portalUrl"] };
      setBulkRun({
        checkedAt: typeof run["checkedAt"] === "number" ? run["checkedAt"] : null,
        portalUrl: typeof run["portalUrl"] === "string" ? run["portalUrl"] : "",
      });

      const br = p["bulkResults"];
      if (Array.isArray(br)) {
        const next: BulkRowResult[] = [];
        for (const item of br) {
          if (typeof item !== "object" || item === null) continue;
          const o = item as Record<string, unknown>;
          const resultRaw = o["result"];
          if (typeof resultRaw !== "object" || resultRaw === null) continue;
          next.push({
            lineNumber: typeof o["lineNumber"] === "number" ? o["lineNumber"] : undefined,
            input: typeof o["input"] === "string" ? o["input"] : "",
            result: readResult(resultRaw as Record<string, unknown>),
          });
        }
        setBulkResults(next);
        setBulkUnticked(readKeys(p["bulkUnticked"]));
      }

      // Best-effort migration: if we loaded v1, immediately save into v2.
      if (rawV1) {
        try {
          localStorage.setItem(LS_KEY_V2, JSON.stringify(parsed));
        } catch {
          // ignore
        }
      }
    } catch {
      // Ignore corrupt storage
    }
  }, []);

  // The Bulk import list and its results come back after a reload, like everything else on the page.
  useEffect(() => {
    importLoadedRef.current = true;
    try {
      const p = asObj(JSON.parse(localStorage.getItem(LS_IMPORT) || "null"));
      if (typeof p["text"] === "string") setImportText(p["text"]);
      if (typeof p["checkedAt"] === "number") setImportCheckedAt(p["checkedAt"]);
      if (p["view"] === "stalker") setImportView("stalker");
      const results: ImportResults = {};
      for (const [key, value] of Object.entries(asObj(p["results"]))) {
        if (typeof value === "object" && value !== null) results[key] = readResult(value as Record<string, unknown>);
      }
      setImportResults(results);
      setImportUnticked(readKeys(p["unticked"]));
    } catch {
      // Ignore corrupt storage
    }
  }, []);

  // The Mac app picks the page with the end of the address: #xtream, #stalker, #single or #bulk
  // (docs/open-from-the-app.md). This comes after the saved page is read back, so the address wins. The ending is then
  // removed, so the same one works again next time.
  useEffect(() => {
    const openPage = () => {
      const page = APP_PAGES.find((ending) => ending === window.location.hash);
      if (!page) return;
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      if (busy) {
        showToast("A check is still running. Stop it or let it finish first.", "info");
        return;
      }
      if (page === "#bulk") setMode("import");
      else {
        // #single does not name a type, so it stays on the one used last. Older versions of the app send it.
        if (page === "#single") setMode((now) => (now === "stalker" ? now : "xtream"));
        else setMode(page === "#stalker" ? "stalker" : "xtream");
        setRunMode("single");
      }
      setOpened({ page });
    };
    openPage();
    window.addEventListener("hashchange", openPage);
    return () => window.removeEventListener("hashchange", openPage);
  }, [busy, showToast]);

  // Runs once the page picked above is drawn. An old bulk list is selected, so pasting a new one replaces it.
  useEffect(() => {
    if (!opened || !hasMouse()) return;
    if (opened.page !== "#bulk") formRef.current?.querySelector("input")?.focus({ preventScroll: true });
    else {
      const box = document.querySelector<HTMLTextAreaElement>("#importBox");
      box?.focus({ preventScroll: true });
      box?.select();
    }
    window.scrollTo(0, 0);
  }, [opened]);

  // Saved a moment after the last change: a run adds results several times a second, and the list can be long.
  useEffect(() => {
    if (!importLoadedRef.current) return;
    const timer = window.setTimeout(() => {
      try {
        if (!importText && Object.keys(importResults).length === 0) localStorage.removeItem(LS_IMPORT);
        else localStorage.setItem(LS_IMPORT, JSON.stringify({ text: importText, results: importResults, checkedAt: importCheckedAt, view: importView, unticked: [...importUnticked] }));
        setImportUnsaved(false);
      } catch {
        // Too big for the browser's storage, or storage is blocked. The list still works until the page is closed.
        setImportUnsaved(importText.length > 0);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [importText, importResults, importCheckedAt, importView, importUnticked]);

  function stopBulk() {
    abortRef.current?.abort();
  }

  async function runPool<T>(items: T[], concurrency: number, worker: (item: T, idx: number) => Promise<void>) {
    // Concurrency-limited worker pool.
    // Keeps bulk checks fast but prevents browser/serverless overload.
    const pool = new Set<Promise<void>>();

    for (let i = 0; i < items.length; i++) {
      const p = worker(items[i], i)
        .catch(() => {
          // worker is responsible for recording errors into results
        })
        .finally(() => {
          pool.delete(p);
        });

      pool.add(p);
      if (pool.size >= concurrency) {
        await Promise.race(pool);
      }
    }

    await Promise.all(pool);
  }

  useEffect(() => {
    const payload = {
      mode,
      runMode,
      xtreamSingle,
      stalkerSingle,
      xtreamBulk,
      stalkerBulk,
      singleResult,
      bulkResults,
      checkedAt,
      checkedLogin,
      bulkRun,
      bulkUnticked: [...bulkUnticked],
    };
    try {
      localStorage.setItem(LS_KEY_V2, JSON.stringify(payload));
    } catch {
      // storage may be blocked
    }
  }, [mode, runMode, xtreamSingle, stalkerSingle, xtreamBulk, stalkerBulk, singleResult, bulkResults, checkedAt, checkedLogin, bulkRun, bulkUnticked]);

  // Base64 decode functions - intelligent extraction and decoding
  // paste.sh URLs always start with "aHR0cHM6Ly9wYXN0ZS5z" (https://paste.s)
  const PASTESH_SIGNATURE = "aHR0cHM6Ly9wYXN0ZS5z";

  function cleanInvalidBase64Chars(input: string): string {
    // Keep only valid Base64 characters
    // Standard: A-Za-z0-9+/  URL-safe: A-Za-z0-9-_
    return input.replace(/[^A-Za-z0-9+\/_=-]/g, "");
  }

  function isValidBase64(str: string): boolean {
    // Check if string can be decoded
    try {
      const normalized = normalizeBase64(str);
      atob(normalized);
      return true;
    } catch {
      return false;
    }
  }

  function extractBase64FromMessyInput(input: string): string | null {
    // Remove all whitespace, newlines
    const cleaned = input.replace(/\s+/g, "");
    
    // Strategy 1: Look for paste.sh signature and extract from there
    const pasteShIndex = cleaned.indexOf(PASTESH_SIGNATURE);
    if (pasteShIndex !== -1) {
      // Start from the signature, extract valid base64 characters only
      let base64Candidate = "";
      let paddingCount = 0;
      for (let i = pasteShIndex; i < cleaned.length; i++) {
        const char = cleaned[i];
        // Valid base64 chars: A-Z, a-z, 0-9, +, /, -, _, =
        if (/[A-Za-z0-9+\/_=-]/.test(char)) {
          base64Candidate += char;
          // Track padding - once we see =, we're at the end of base64
          if (char === "=") {
            paddingCount++;
            // Base64 can have 0, 1, or 2 padding chars at the end
            // After we've collected padding, we're done
            if (paddingCount >= 2) break;
            // Check if next char is also padding or non-base64
            const nextChar = cleaned[i + 1];
            if (nextChar !== "=" && !/[A-Za-z0-9+\/_-]/.test(nextChar)) {
              break;
            }
          }
        } else {
          // Stop at first invalid character
          break;
        }
      }
      
      if (base64Candidate.length >= 8 && isValidBase64(base64Candidate)) {
        return base64Candidate;
      }
    }
    
    // Strategy 2: Find paste.sh signature inside long sequences and extract valid base64
    // This handles cases like "SometextaHR0cHM6Ly9wYXN0ZS5zaC95am0zazltMmc="
    const base64Chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=_-";
    let currentSequence = "";
    let bestValidSequence: string | null = null;
    
    for (let i = 0; i < cleaned.length; i++) {
      const char = cleaned[i];
      if (base64Chars.includes(char)) {
        currentSequence += char;
      } else {
        // End of sequence, process it
        if (currentSequence.length >= 8) {
          // Check if this sequence contains the paste.sh signature
          const sigIndex = currentSequence.indexOf(PASTESH_SIGNATURE);
          if (sigIndex !== -1) {
            // Extract from signature to end, stopping at padding
            let candidate = "";
            let paddingSeen = false;
            for (let j = sigIndex; j < currentSequence.length; j++) {
              const c = currentSequence[j];
              if (c === "=") paddingSeen = true;
              if (paddingSeen && c !== "=") break;
              candidate += c;
            }
            if (candidate.length >= 8 && isValidBase64(candidate)) {
              // This is a paste.sh URL - prioritize it
              return candidate;
            }
          }
          // Also check if the whole sequence is valid
          if (isValidBase64(currentSequence)) {
            if (!bestValidSequence || currentSequence.length > bestValidSequence.length) {
              bestValidSequence = currentSequence;
            }
          }
        }
        currentSequence = "";
      }
    }
    
    // Check the last sequence
    if (currentSequence.length >= 8) {
      const sigIndex = currentSequence.indexOf(PASTESH_SIGNATURE);
      if (sigIndex !== -1) {
        let candidate = "";
        let paddingSeen = false;
        for (let j = sigIndex; j < currentSequence.length; j++) {
          const c = currentSequence[j];
          if (c === "=") paddingSeen = true;
          if (paddingSeen && c !== "=") break;
          candidate += c;
        }
        if (candidate.length >= 8 && isValidBase64(candidate)) {
          return candidate;
        }
      }
      if (isValidBase64(currentSequence)) {
        if (!bestValidSequence || currentSequence.length > bestValidSequence.length) {
          bestValidSequence = currentSequence;
        }
      }
    }
    
    if (bestValidSequence) return bestValidSequence;
    
    // Strategy 3: Fallback - try regex pattern matching for any long sequences
    const base64Pattern = /[A-Za-z0-9+\/_-]{8,}(?:=[=]{0,2})?/g;
    const matches = cleaned.match(base64Pattern);
    
    if (matches && matches.length > 0) {
      // Sort by length descending and return longest
      const sorted = matches.sort((a, b) => b.length - a.length);
      const cleaned = cleanInvalidBase64Chars(sorted[0]);
      if (isValidBase64(cleaned)) return cleaned;
    }
    
    return null;
  }

  function normalizeBase64(input: string): string {
    // Convert URL-safe Base64 to standard Base64
    let normalized = input.replace(/-/g, "+").replace(/_/g, "/");
    
    // Add padding if missing
    const padLength = (4 - (normalized.length % 4)) % 4;
    normalized += "=".repeat(padLength);
    
    return normalized;
  }

  function decodeBase64(input: string): { decoded: string; urls: string[]; extractedBase64: string } {
    // Step 1: Extract Base64 from messy input
    const extractedBase64 = extractBase64FromMessyInput(input);
    if (!extractedBase64) throw new Error("No valid Base64 found in input");
    
    // Step 2: Normalize (handle URL-safe Base64)
    const normalized = normalizeBase64(extractedBase64);
    
    // Step 3: Decode
    let decoded: string;
    let binary: string;
    try {
      binary = atob(normalized);
    } catch {
      throw new Error("Invalid Base64 string - extraction found: " + extractedBase64.slice(0, 20) + "...");
    }
    try {
      decoded = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
    } catch {
      // Not UTF-8, so show each byte as one character.
      decoded = binary;
    }
    
    // Step 4: Extract URLs from decoded content
    const urls = extractUrls(decoded);
    
    return { decoded, urls, extractedBase64 };
  }

  /**
   * Decodes a paste of more than one word: several codes, or a code with other words around it.
   * Only what reads as a code is shown. Says false when it found none, so the caller can try the paste as one code.
   */
  function decodeSeveral(input: string): boolean {
    if (!/\s/.test(input.trim())) return false;
    const read = readCodes(input);
    if (read.codes.length === 0) return false;
    setBase64Left(read.skipped || read.repeats ? { skipped: read.skipped, repeats: read.repeats } : null);
    if (read.codes.length === 1) {
      setBase64Output(read.codes[0].decoded);
      setBase64Urls(read.codes[0].urls);
      showToast("Decoded successfully!", "success");
    } else {
      setBase64Results(read.codes);
      showToast(`Decoded ${read.codes.length} codes`, "success");
    }
    return true;
  }

  // Decode one code, or several at once.
  function runDecode(input: string) {
    setBase64Error("");
    setBase64Output("");
    setBase64Urls([]);
    setBase64Results([]);
    setBase64Left(null);

    if (decodeSeveral(input)) return;

    try {
      const result = decodeBase64(input);
      setBase64Output(result.decoded);
      setBase64Urls(result.urls);
      showToast("Decoded successfully!", "success");
    } catch (e) {
      setBase64Error(e instanceof Error ? e.message : "Decode failed");
      showToast("Decode failed", "error");
    }
  }

  function handleBase64Decode() {
    // Mark user as having used Base64 feature
    if (typeof window !== "undefined") {
      localStorage.setItem("zone_checker_base64_used", "true");
      setIsFirstTimeUser(false);
      setShowHint(false);
    }
    runDecode(base64Input);
  }

  // URL validation for encoding mode - only paste.sh URLs allowed
  function isValidUrl(str: string): boolean {
    try {
      const url = new URL(str.trim());
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }

  // Check if URL is a paste.sh URL
  function isPasteShUrl(str: string): boolean {
    try {
      const url = new URL(str.trim());
      return url.hostname === "paste.sh" || url.hostname.endsWith(".paste.sh");
    } catch {
      return false;
    }
  }

  // Extract paste.sh URLs from multi-line input (one per line)
  function extractPasteShUrlsFromLines(input: string): { valid: string[]; invalid: number[]; nonPasteSh: number[] } {
    const lines = input.split("\n").map((line, index) => ({ line: line.trim(), index }));
    const valid: string[] = [];
    const invalid: number[] = [];
    const nonPasteSh: number[] = [];
    
    for (const { line, index } of lines) {
      if (!line) continue; // Skip empty lines
      
      if (!isValidUrl(line)) {
        invalid.push(index + 1); // 1-based line numbers for user feedback
      } else if (!isPasteShUrl(line)) {
        nonPasteSh.push(index + 1); // Track non-paste.sh URLs
      } else {
        valid.push(line);
      }
    }
    
    return { valid, invalid, nonPasteSh };
  }

  // Encode text to Base64 (URL-safe)
  function encodeToBase64(text: string): string {
    // Use btoa for basic encoding, handle UTF-8 properly
    try {
      // For UTF-8 support, encode to bytes first
      const utf8Bytes = new TextEncoder().encode(text);
      const binaryString = Array.from(utf8Bytes)
        .map((byte) => String.fromCharCode(byte))
        .join("");
      const base64 = btoa(binaryString);
      // Convert to URL-safe Base64 (replace + with -, / with _, remove padding)
      return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    } catch (e) {
      throw new Error("Failed to encode to Base64: " + (e instanceof Error ? e.message : "Unknown error"));
    }
  }

  // Handle Base64 encoding (supports multiple paste.sh URLs, one per line)
  function handleBase64Encode(input = base64Input) {
    // Mark user as having used Base64 feature
    if (typeof window !== "undefined") {
      localStorage.setItem("zone_checker_base64_used", "true");
      setIsFirstTimeUser(false);
      setShowHint(false);
    }
    
    setBase64Error("");
    setBase64Output("");
    setBase64Urls([]);
    setBase64Results([]);
    setBase64Left(null);

    const trimmedInput = input.trim();
    
    if (!trimmedInput) {
      setBase64Error("Please enter paste.sh URLs to encode");
      showToast("Nothing to encode", "error");
      return;
    }
    
    // Single line mode
    if (!trimmedInput.includes("\n")) {
      // Check if it's a valid URL first
      if (!isValidUrl(trimmedInput)) {
        setBase64Error("Invalid URL format. Please enter a valid paste.sh URL.");
        showToast("Invalid URL format", "error");
        return;
      }
      
      // Check if it's a paste.sh URL
      if (!isPasteShUrl(trimmedInput)) {
        setBase64Error("Only paste.sh URLs are accepted. Please paste your content to paste.sh first, then encode the paste.sh link here.");
        showToast("Use paste.sh URLs only - paste your content to paste.sh first", "warning");
        return;
      }
      
      // Encode the paste.sh URL
      try {
        const encoded = encodeToBase64(trimmedInput);
        setBase64Output(encoded);
        showToast("paste.sh URL encoded successfully!", "success");
      } catch (e) {
        setBase64Error(e instanceof Error ? e.message : "Encoding failed");
        showToast("Encoding failed", "error");
      }
      return;
    }
    
    // Multi-line mode: validate each line as paste.sh URL
    const { valid, invalid, nonPasteSh } = extractPasteShUrlsFromLines(trimmedInput);
    
    if (invalid.length > 0) {
      const lineStr = invalid.length === 1 ? `line ${invalid[0]}` : `lines ${invalid.join(", ")}`;
      setBase64Error(`Invalid URL(s) at ${lineStr}. Please enter one valid paste.sh URL per line.`);
      showToast(`Invalid URL at ${lineStr}`, "error");
      return;
    }
    
    if (nonPasteSh.length > 0) {
      const lineStr = nonPasteSh.length === 1 ? `line ${nonPasteSh[0]}` : `lines ${nonPasteSh.join(", ")}`;
      setBase64Error(`Non-paste.sh URL(s) at ${lineStr}. Only paste.sh URLs are accepted. Please paste your content to paste.sh first, then encode the paste.sh link here.`);
      showToast(`Use paste.sh URLs only - paste your content to paste.sh first`, "warning");
      return;
    }
    
    if (valid.length === 0) {
      setBase64Error("No valid paste.sh URLs found. Please enter at least one paste.sh URL.");
      showToast("No valid paste.sh URLs", "error");
      return;
    }
    
    // Encode each paste.sh URL
    try {
      const encodedLines = valid.map((url) => encodeToBase64(url));
      setBase64Output(encodedLines.join("\n"));
      showToast(`Encoded ${valid.length} paste.sh URL${valid.length > 1 ? "s" : ""} successfully!`, "success");
    } catch (e) {
      setBase64Error(e instanceof Error ? e.message : "Encoding failed");
      showToast("Encoding failed", "error");
    }
  }

  // Main handler that routes to decode or encode based on mode
  function handleBase64Process() {
    if (base64Operation === "decode") {
      handleBase64Decode();
    } else {
      handleBase64Encode();
    }
  }

  function openLink(url: string) {
    // Apple keeps window.open links inside a Safari web app. "noopener" and "noreferrer" are left out because they may
    // send them to the default browser instead. What they did is done by hand: the new window's way back to this page
    // is cut, and for the moment of opening the page is set to tell other websites nothing about where a visitor
    // came from. The second tag puts the usual rule back, since taking a tag away does not.
    const rule = (content: string) => {
      const tag = document.createElement("meta");
      tag.name = "referrer";
      tag.content = content;
      document.head.appendChild(tag);
      return tag;
    };
    const quiet = rule("no-referrer");
    let opened: Window | null = null;
    try {
      opened = window.open(url, "_blank");
    } finally {
      const usual = rule("strict-origin-when-cross-origin");
      quiet.remove();
      usual.remove();
    }
    if (opened) opened.opener = null;
    setOpenedLinks((was) => new Set(was).add(url));
  }

  // Smart paste handler - detects content type and auto-processes based on operation mode
  async function smartPasteAndDecode() {
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      // Browsers decide whether a page may read the clipboard, and Safari asks with a small Paste bubble each time.
      // The keyboard paste needs no permission and does the same as this button, so the cursor is put in the box for it.
      setBase64Error(`Your browser did not let the page read the clipboard. ${onMac ? "Press ⌘V to paste here instead." : "Paste into the box instead."}`);
      showToast("Clipboard access denied", "error");
      document.getElementById("base64-input")?.focus();
      return;
    }
    if (!text || !text.trim()) {
      setBase64Error("Clipboard is empty.");
      return;
    }
    takePasted(text);
  }

  /** What the Paste button and a keyboard paste into the empty box both do: put the text in and decode or encode it. */
  function takePasted(text: string) {
    {
      // Mark user as having used Base64 feature
      try {
        localStorage.setItem("zone_checker_base64_used", "true");
      } catch {
        // storage may be blocked
      }
      setIsFirstTimeUser(false);
      
      // Smart detection: check if pasted content is a URL instead of Base64
      const trimmed = text.trim();
      const isXtreamUrl = /^https?:\/\//i.test(trimmed) && (/\/get\.php/i.test(trimmed) || trimmed.includes("username="));
      const isStalkerUrl = /^https?:\/\//i.test(trimmed) && (/\/c\/|\/portal/i.test(trimmed) || /[a-f0-9]{2}:[a-f0-9]{2}/i.test(trimmed));
      
      if (isXtreamUrl) {
        setBase64Input(trimmed);
        setHasInput(true);
        setBase64Error("This looks like an Xtream URL. Switch to 'Xtream' mode above to check it.");
        showToast("URL detected - switch to Xtream mode", "warning");
        return;
      }
      
      if (isStalkerUrl) {
        setBase64Input(trimmed);
        setHasInput(true);
        setBase64Error("This looks like a Stalker URL. Switch to 'Stalker' mode above to check it.");
        showToast("URL detected - switch to Stalker mode", "warning");
        return;
      }
      
      setBase64Input(text);
      setHasInput(true);
      setBase64Error("");
      setBase64Output("");
      setBase64Urls([]);
      setBase64Results([]);
      setBase64Left(null);

      // If in encode mode and content looks like paste.sh URL(s), offer to encode
      if (base64Operation === "encode") {
        const lines = text.split("\n").filter((line) => line.trim());
        const allLinesAreUrls = lines.every((line) => isValidUrl(line.trim()));
        const allLinesArePasteSh = lines.every((line) => isPasteShUrl(line.trim()));
        
        // If URLs are valid but not paste.sh, warn user
        if (allLinesAreUrls && !allLinesArePasteSh && lines.length > 0) {
          setBase64Input(text);
          setHasInput(true);
          setBase64Error("Only paste.sh URLs are accepted. Please paste your content to paste.sh first, then encode the paste.sh link here.");
          showToast("Use paste.sh URLs only - paste your content to paste.sh first", "warning");
          return;
        }
        
        if (allLinesArePasteSh && lines.length > 0) {
          // Auto-encode paste.sh URLs
          handleBase64Encode(text);
          return;
        }
        
        // Not valid URLs
        if (lines.length > 0) {
          setBase64Input(text);
          setHasInput(true);
          setBase64Error("Invalid URL format. Please enter valid paste.sh URLs.");
          showToast("Invalid URL format", "error");
          return;
        }
        
        showToast("Pasted from clipboard! Press Encode to convert.", "info");
        return;
      }
      
      // Decode mode: auto-decode one or many codes.
      if (!decodeSeveral(text)) {
        try {
          const result = decodeBase64(text);
          setBase64Output(result.decoded);
          setBase64Urls(result.urls);
          showToast("Pasted and decoded successfully!", "success");
        } catch {
          // Not valid Base64, just show pasted confirmation
          showToast("Pasted from clipboard!", "info");
        }
      }
    }
  }

  function readPlaylistPrefs(): PlaylistPrefs {
    // Separate localStorage key to remember last selected category/genre per server. Reset clears it.
    try {
      const raw = localStorage.getItem(LS_PLAYLIST_PREFS);
      if (!raw) return { xtream: {}, stalker: {} };
      const p = JSON.parse(raw);
      return {
        xtream: typeof p?.xtream === "object" && p?.xtream ? p.xtream : {},
        stalker: typeof p?.stalker === "object" && p?.stalker ? p.stalker : {},
      };
    } catch {
      return { xtream: {}, stalker: {} };
    }
  }

  function writePlaylistPrefs(next: PlaylistPrefs) {
    try {
      localStorage.setItem(LS_PLAYLIST_PREFS, JSON.stringify(next));
    } catch {
      // ignore
    }
  }

  // The channel list, Play and copy links belong to the login that was checked.
  // The form may have been edited since, so they never read it.
  type XtreamLogin = { url: string; username: string; password: string };
  type StalkerLogin = { url: string; mac: string };

  function checkedXtream(): XtreamLogin {
    try {
      return parseXtreamFromUrlLine(checkedLogin.input);
    } catch {
      // Nothing has been checked yet, so there is no channel list to belong to anything.
      return { url: "", username: "", password: "" };
    }
  }

  function checkedStalker(): StalkerLogin {
    return { url: checkedLogin.portalUrl, mac: checkedLogin.input };
  }

  /** Starts a channel list request, dropping any that is still running. */
  function newPlaylistSignal(): AbortSignal {
    playlistAbortRef.current?.abort();
    playlistAbortRef.current = new AbortController();
    return playlistAbortRef.current.signal;
  }

  const resetPlaylistState = useCallback(() => {
    playlistAbortRef.current?.abort();
    setPlaylistBusy(false);
    setPlaylistWaiting(false);
    setPlaylistError("");
    setXtreamCats([]);
    setXtreamCatId("");
    setXtreamChannels([]);
    setStalkerGenres([]);
    setStalkerNoList(false);
    setStalkerChannels([]);
    setStalkerGenreId("");
    setTags([]);
  }, []);

  useEffect(() => {
    setSubmitted(false);
    resetPlaylistState();
  }, [mode, runMode, resetPlaylistState]);

  /** Ends a channel list request: quietly if it was dropped, with a message otherwise. */
  function playlistDone(signal: AbortSignal, e?: unknown) {
    if (signal.aborted) return;
    if (e !== undefined) setPlaylistError(errMsg(e));
    setPlaylistWaiting(false);
    setPlaylistBusy(false);
  }

  async function loadXtreamCategories(login: XtreamLogin = checkedXtream()) {
    // Loads Xtream live categories. If we have a remembered categoryId for this server,
    // we auto-select it and immediately load channels to reduce clicks.
    const signal = newPlaylistSignal();
    setPlaylistError("");
    setPlaylistBusy(true);
    try {
      const res = await postWithWait("/api/playlist/xtream", login, setPlaylistWaiting, signal);
      const json: unknown = await res.json().catch(() => ({}));
      const obj = asObj(json);
      if (handleMaybeVerifyRequired(res, obj)) return;
      if (!res.ok || obj["ok"] !== true) throw new Error(typeof obj["error"] === "string" ? String(obj["error"]) : "Failed to load categories.");

      const cats = Array.isArray(obj["categories"]) ? (obj["categories"] as Group[]) : [];
      setXtreamCats(cats);
      setXtreamChannels([]);
      setXtreamCatId("");

      const last = readPlaylistPrefs().xtream?.[`${login.url}|${login.username}`]?.lastCategoryId;
      if (last && cats.some((c) => c.id === last)) {
        setXtreamCatId(last);
        await loadXtreamChannels(last, login);
        return;
      }
      playlistDone(signal);
    } catch (e: unknown) {
      playlistDone(signal, e);
    }
  }

  async function loadXtreamChannels(categoryId: string, login: XtreamLogin = checkedXtream()) {
    // Loads live channels for a specific Xtream category.
    const signal = newPlaylistSignal();
    setPlaylistError("");
    setPlaylistBusy(true);
    try {
      const res = await postWithWait("/api/playlist/xtream", { ...login, categoryId }, setPlaylistWaiting, signal);
      const json: unknown = await res.json().catch(() => ({}));
      const obj = asObj(json);
      if (handleMaybeVerifyRequired(res, obj)) return;
      if (!res.ok || obj["ok"] !== true) throw new Error(typeof obj["error"] === "string" ? String(obj["error"]) : "Failed to load channels.");

      const chans = Array.isArray(obj["channels"]) ? (obj["channels"] as Channel[]) : [];
      setXtreamChannels(chans);

      const key = `${login.url}|${login.username}`;
      const prefs = readPlaylistPrefs();
      prefs.xtream[key] = { ...(prefs.xtream[key] || {}), lastCategoryId: categoryId };
      writePlaylistPrefs(prefs);
      playlistDone(signal);
    } catch (e: unknown) {
      playlistDone(signal, e);
    }
  }

  async function loadStalkerGenres(login: StalkerLogin = checkedStalker()) {
    // Loads Stalker genres. If we have a remembered genreId for this portal+MAC,
    // we auto-select it and load the first page.
    const signal = newPlaylistSignal();
    setPlaylistError("");
    setPlaylistBusy(true);
    try {
      const res = await postWithWait("/api/playlist/stalker", login, setPlaylistWaiting, signal);
      const json: unknown = await res.json().catch(() => ({}));
      const obj = asObj(json);
      if (handleMaybeVerifyRequired(res, obj)) return;
      if (!res.ok || obj["ok"] !== true) throw new Error(typeof obj["error"] === "string" ? String(obj["error"]) : "Failed to load genres.");

      const genres = Array.isArray(obj["genres"]) ? (obj["genres"] as Group[]) : [];
      setStalkerGenres(genres);
      setStalkerNoList(genres.length === 0);
      setStalkerChannels([]);
      setStalkerGenreId("");

      const last = readPlaylistPrefs().stalker?.[`${login.url}|${login.mac}`]?.lastGenreId;
      if (last && genres.some((g) => g.id === last)) {
        setStalkerGenreId(last);
        await loadStalkerChannels(last, login);
        return;
      }
      playlistDone(signal);
    } catch (e: unknown) {
      playlistDone(signal, e);
    }
  }

  async function loadStalkerChannels(genreId: string, login: StalkerLogin = checkedStalker()) {
    // Loads Stalker channels for a genre.
    // The API consolidates pagination server-side so the UI can show a single long list.
    const signal = newPlaylistSignal();
    setPlaylistError("");
    setPlaylistBusy(true);
    try {
      const res = await postWithWait("/api/playlist/stalker", { ...login, genreId, all: true }, setPlaylistWaiting, signal);
      const json: unknown = await res.json().catch(() => ({}));
      const obj = asObj(json);
      if (handleMaybeVerifyRequired(res, obj)) return;
      if (!res.ok || obj["ok"] !== true) throw new Error(typeof obj["error"] === "string" ? String(obj["error"]) : "Failed to load channels.");

      const chans = Array.isArray(obj["channels"]) ? (obj["channels"] as Channel[]) : [];
      startTransition(() => {
        setStalkerChannels(chans);
      });

      const key = `${login.url}|${login.mac}`;
      const prefs = readPlaylistPrefs();
      prefs.stalker[key] = { ...(prefs.stalker[key] || {}), lastGenreId: genreId };
      writePlaylistPrefs(prefs);
      playlistDone(signal);
    } catch (e: unknown) {
      playlistDone(signal, e);
    }
  }

  const xtreamSingleErrors = useMemo(() => {
    const errs: string[] = [];
    try {
      normalizeUrl(xtreamSingle.url);
    } catch (e: unknown) {
      errs.push(e instanceof Error ? e.message : "Invalid URL.");
    }
    if (!xtreamSingle.username.trim()) errs.push("Username is required.");
    if (!xtreamSingle.password.trim()) errs.push("Password is required.");
    return errs;
  }, [xtreamSingle.url, xtreamSingle.username, xtreamSingle.password]);

  const stalkerSingleErrors = useMemo(() => {
    const errs: string[] = [];
    try {
      normalizeStalkerUrl(stalkerSingle.url);
    } catch (e: unknown) {
      errs.push(e instanceof Error ? e.message : "Invalid URL.");
    }
    try {
      normalizeMac(stalkerSingle.mac);
    } catch (e: unknown) {
      errs.push(e instanceof Error ? e.message : "Invalid MAC.");
    }
    return errs;
  }, [stalkerSingle.url, stalkerSingle.mac]);

  const xtreamBulkSummary = useMemo(() => {
    const rawLines = (xtreamBulk.lines || "").split(/\r?\n/);
    let total = 0;
    let valid = 0;
    let invalid = 0;
    for (let i = 0; i < rawLines.length; i++) {
      const raw = rawLines[i].trim();
      if (!raw) continue;
      total++;
      try {
        parseXtreamFromUrlLine(raw);
        valid++;
      } catch {
        invalid++;
      }
    }
    return { total, valid, invalid };
  }, [xtreamBulk.lines]);

  const stalkerBulkSummary = useMemo(() => {
    const rawLines = (stalkerBulk.macs || "").split(/\r?\n/);
    let total = 0;
    let valid = 0;
    let invalid = 0;
    for (let i = 0; i < rawLines.length; i++) {
      const raw = rawLines[i].trim();
      if (!raw) continue;
      total++;
      try {
        normalizeMac(raw);
        valid++;
      } catch {
        invalid++;
      }
    }
    return { total, valid, invalid };
  }, [stalkerBulk.macs]);

  const stalkerBulkUrlError = useMemo(() => {
    try {
      normalizeStalkerUrl(stalkerBulk.url);
      return "";
    } catch (e: unknown) {
      return e instanceof Error ? e.message : "Invalid URL.";
    }
  }, [stalkerBulk.url]);

  const bulkDisabledReason = useMemo(() => {
    if (runMode !== "bulk") return "";
    if (mode === "xtream") {
      if (xtreamBulkSummary.total === 0) return "Paste at least 1 line.";
      if (xtreamBulkSummary.invalid > 0) return "Fix invalid lines first.";
      if (xtreamBulkSummary.total > 50) return "Too many lines (max 50).";
      return "";
    }

    if (stalkerBulkUrlError) return "Fix portal URL first.";
    if (stalkerBulkSummary.total === 0) return "Paste at least 1 MAC.";
    if (stalkerBulkSummary.invalid > 0) return "Fix invalid MACs first.";
    if (stalkerBulkSummary.total > 50) return "Too many lines (max 50).";
    return "";
  }, [mode, runMode, stalkerBulkSummary.total, stalkerBulkSummary.invalid, stalkerBulkUrlError, xtreamBulkSummary.total, xtreamBulkSummary.invalid]);

  async function runSingle() {
    setSubmitted(true);
    if ((mode === "xtream" ? xtreamSingleErrors : stalkerSingleErrors).length > 0) return;

    setError("");
    setFailure(null);
    setSingleResult(emptyResult());

    setPlaylistBusy(false);
    resetPlaylistState();

    setBusy(true);
    try {
      if (mode === "xtream") {
        const url = normalizeUrl(xtreamSingle.url);
        const username = xtreamSingle.username.trim();
        const password = xtreamSingle.password.trim();
        setCheckedLogin({ input: xtreamPlaylistLink({ url, username, password }), portalUrl: "" });

        const res = await postCheck("xtream", { url, username, password }, setWaiting);
        const json: unknown = await res.json().catch(() => ({}));
        const obj = asObj(json);
        if (handleMaybeVerifyRequired(res, obj)) return;
        if (!res.ok || obj["ok"] !== true) throw new Error(typeof obj["error"] === "string" ? String(obj["error"]) : "Check failed.");

        setCheckedAt(Date.now());
        setSingleResult({
          ok: true,
          expiryDate: String(obj["expiryDate"] ?? "N/A"),
          expiryTs: typeof obj["expiryTs"] === "number" ? (obj["expiryTs"] as number) : undefined,
          maxConnections: String(obj["maxConnections"] ?? "N/A"),
          activeConnections: String(obj["activeConnections"] ?? "N/A"),
          realUrl: String(obj["realUrl"] ?? "N/A"),
          port: String(obj["port"] ?? "N/A"),
          timezone: String(obj["timezone"] ?? "N/A"),
        });

        await loadXtreamCategories({ url, username, password });
      } else {
        const url = normalizeStalkerUrl(stalkerSingle.url);
        const mac = normalizeMac(stalkerSingle.mac);
        setCheckedLogin({ input: mac, portalUrl: url });

        const res = await postCheck("stalker", { url, mac }, setWaiting);
        const json: unknown = await res.json().catch(() => ({}));
        const obj = asObj(json);
        if (handleMaybeVerifyRequired(res, obj)) return;
        if (!res.ok || obj["ok"] !== true) throw new Error(typeof obj["error"] === "string" ? String(obj["error"]) : "Check failed.");

        setCheckedAt(Date.now());
        setSingleResult({
          ok: true,
          expiryDate: String(obj["expiryDate"] ?? "N/A"),
          expiryTs: typeof obj["expiryTs"] === "number" ? (obj["expiryTs"] as number) : undefined,
          maxConnections: String(obj["maxConnections"] ?? "N/A"),
          realUrl: String(obj["realUrl"] ?? "N/A"),
          port: String(obj["port"] ?? "N/A"),
          timezone: String(obj["timezone"] ?? "N/A"),
          portalIp: String(obj["portalIp"] ?? "N/A"),
          channels: String(obj["channels"] ?? "N/A"),
        });

        await loadStalkerGenres({ url, mac });
      }
    } catch (e: unknown) {
      setFailure({ mode, reason: errMsg(e) });
      setCheckedAt(Date.now());
    } finally {
      setWaiting(false);
      setBusy(false);
    }
  }

  /** What a bulk run is checking. A run is only carried on if this has not changed since it was interrupted. */
  function bulkKey(): string {
    return mode === "xtream" ? `xtream\n${xtreamBulk.lines}` : `stalker\n${stalkerBulk.url}\n${stalkerBulk.macs}`;
  }

  /** The same for a run that checks some rows again. Single has no such run, so leaving the table drops it. */
  function recheckKey(): string {
    return `again\n${mode}\n${mode === "import" ? "" : runMode}`;
  }

  // Kept up to date after every render, so the human check can restart the run with the page as it is now.
  useEffect(() => {
    resumeBulkRef.current = () => {
      const interrupted = interruptedBulkRef.current;
      interruptedBulkRef.current = null;
      if (interrupted === null || runningRef.current) return false;
      if (interrupted === recheckKey()) {
        const left = (mode === "import" ? [...importRows.xtream, ...importRows.stalker] : bulkResults).filter((r) => rechecking.has(rowKey(r)));
        if (left.length === 0) return false;
        void recheck(left);
        return true;
      }
      if (mode === "import") {
        if (interrupted !== IMPORT_RUN) return false;
        void runImport(true);
        return true;
      }
      if (runMode !== "bulk" || interrupted !== bulkKey()) return false;
      void runBulk(true);
      return true;
    };
  });

  /**
   * Checks one login for a bulk run. A run that is stopped, or interrupted by the human check, while this
   * answer is still on its way has not checked the login: it reports "stopped", so the row stays unchecked
   * and is checked when the run carries on. It must never be recorded as a failed login.
   */
  async function checkLogin(type: CheckType, login: Record<string, string>, signal: AbortSignal): Promise<Outcome> {
    try {
      const res = await postCheck(type, login, setWaiting, signal);
      let json: unknown = {};
      try {
        json = await res.json();
      } catch {
        // Not JSON, or the run was stopped while the answer was arriving. The next line tells the two apart.
      }
      if (signal.aborted) return { kind: "stopped" };
      const obj = asObj(json);
      if (handleMaybeVerifyRequired(res, obj)) return { kind: "verify" };

      if (!res.ok || obj["ok"] !== true) {
        const failed = blankResult(type, typeof obj["error"] === "string" ? obj["error"] : "Check failed.");
        // An expired login still says when it ran out.
        if (typeof obj["expiryDate"] === "string") failed.expiryDate = obj["expiryDate"];
        return { kind: "result", result: failed };
      }
      return {
        kind: "result",
        result: {
          ok: true,
          expiryDate: String(obj["expiryDate"] ?? "N/A"),
          expiryTs: typeof obj["expiryTs"] === "number" ? obj["expiryTs"] : undefined,
          maxConnections: String(obj["maxConnections"] ?? "N/A"),
          ...(type === "xtream" ? { activeConnections: String(obj["activeConnections"] ?? "N/A") } : {}),
          realUrl: String(obj["realUrl"] ?? "N/A"),
          port: String(obj["port"] ?? "N/A"),
          timezone: String(obj["timezone"] ?? "N/A"),
          ...(type === "stalker" ? { portalIp: String(obj["portalIp"] ?? "N/A"), channels: String(obj["channels"] ?? "N/A") } : {}),
        },
      };
    } catch (e: unknown) {
      if (signal.aborted) return { kind: "stopped" };
      return { kind: "result", result: blankResult(type, errMsg(e)) };
    }
  }

  /** Checks every line. With `resume`, rows that already have an answer keep it and only the rest are checked. */
  async function runBulk(resume = false) {
    const key = bulkKey();
    const type: CheckType = mode === "stalker" ? "stalker" : "xtream";
    const kept = resume ? bulkResults : null;
    interruptedBulkRef.current = null;
    setRechecking(NO_KEYS);
    setError("");
    setFailure(null);
    if (!kept) {
      setStatusFilter("all");
      setExpiryFilter(ANY_EXPIRY);
      setBulkUnticked(NO_KEYS);
      setSingleResult(emptyResult());
      setBulkResults([]);
    }

    abortRef.current?.abort();
    abortRef.current = new AbortController();
    const signal = abortRef.current.signal;

    runningRef.current = true;
    setBusy(true);
    try {
      const portalUrl = type === "stalker" ? normalizeStalkerUrl(stalkerBulk.url) : "";
      if (type === "stalker") setBulkRun({ checkedAt: null, portalUrl });

      const rawLines = ((type === "stalker" ? stalkerBulk.macs : xtreamBulk.lines) || "").split(/\r?\n/);
      const todoAll: { lineNumber: number; input: string; login: Record<string, string>; rowIndex: number }[] = [];
      const outRows: BulkRowResult[] = [];

      for (let i = 0; i < rawLines.length; i++) {
        const raw = rawLines[i].trim();
        if (!raw) continue;
        const lineNumber = i + 1;
        const rowIndex = outRows.length;
        try {
          const login: Record<string, string> = type === "stalker" ? { url: portalUrl, mac: normalizeMac(raw) } : parseXtreamFromUrlLine(raw);
          const input = type === "stalker" ? login.mac : raw;
          todoAll.push({ lineNumber, input, login, rowIndex });
          outRows.push({ lineNumber, input, result: blankResult(type, PENDING) });
        } catch (e: unknown) {
          const fallback = type === "stalker" ? "Invalid MAC" : "Invalid line";
          outRows.push({ lineNumber, input: raw, result: blankResult(type, `Line ${lineNumber}: ${e instanceof Error ? e.message : fallback}`) });
        }
      }

      if (outRows.length === 0) throw new Error("Bulk input is empty.");
      if (outRows.length > 50) throw new Error("Too many lines. Max allowed: 50.");

      const todo = kept ? todoAll.filter((p) => kept[p.rowIndex]?.input === p.input && kept[p.rowIndex]?.result.error === PENDING) : todoAll;
      if (!kept) setBulkResults(outRows);

      await runPool(todo, CONCURRENCY, async (item) => {
        if (signal.aborted) return;
        const out = await checkLogin(type, item.login, signal);
        if (out.kind === "verify") interruptedBulkRef.current = key;
        if (out.kind !== "result") return;
        setBulkResults((prev) => {
          const next = prev.slice();
          next[item.rowIndex] = { lineNumber: item.lineNumber, input: item.input, result: out.result };
          return next;
        });
      });
    } catch (e: unknown) {
      setError(errMsg(e));
    } finally {
      runningRef.current = false;
      setBulkRun((prev) => ({ ...prev, checkedAt: Date.now() }));
      setWaiting(false);
      setBusy(false);
    }
  }

  /**
   * Checks the whole Bulk import list, batch after batch, five logins at a time. Logins that already have an
   * answer keep it, so pressing the button after a stop carries on. Once every login has an answer, pressing
   * it starts again. With `resume` (after the human check) it only ever carries on.
   */
  async function runImport(resume = false) {
    const parsed = parseBulk(importText);
    const items: { key: string; type: CheckType; login: Record<string, string> }[] = [
      ...parsed.xtream.map((link) => ({ key: xtreamKey(link), type: "xtream" as const, login: { ...parseXtreamFromUrlLine(link) } })),
      ...parsed.stalker.flatMap((g) => g.macs.map((mac) => ({ key: stalkerKey(g.portal, mac), type: "stalker" as const, login: { url: g.portal, mac } }))),
    ];
    if (items.length === 0) return;

    // Answers for logins that have since been taken out of the list are dropped here.
    const kept: ImportResults = {};
    for (const item of items) if (importResults[item.key]) kept[item.key] = importResults[item.key];
    let todo = items.filter((item) => !kept[item.key]);
    const again = todo.length === 0 && !resume;
    if (again) todo = items;
    if (todo.length === 0) return;

    interruptedBulkRef.current = null;
    setRechecking(NO_KEYS);
    setError("");
    setImportResults(again ? {} : kept);
    if (again || Object.keys(kept).length === 0) {
      setImportStatus("all");
      setImportExpiry(ANY_EXPIRY);
      setImportUnticked(NO_KEYS);
    }

    abortRef.current?.abort();
    abortRef.current = new AbortController();
    const signal = abortRef.current.signal;

    // Answers are put on the page a few times a second, not one by one, so a long list stays quick to use.
    let fresh: ImportResults = {};
    let timer: number | null = null;
    const show = () => {
      timer = null;
      const batch = fresh;
      fresh = {};
      if (Object.keys(batch).length > 0) setImportResults((prev) => ({ ...prev, ...batch }));
    };

    runningRef.current = true;
    setBusy(true);
    try {
      await runPool(todo, CONCURRENCY, async (item) => {
        if (signal.aborted) return;
        const out = await checkLogin(item.type, item.login, signal);
        if (out.kind === "verify") interruptedBulkRef.current = IMPORT_RUN;
        if (out.kind !== "result") return;
        fresh[item.key] = out.result;
        timer ??= window.setTimeout(show, 200);
      });
    } finally {
      runningRef.current = false;
      if (timer !== null) window.clearTimeout(timer);
      show();
      setImportCheckedAt(Date.now());
      setWaiting(false);
      setBusy(false);
    }
  }

  /**
   * Checks some rows of the table on screen again and leaves every other row alone. A row keeps its old answer until
   * the new one arrives, so stopping half way loses nothing.
   */
  async function recheck(rows: BulkRowResult[]) {
    const key = recheckKey();
    // The same login pasted twice is checked once, and both rows get the answer.
    const items = new Map<string, { type: CheckType; login: Record<string, string>; row: BulkRowResult }>();
    for (const row of rows) {
      const login = rowLogin(row, bulkRun.portalUrl);
      if (login) items.set(rowKey(row), { type: isStalkerResult(row.result) ? "stalker" : "xtream", login, row });
    }
    if (items.size === 0) return;

    interruptedBulkRef.current = null;
    setError("");
    setFailure(null);
    abortRef.current?.abort();
    abortRef.current = new AbortController();
    const signal = abortRef.current.signal;

    let fresh = new Map<string, CheckResult>();
    let timer: number | null = null;
    const show = () => {
      timer = null;
      const batch = fresh;
      fresh = new Map();
      if (batch.size === 0) return;
      if (importing) {
        const next: ImportResults = {};
        for (const [k, result] of batch) {
          const { type, row } = items.get(k)!;
          next[type === "stalker" ? stalkerKey(row.portal ?? "", row.input) : xtreamKey(row.input)] = result;
        }
        setImportResults((prev) => ({ ...prev, ...next }));
      } else {
        setBulkResults((prev) => prev.map((row) => ({ ...row, result: batch.get(rowKey(row)) ?? row.result })));
      }
      setRechecking((prev) => new Set([...prev].filter((k) => !batch.has(k))));
    };

    let works = 0;
    let fails = 0;
    runningRef.current = true;
    setRechecking(new Set(items.keys()));
    setBusy(true);
    try {
      await runPool([...items], CONCURRENCY, async ([k, item]) => {
        if (signal.aborted) return;
        const out = await checkLogin(item.type, item.login, signal);
        if (out.kind === "verify") interruptedBulkRef.current = key;
        if (out.kind !== "result") return;
        if (rowStatus(out.result) === "working") works++;
        else fails++;
        fresh.set(k, out.result);
        timer ??= window.setTimeout(show, 200);
      });
    } finally {
      runningRef.current = false;
      if (timer !== null) window.clearTimeout(timer);
      show();
      if (interruptedBulkRef.current !== key) setRechecking(NO_KEYS);
      // The time belongs to the whole list and goes to the Mac app with it, so a few newer answers do not change it.
      const everyRow = importing ? [...importRows.xtream, ...importRows.stalker] : bulkResults;
      if (!signal.aborted && everyRow.every((r) => items.has(rowKey(r)))) {
        if (importing) setImportCheckedAt(Date.now());
        else setBulkRun((prev) => ({ ...prev, checkedAt: Date.now() }));
      }
      if (!signal.aborted) showToast(`Checked again: ${works} working, ${fails} failed`, "info");
      setWaiting(false);
      setBusy(false);
    }
  }

  function clearImport() {
    if (interruptedBulkRef.current === IMPORT_RUN) interruptedBulkRef.current = null;
    setImportText("");
    setImportResults({});
    setImportCheckedAt(null);
    setImportSort(null);
    setImportStatus("all");
    setImportExpiry(ANY_EXPIRY);
      setImportUnticked(NO_KEYS);
  }

  /** Fills the single form with a login from the bulk table. The bulk results stay where they are. */
  function openInSingle(row: BulkRowResult) {
    // A row from the Bulk import list knows its own kind and portal. The tab follows the kind.
    if (isStalkerResult(row.result)) {
      setStalkerSingle({ url: row.portal ?? bulkRun.portalUrl, mac: row.input });
      setMode("stalker");
    } else {
      setXtreamSingle(parseXtreamFromUrlLine(row.input));
      setMode("xtream");
    }
    setFailure(null);
    setSingleResult(emptyResult());
    setRunMode("single");
    window.scrollTo(0, 0);
  }

  /** Fills every field when a whole login is pasted anywhere on the single page. Any other paste goes in as normal. */
  function pasteLogin(e: ClipboardEvent) {
    const login = parsePastedLogin(e.clipboardData?.getData("text") ?? "");
    if (!login) return;
    e.preventDefault();
    if (login.mode === "stalker") setStalkerSingle({ url: login.url, mac: login.mac });
    else setXtreamSingle({ url: login.url, username: login.username, password: login.password });
    setMode(login.mode);
    if (busy) return; // the running check still has a result to show
    setSubmitted(false);
    setFailure(null);
    setSingleResult(emptyResult());
  }

  // On the whole page, not just the form, so the paste still works when the page was left with something else in focus.
  useEffect(() => {
    if (!singleForm) return;
    document.addEventListener("paste", pasteLogin);
    return () => document.removeEventListener("paste", pasteLogin);
  });

  function resetAll() {
    interruptedBulkRef.current = null;
    try {
      // The last category picked for each server is kept under the server address and username.
      localStorage.removeItem(LS_PLAYLIST_PREFS);
    } catch {
      // Private browsing can refuse this. There is nothing saved to forget then.
    }
    startTransition(() => {
      setError("");
      setFailure(null);
      setCheckedAt(null);
      // The login that was last checked, password included, is saved with the rest. Reset forgets it too.
      setCheckedLogin({ input: "", portalUrl: "" });
      setBulkRun({ checkedAt: null, portalUrl: "" });
      setSubmitted(false);
      setStatusFilter("all");
      setExpiryFilter(ANY_EXPIRY);
      setBulkUnticked(NO_KEYS);
      setBulkSort(null);
      setSingleResult(emptyResult());
      setBulkResults([]);
      setPlaylistBusy(false);
      resetPlaylistState();
      setXtreamSingle({ url: "", username: "", password: "" });
      setStalkerSingle({ url: "", mac: "" });
      setXtreamBulk({ lines: "" });
      setStalkerBulk({ url: "", macs: "" });
      clearImport();
    });
    try {
      localStorage.removeItem(LS_IMPORT);
      localStorage.removeItem(LS_KEY_V2);
      localStorage.removeItem(LS_KEY_V1);
    } catch {
      // ignore
    }
  }

  // Load a batch from the Bulk import tool straight into the bulk checker, ready to press Check all.
  function loadXtreamBatch(lines: string[]) {
    startTransition(() => {
      setXtreamBulk({ lines: lines.join("\n") });
      setMode("xtream");
      setRunMode("bulk");
      setError("");
      setBulkResults([]);
      setBulkUnticked(NO_KEYS);
      setSubmitted(false);
    });
    showToast(`Loaded ${lines.length} Xtream ${lines.length === 1 ? "login" : "logins"} into the checker`, "success");
    window.scrollTo(0, 0);
  }

  function loadStalkerBatch(portal: string, macs: string[]) {
    startTransition(() => {
      setStalkerBulk({ url: portal, macs: macs.join("\n") });
      setMode("stalker");
      setRunMode("bulk");
      setError("");
      setBulkResults([]);
      setBulkUnticked(NO_KEYS);
      setSubmitted(false);
    });
    showToast(`Loaded ${macs.length} ${macs.length === 1 ? "MAC" : "MACs"} into the checker`, "success");
    window.scrollTo(0, 0);
  }

  const importing = mode === "import";
  const single = runMode === "single" && !importing;
  const stalker = mode === "stalker";

  // Results stay on the tab they came from.
  const showSingle = singleResult.ok && isStalkerResult(singleResult) === stalker;
  const showFailure = failure?.mode === mode;
  const showBulk = bulkResults.length > 0 && bulkResults.some((r) => isStalkerResult(r.result)) === stalker;

  const shownRows = useMemo(
    () => sortRows(filterRows(bulkResults, statusFilter, expiryFilter), bulkSort),
    [bulkResults, statusFilter, expiryFilter, bulkSort]
  );

  // Bulk import. Reading a long list takes a moment, so typing in the box does not wait for it.
  const importTextNow = useDeferredValue(importText);
  const importParsed = useMemo(() => parseBulk(importTextNow), [importTextNow]);
  const importBatches = useMemo(() => makeBatches(importParsed), [importParsed]);
  // One row per login in the list, in two tables because the two kinds have different columns.
  const importRows = useMemo(() => {
    const unchecked = { xtream: blankResult("xtream", PENDING), stalker: blankResult("stalker", PENDING) };
    return {
      xtream: importParsed.xtream.map((link, i): BulkRowResult => ({ lineNumber: i + 1, input: link, result: importResults[xtreamKey(link)] ?? unchecked.xtream })),
      stalker: importParsed.stalker
        .flatMap((g) => g.macs.map((mac) => ({ input: mac, portal: g.portal, result: importResults[stalkerKey(g.portal, mac)] ?? unchecked.stalker })))
        .map((row, i): BulkRowResult => ({ lineNumber: i + 1, ...row })),
    };
  }, [importParsed, importResults]);
  // How many logins of each batch have an answer. Batches come in the order of the rows: Xtream first, then Stalker.
  const importChecked = useMemo(() => {
    const rows = { xtream: importRows.xtream.slice(), stalker: importRows.stalker.slice() };
    return importBatches.map((b) => {
      const size = b.type === "xtream" ? b.lines.length : b.macs.length;
      return rows[b.type].splice(0, size).filter((r) => r.result.error !== PENDING).length;
    });
  }, [importBatches, importRows]);
  const importTotal = importRows.xtream.length + importRows.stalker.length;
  const importDone = importChecked.reduce((n, c) => n + c, 0);
  const importStarted = importTotal > 0 && (importDone > 0 || (busy && importing));
  const importProgress: ImportProgress | null = importStarted
    ? {
        done: importDone,
        total: importTotal,
        batch: Math.max(1, importBatches.findIndex((b, i) => importChecked[i] < (b.type === "xtream" ? b.lines.length : b.macs.length)) + 1),
        batches: importBatches.length,
      }
    : null;
  // With only one kind in the list there is nothing to choose between.
  const importKind: CheckType = importRows.stalker.length === 0 ? "xtream" : importRows.xtream.length === 0 ? "stalker" : importView;
  const importAll = importRows[importKind];
  const importShown = useMemo(() => sortRows(filterRows(importAll, importStatus, importExpiry), importSort), [importAll, importStatus, importExpiry, importSort]);

  // What Copy results and Save to Mac take: the rows showing that are still ticked.
  const bulkTicked = shownRows.filter((r) => !bulkUnticked.has(rowKey(r)));
  const importTicked = importShown.filter((r) => !importUnticked.has(rowKey(r)));

  // The offer to download belongs to the results on screen when Save to Mac was pressed.
  useEffect(() => setSentToMac(null), [mode, runMode, busy, shownRows, importShown, bulkUnticked, importUnticked, singleResult, tags]);

  function resultRows(): BulkRowResult[] {
    if (importing) return importTicked;
    if (!single) return bulkTicked;
    const result = showSingle
      ? singleResult
      : { ...emptyResult(), error: failure?.reason, ...(stalker ? { portalIp: "" } : {}) };
    return [{ input: checkedLogin.input, result }];
  }

  async function copyResults() {
    const rows = resultRows();
    try {
      await copyRows(rows, importing ? "" : single ? checkedLogin.portalUrl : bulkRun.portalUrl);
      showToast(single ? "Copied" : `Copied ${rows.length} ${rows.length === 1 ? "login" : "logins"}`, "success");
    } catch {
      showToast("Your browser blocked copying", "error");
    }
  }

  function saveToMac() {
    const from = importing ? { portalUrl: "", checkedAt: importCheckedAt } : single ? { ...checkedLogin, checkedAt } : bulkRun;
    const logins = savedLogins(resultRows(), from.portalUrl, single && showSingle ? tags : []);
    if (logins.length === 0) {
      showToast("No checked logins to save", "error");
      return;
    }
    const data = JSON.stringify({ version: 1, checkedAt: from.checkedAt ? new Date(from.checkedAt).toISOString() : null, logins });
    if (logins.length > LINK_MAX_LOGINS) {
      // Too long for a link to carry, so the file goes straight to Downloads for the app to open.
      downloadForMac(data);
      showToast(`Saved ${logins.length} logins as a file for the Mac app`, "info");
      return;
    }
    setSentToMac(data);
    const a = document.createElement("a");
    a.href = appLink(data);
    a.click();
    showToast(`Sending ${logins.length} ${logins.length === 1 ? "login" : "logins"} to the Mac app`, "info");
  }

  function toggleTag(name: string) {
    setTags((now) => (now.includes(name) ? now.filter((t) => t !== name) : [...now, name]));
  }

  function downloadForMac(data: string) {
    const url = URL.createObjectURL(appFile(data));
    const a = document.createElement("a");
    a.href = url;
    a.download = "logins.cedicheck";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  async function copyText(text: string, message: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(message, "success");
    } catch {
      showToast("Your browser blocked copying", "error");
    }
  }

  function xtreamStreamUrl(streamId: string): string {
    const login = checkedXtream();
    const parts = [login.username, login.password, streamId.trim()].map(encodeURIComponent);
    return `${login.url}/live/${parts.join("/")}.ts`;
  }

  const canCopy = !busy && (importing ? importStarted && importTicked.length > 0 : single ? showSingle || showFailure : showBulk && bulkTicked.length > 0);

  function fieldError(value: string, check: (v: string) => unknown): string {
    if (!submitted && !value.trim()) return "";
    try {
      check(value);
      return "";
    } catch (e: unknown) {
      return errMsg(e);
    }
  }
  const required = (name: string) => (v: string) => {
    if (!v.trim()) throw new Error(`${name} is required.`);
  };

  const summary = stalker ? stalkerBulkSummary : xtreamBulkSummary;

  const eyebrow =
    mode === "base64" ? "Base64" : mode === "import" ? "Bulk import" : `${stalker ? "Stalker" : "Xtream"} ${single ? "login" : "bulk"}`;
  const actions = (
    <>
      <div className="pair">
        <button type="button" className="btn" onClick={copyResults} disabled={!canCopy}>
          {single ? "Copy result" : "Copy results"}
        </button>
        {onMac ? (
          <button type="button" className="btn" onClick={saveToMac} disabled={!canCopy}>
            Save to Mac
          </button>
        ) : null}
        {importing ? (
          <button type="button" className="btn" onClick={clearImport} disabled={busy || (!importText && !importStarted)}>
            Clear
          </button>
        ) : (
          <button type="button" className="btn" onClick={resetAll} disabled={busy}>
            Reset
          </button>
        )}
      </div>
      {sentToMac ? (
        <div className="note" role="status">
          <p>App didn’t open?</p>
          <button type="button" className="btn" onClick={() => downloadForMac(sentToMac)}>
            Download file
          </button>
        </div>
      ) : null}
    </>
  );

  // How many codes the box holds when it holds more than one word. Shown under the box before decoding.
  const codesInBox = useMemo(() => (/\S\s+\S/.test(base64Input) ? readCodes(base64Input).codes.length : 0), [base64Input]);

  /** One decoded link, with its own Copy and Open. A link that was opened says so, which helps in a long list. */
  const linkRow = (url: string, key: string | number) => {
    const done = openedLinks.has(url);
    return (
      <div key={key} className="kv urlRow" data-opened={done || undefined}>
        <span>{url}</span>
        <span className="pairInline">
          {done ? <span className="openedMark">Opened</span> : null}
          <button type="button" className="btn" onClick={() => copyText(url, "Link copied")}>
            Copy link
          </button>
          <button type="button" className="btn" onClick={() => openLink(url)}>
            Open
          </button>
        </span>
      </div>
    );
  };

  /** What a paste held besides the codes shown above it. */
  const leftOut = base64Left ? (
    <p className="kv muted leftOut">
      {[
        base64Left.skipped ? `${base64Left.skipped} ${base64Left.skipped === 1 ? "line was not a code and was" : "lines were not codes and were"} left out.` : "",
        base64Left.repeats ? `${base64Left.repeats} repeated ${base64Left.repeats === 1 ? "code was" : "codes were"} left out.` : "",
      ]
        .filter(Boolean)
        .join(" ")}
    </p>
  ) : null;

  function switchBase64(op: Base64Operation) {
    setBase64Operation(op);
    setBase64Error("");
    setBase64Output("");
    setBase64Urls([]);
    setBase64Results([]);
    setBase64Left(null);
  }

  return (
    <div className="page">
      <header className="top">
        <h1 className="brand">
          <Logo />
        </h1>
        <nav className="tabs" aria-label="What to check">
          {(
            [
              ["xtream", "Xtream"],
              ["stalker", "Stalker (MAC)"],
              ["base64", "Base64"],
              ["import", "Bulk import"],
            ] as const
          ).map(([key, label]) => (
            <button key={key} type="button" aria-current={mode === key ? "page" : undefined} onClick={() => setMode(key)} disabled={busy}>
              {label}
            </button>
          ))}
        </nav>
        <ThemeButton />
      </header>

      <main className="split" data-view={mode === "base64" ? "base64" : importing ? "bulk" : runMode}>
        <div className="formSide">
          <div className="intro">
            <h2 className="eyebrow">{eyebrow}</h2>
            {mode === "base64" ? (
              <div className="toggle" role="group" aria-label="Decode or encode">
                <button type="button" className="btn" aria-pressed={base64Operation === "decode"} onClick={() => switchBase64("decode")}>
                  Decode
                </button>
                <button type="button" className="btn" aria-pressed={base64Operation === "encode"} onClick={() => switchBase64("encode")}>
                  Encode
                </button>
              </div>
            ) : mode === "import" ? (
              <p className="muted">Paste a big list and check all of it, 50 at a time.</p>
            ) : (
              <div className="toggle" role="group" aria-label="One login or many">
                <button type="button" className="btn" aria-pressed={single} onClick={() => setRunMode("single")} disabled={busy}>
                  Single
                </button>
                <button type="button" className="btn" aria-pressed={!single} onClick={() => setRunMode("bulk")} disabled={busy}>
                  Bulk
                </button>
              </div>
            )}
          </div>

          {/* Base64 never checks a login, so it never asks. */}
          {isVerified === false && siteKey && mode !== "base64" ? (
            <div className="verify">
              <p>
                <strong>Quick human check</strong>
                <span className="muted">Complete this before you check a login.</span>
              </p>
              <Turnstile key={turnstileTry} siteKey={siteKey} onToken={acceptToken} onError={rejectToken} />
              {verifying ? <p className="muted" role="status">Verifying…</p> : null}
              {turnstileError ? (
                <>
                  <p className="fieldError" role="alert">{turnstileError}</p>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setTurnstileError("");
                      setTurnstileTry((n) => n + 1);
                    }}
                  >
                    Try again
                  </button>
                </>
              ) : null}
            </div>
          ) : null}

          {mode !== "base64" && single ? (
            <form
              ref={formRef}
              className="fields"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy) runSingle();
              }}
            >
              {stalker ? (
                <>
                  <Field
                    label="Portal URL"
                    type="url"
                    value={stalkerSingle.url}
                    onChange={(url) => setStalkerSingle({ ...stalkerSingle, url })}
                    placeholder="http://domain.com:8080"
                    error={fieldError(stalkerSingle.url, normalizeStalkerUrl)}
                  />
                  <Field
                    label="MAC address"
                    value={stalkerSingle.mac}
                    onChange={(mac) => setStalkerSingle({ ...stalkerSingle, mac })}
                    placeholder="00:1A:2B:3C:4D:5E"
                    error={submitted ? fieldError(stalkerSingle.mac, normalizeMac) : ""}
                  />
                </>
              ) : (
                <>
                  <Field
                    label="Server URL"
                    type="url"
                    value={xtreamSingle.url}
                    onChange={(url) => setXtreamSingle({ ...xtreamSingle, url })}
                    placeholder="http://domain.com:8080"
                    error={fieldError(xtreamSingle.url, normalizeUrl)}
                  />
                  <Field
                    label="Username"
                    value={xtreamSingle.username}
                    onChange={(username) => setXtreamSingle({ ...xtreamSingle, username })}
                    placeholder="username"
                    error={fieldError(xtreamSingle.username, required("Username"))}
                  />
                  <Field
                    label="Password"
                    value={xtreamSingle.password}
                    onChange={(password) => setXtreamSingle({ ...xtreamSingle, password })}
                    placeholder="password"
                    error={fieldError(xtreamSingle.password, required("Password"))}
                  />
                </>
              )}
              <div className="actions">
                <button type="submit" className="btn primary" disabled={busy}>
                  {busy ? "Checking…" : "Check"}
                </button>
                {actions}
              </div>
            </form>
          ) : null}

          {mode !== "base64" && !importing && !single ? (
            <div className="fields">
              {stalker ? (
                <Field
                  label="Portal URL"
                  type="url"
                  value={stalkerBulk.url}
                  onChange={(url) => setStalkerBulk({ ...stalkerBulk, url })}
                  placeholder="http://domain.com:8080"
                  error={fieldError(stalkerBulk.url, normalizeStalkerUrl)}
                />
              ) : null}
              <div className="field">
                <label htmlFor="lines">{stalker ? "MAC addresses, one per line" : "Login links, one per line"}</label>
                <textarea
                  id="lines"
                  className="lines"
                  value={stalker ? stalkerBulk.macs : xtreamBulk.lines}
                  onChange={(e) => (stalker ? setStalkerBulk({ ...stalkerBulk, macs: e.target.value }) : setXtreamBulk({ lines: e.target.value }))}
                  placeholder={
                    stalker
                      ? "00:1A:2B:3C:4D:5E\n00:11:22:33:44:55"
                      : "http://domain.com:8080/get.php?username=user1&password=pass1\nhttp://domain2.com:8080/get.php?username=user2&password=pass2"
                  }
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                />
                <div className="under muted">
                  <span>
                    {summary.total} {summary.total === 1 ? "line" : "lines"}
                    {summary.total === 0 ? "" : summary.invalid ? `, ${summary.invalid} not valid` : ", all valid"}
                  </span>
                  <span>Up to 50</span>
                </div>
              </div>
              <div className="actions">
                <div className="run">
                  <button type="button" className="btn primary" onClick={() => runBulk()} disabled={busy || Boolean(bulkDisabledReason)}>
                    {busy ? "Checking…" : "Check all"}
                  </button>
                  <button type="button" className="btn" onClick={stopBulk} disabled={!busy}>
                    Stop
                  </button>
                </div>
                {summary.total > 0 && bulkDisabledReason ? <p className="fieldError">{bulkDisabledReason}</p> : null}
                {error ? <p className="fieldError" role="alert">{error}</p> : null}
                {actions}
              </div>
            </div>
          ) : null}

          {mode === "base64" ? (
            <div className="fields">
              {showHint && isFirstTimeUser ? (
                <div className="note" role="status">
                  <p>
                    {base64Operation === "decode"
                      ? "Paste a Base64 string to decode it. It usually starts with aHR0."
                      : "Paste paste.sh links, one per line."}
                  </p>
                  <button type="button" className="iconBtn" onClick={() => setShowHint(false)} aria-label="Dismiss hint">
                    ×
                  </button>
                </div>
              ) : null}

              {base64Operation === "decode" && (detectedType === "xtream" || detectedType === "stalker") ? (
                <div className="note" role="alert">
                  <p>This looks like {detectedType === "xtream" ? "an Xtream" : "a Stalker"} link.</p>
                  <button type="button" className="btn" onClick={() => setMode(detectedType)}>
                    Open {detectedType === "xtream" ? "Xtream" : "Stalker"}
                  </button>
                </div>
              ) : null}

              <div className="field">
                <label htmlFor="base64-input">{base64Operation === "decode" ? "Base64 to decode (several at once is fine)" : "paste.sh links, one per line"}</label>
                <textarea
                  id="base64-input"
                  value={base64Input}
                  data-state={base64Operation === "decode" && hasInput ? validationStatus : undefined}
                  onChange={(e) => {
                    setBase64Input(e.target.value);
                    setHasInput(!!e.target.value.trim());
                  }}
                  onPaste={(e) => {
                    // A paste into the empty box, or over everything in it, is treated like the Paste button: it is
                    // decoded or encoded straight away. A paste into the middle of what is there is an ordinary edit.
                    const box = e.currentTarget;
                    const text = e.clipboardData.getData("text");
                    const replacesAll = box.selectionStart === 0 && box.selectionEnd === box.value.length;
                    if (!text.trim() || !replacesAll) return;
                    e.preventDefault();
                    takePasted(text);
                  }}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && base64Input.trim()) {
                      e.preventDefault();
                      handleBase64Process();
                    }
                  }}
                  placeholder={base64Operation === "decode" ? "aHR0cHM6Ly9leGFtcGxlLmNvbS8…" : "https://paste.sh/…"}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  aria-describedby={base64Error ? "base64-error" : undefined}
                  aria-invalid={base64Operation === "decode" && validationStatus === "invalid"}
                />
                {base64Operation === "decode" && !base64Error ? (
                  <p className={validationStatus === "valid" ? "good" : "muted"} aria-live="polite">
                    {validationStatus === "valid"
                      ? codesInBox > 1
                        ? `${codesInBox} codes found, ready to decode`
                        : "Valid Base64, ready to decode"
                      : validationStatus === "partial"
                        ? "Almost there. Check for missing characters."
                        : validationStatus === "invalid" && detectedType === "base64"
                          ? "Not valid Base64"
                          : ""}
                  </p>
                ) : null}
                {base64Error ? <p id="base64-error" className="fieldError" role="alert">{base64Error}</p> : null}
              </div>

              <div className="actions">
                {hasInput ? (
                  <button
                    type="button"
                    className="btn primary"
                    onClick={handleBase64Process}
                    disabled={base64Operation === "decode" && validationStatus !== "valid"}
                  >
                    {base64Operation === "decode" ? "Decode" : "Encode"}
                  </button>
                ) : (
                  <button type="button" className="btn primary" onClick={smartPasteAndDecode}>
                    Paste
                  </button>
                )}
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setBase64Input("");
                    setBase64Output("");
                    setBase64Error("");
                    setBase64Urls([]);
                    setBase64Results([]);
                    setBase64Left(null);
                    setHasInput(false);
                  }}
                  disabled={!hasInput && !base64Output && base64Results.length === 0}
                >
                  Clear
                </button>
              </div>
            </div>
          ) : null}

          {mode === "import" ? (
            <ImportForm
              text={importText}
              onText={setImportText}
              parsed={importParsed}
              batches={importBatches}
              busy={busy}
              progress={importProgress}
              unsaved={importUnsaved}
              onCheckAll={() => runImport()}
              onStop={stopBulk}
            >
              {actions}
            </ImportForm>
          ) : null}

          <footer className="foot muted">
            <span>
              {mode === "base64" ? "Everything here happens in your browser." : "Logins are saved only in your browser."}
            </span>
            <span className="links">
              {mode === "base64" ? (
                <a href="/reddit-bookmarklet.html" target="_blank" rel="noreferrer">
                  Reddit bookmarklet
                </a>
              ) : null}
              <a href="https://github.com/iptv-org/awesome-iptv" target="_blank" rel="noreferrer">
                Resources
              </a>
              <a href="https://github.com/10cedi/10cedi-verify" target="_blank" rel="noreferrer">
                GitHub
              </a>
            </span>
          </footer>
        </div>

        <div className="resultSide">
          {importing ? (
            <>
              {importStarted && importRows.xtream.length > 0 && importRows.stalker.length > 0 ? (
                <div className="toggle" role="group" aria-label="Which results">
                  <button type="button" className="btn" aria-pressed={importKind === "xtream"} onClick={() => setImportView("xtream")}>
                    Xtream {importRows.xtream.length}
                  </button>
                  <button type="button" className="btn" aria-pressed={importKind === "stalker"} onClick={() => setImportView("stalker")}>
                    Stalker {importRows.stalker.length}
                  </button>
                </div>
              ) : null}
              {importStarted ? (
                <BulkResults
                  all={importAll}
                  shown={importShown}
                  busy={busy}
                  waiting={waiting}
                  checkedAt={importCheckedAt}
                  status={importStatus}
                  expiry={importExpiry}
                  sort={importSort}
                  onStatus={setImportStatus}
                  onExpiry={setImportExpiry}
                  onSort={setImportSort}
                  unticked={importUnticked}
                  rechecking={rechecking}
                  onUnticked={setImportUnticked}
                  onRecheck={recheck}
                  onStop={stopBulk}
                  onOpen={openInSingle}
                  onCopyLink={(link) => copyText(link, "Link copied")}
                />
              ) : importBatches.length === 0 ? (
                <EmptyState text="Paste a list to split it into batches." />
              ) : null}
              <ImportBatches
                batches={importBatches}
                checked={importStarted ? importChecked : null}
                busy={busy}
                replaces={bulkResults.length}
                onLoadXtream={loadXtreamBatch}
                onLoadStalker={loadStalkerBatch}
                onCopy={copyText}
              />
            </>
          ) : mode === "base64" ? (
            base64Results.length > 0 ? (
              <section className="panel">
                <div className="panelHead">
                  <h2 className="eyebrow">Decoded {base64Results.length} codes</h2>
                </div>
                {base64Results.map((r, i) =>
                  r.urls.length ? (
                    r.urls.map((url, j) => linkRow(url, `${i}-${j}`))
                  ) : (
                    <div key={i} className="kv urlRow">
                      <span>{r.decoded}</span>
                      <span className="pairInline">
                        <button type="button" className="btn" onClick={() => copyText(r.decoded, "Copied")}>
                          Copy
                        </button>
                      </span>
                    </div>
                  ),
                )}
                {leftOut}
                {base64Results.some((r) => r.urls.length) ? (
                  <div className="kv">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => copyText(base64Results.flatMap((r) => r.urls).join("\n"), "Links copied")}
                    >
                      Copy all links
                    </button>
                  </div>
                ) : null}
              </section>
            ) : base64Output ? (
              <section className="panel">
                <div className="panelHead">
                  <h2 className="eyebrow">{base64Operation === "decode" ? "Decoded" : "Encoded"}</h2>
                </div>
                <pre className="output">{base64Output}</pre>
                {base64Urls.map((url, i) => linkRow(url, i))}
                {leftOut}
                <div className="kv">
                  <button type="button" className="btn" onClick={() => copyText(base64Output, "Copied")}>
                    Copy all
                  </button>
                </div>
              </section>
            ) : (
              <EmptyState text={base64Operation === "decode" ? "Paste Base64 to see the link inside it." : "Paste a link to turn it into Base64."} />
            )
          ) : single ? (
            <>
              {showSingle ? (
                <SingleResult result={singleResult} checkedAt={checkedAt} />
              ) : showFailure && failure ? (
                <FailedResult reason={failure.reason} checkedAt={checkedAt} />
              ) : (
                <EmptyState text={busy ? (waiting ? "Too many checks this minute. Waiting to continue…" : "Checking the server…") : "Enter a login and press Check."} />
              )}
              {playlistError ? (
                <section className="panel">
                  <div className="panelHead">
                    <h2 className="eyebrow">Channels</h2>
                  </div>
                  <p className="noMatch fieldError" role="alert">{playlistError}</p>
                </section>
              ) : null}
              {showSingle && !stalker && xtreamCats.length > 0 ? (
                <ChannelBrowser
                  word="category"
                  groups={xtreamCats}
                  groupId={xtreamCatId}
                  channels={xtreamChannels}
                  busy={playlistBusy}
                  waiting={playlistWaiting}
                  tags={tags}
                  onTag={onMac ? toggleTag : undefined}
                  onPick={(id) => {
                    setXtreamCatId(id);
                    loadXtreamChannels(id);
                  }}
                  streamUrl={xtreamStreamUrl}
                  onCopy={(url) => copyText(url, "Stream link copied")}
                />
              ) : null}
              {showSingle && stalker && stalkerGenres.length > 0 ? (
                <ChannelBrowser
                  word="genre"
                  groups={stalkerGenres}
                  groupId={stalkerGenreId}
                  channels={stalkerChannels}
                  busy={playlistBusy}
                  waiting={playlistWaiting}
                  tags={tags}
                  onTag={onMac ? toggleTag : undefined}
                  onPick={(id) => {
                    setStalkerGenreId(id);
                    loadStalkerChannels(id);
                  }}
                />
              ) : null}
              {showSingle && stalker && stalkerNoList ? (
                <section className="panel">
                  <div className="panelHead">
                    <h2 className="eyebrow">Channels</h2>
                  </div>
                  <p className="noMatch" role="status">This portal sent no channel list.</p>
                </section>
              ) : null}
              {showSingle && playlistBusy && (stalker ? stalkerGenres : xtreamCats).length === 0 ? (
                <p className="muted" role="status">{playlistWaiting ? "Too many requests this minute. Waiting to continue…" : "Loading channels…"}</p>
              ) : null}
            </>
          ) : showBulk ? (
            <BulkResults
              all={bulkResults}
              shown={shownRows}
              busy={busy}
              waiting={waiting}
              checkedAt={bulkRun.checkedAt}
              status={statusFilter}
              expiry={expiryFilter}
              sort={bulkSort}
              onStatus={setStatusFilter}
              onExpiry={setExpiryFilter}
              onSort={setBulkSort}
              unticked={bulkUnticked}
              rechecking={rechecking}
              onUnticked={setBulkUnticked}
              onRecheck={recheck}
              onStop={stopBulk}
              onOpen={openInSingle}
              onCopyLink={(link) => copyText(link, "Link copied")}
            />
          ) : (
            <EmptyState
              text={
                busy
                  ? "Checking…"
                  : summary.total > 0 && !bulkDisabledReason
                    ? `${summary.total} ${summary.total === 1 ? "login" : "logins"} ready. Press Check all.`
                    : "Paste your logins and press Check all."
              }
            />
          )}
        </div>
      </main>

      {importing ? (
        <JumpBar
          rows={importStarted ? importShown.length : 0}
          batches={importBatches.map((b) => `${b.type === "xtream" ? "Xtream" : "Stalker"} batch ${b.index}`)}
        />
      ) : mode !== "base64" && !single && showBulk ? (
        <JumpBar rows={shownRows.length} />
      ) : null}

      {toast ? (
        <div className="toast" data-type={toast.type} role="status">
          <i aria-hidden="true" />
          {toast.message}
        </div>
      ) : null}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  error,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  error: string;
  type?: "text" | "url";
}) {
  const id = `f-${label.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type={type}
        inputMode={type === "url" ? "url" : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error ? (
        <p id={`${id}-error`} className="fieldError">
          {error}
        </p>
      ) : null}
    </div>
  );
}
