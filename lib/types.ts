export type Mode = "xtream" | "stalker" | "base64" | "import";
export type RunMode = "single" | "bulk";
export type Base64Operation = "decode" | "encode";

export type CheckResult = {
  ok: boolean;
  error?: string;

  expiryDate: string; // display-ready
  expiryTs?: number; // unix ms for sorting (optional)
  maxConnections: string; // display-ready
  activeConnections?: string; // Xtream-only (display-ready)
  realUrl: string;
  port: string;
  timezone: string;

  // Stalker-only extras (kept optional so Xtream stays minimal)
  portalIp?: string;
  channels?: string;
};

export type BulkRowResult = {
  lineNumber?: number;
  input: string;
  // The portal a MAC belongs to, for a list that covers several portals. Left out when one portal covers every row.
  portal?: string;
  result: CheckResult;
};
