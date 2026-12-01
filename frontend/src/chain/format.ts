import { chain } from "@/config/chain";
import { MAX_UNIT_PRICE_UGNOT } from "./amounts";

export const UGNOT_PER_GNOT = 1_000_000;

/** "12.5 GNOT" — trims trailing zeros, at most 6 decimals. */
export function formatGnot(ugnot: number | bigint, opts: { unit?: boolean } = {}): string {
  const u = BigInt(ugnot);
  const neg = u < 0n;
  const abs = neg ? -u : u;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const s = `${neg ? "−" : ""}${grouped}${frac ? `.${frac}` : ""}`;
  return opts.unit === false ? s : `${s} GNOT`;
}

/**
 * Parses a user-typed GNOT amount into ugnot; null if invalid. Integer math
 * only (no float), and capped at the realms' MaxUnitPrice (1e9 GNOT) so the
 * result is always a safe integer.
 */
export function parseGnot(input: string): number | null {
  const m = /^\s*(\d{1,10})(?:[.,](\d{1,6}))?\s*$/.exec(input);
  if (!m?.[1]) return null;
  const u = BigInt(m[1]) * 1_000_000n + BigInt((m[2] ?? "").padEnd(6, "0"));
  if (u > MAX_UNIT_PRICE_UGNOT) return null;
  return Number(u);
}

export function shortAddress(addr: string | null | undefined): string {
  if (!addr) return "unknown account";
  return addr.length > 14 ? `${addr.slice(0, 7)}…${addr.slice(-4)}` : addr;
}

export function shortHash(h: string, n = 8): string {
  return h.length > n * 2 ? `${h.slice(0, n)}…${h.slice(-n)}` : h;
}

/** Rough wall-clock duration for a block count, e.g. "≈ 2 h 15 min". */
export function blocksToDuration(blocks: number): string {
  const sec = Math.max(0, Math.round((blocks * chain.avgBlockMs) / 1000));
  if (sec < 60) return `≈ ${sec} s`;
  const min = Math.round(sec / 60);
  if (min < 60) return `≈ ${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 48) return m ? `≈ ${h} h ${m} min` : `≈ ${h} h`;
  return `≈ ${Math.round(h / 24)} days`;
}

export function formatInt(n: number): string {
  return n.toLocaleString("en-US");
}

export function pct(part: number, whole: number, digits = 1): string {
  if (whole <= 0) return "0%";
  return `${((part / whole) * 100).toFixed(digits)}%`;
}
