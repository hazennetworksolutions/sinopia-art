import type { FailureCode } from "./errors";
import type { GnoEvent } from "./indexer";
import type { PreparedTx } from "./tx";

/**
 * The user-visible life of one transaction, as a pure reducer:
 *
 *   idle → connecting → preparing → review ──confirm──▶ awaiting-signature
 *                                     │                      │
 *                                   cancel               broadcast(hash)
 *                                     ▼                      ▼
 *                                   idle                 confirming
 *                                                            │
 *                     confirmed ◀──────────┬─────────────────┼──────▶ unknown
 *                                          ▼                 ▼
 *                                        failed           failed
 *
 * "unknown" = signed (or possibly signed) but not seen on chain: the only
 * ways out are `recheck` (look the hash up again) and `reset` after the
 * user acknowledged it — never an automatic resend.
 * Events that do not apply to the current phase are ignored, so a late
 * callback from an earlier attempt can not rewind the state.
 */

export type TxState =
  | { phase: "idle" }
  | { phase: "connecting" }
  | { phase: "preparing" }
  | { phase: "review"; prepared: PreparedTx }
  | { phase: "awaiting-signature"; prepared: PreparedTx }
  | { phase: "confirming"; prepared: PreparedTx; hash: string }
  | { phase: "confirmed"; hash: string; height: number; events?: GnoEvent[] }
  | { phase: "unknown"; hash: string | null; detail: string; key: string }
  | { phase: "failed"; title: string; detail: string; hash?: string; code?: FailureCode };

export type TxPhase = TxState["phase"];

export type TxEvent =
  | { type: "connect" }
  | { type: "prepare" }
  | { type: "prepared"; prepared: PreparedTx }
  | { type: "confirm" }
  | { type: "broadcast"; hash: string }
  | { type: "confirmed"; hash: string; height: number; events?: GnoEvent[] }
  | { type: "unknown"; hash: string | null; detail: string }
  | { type: "fail"; title: string; detail: string; hash?: string; code?: FailureCode }
  | { type: "recheck" }
  /** A plan whose earlier attempt is still unresolved: show that attempt instead of preparing a new one. */
  | { type: "pending"; hash: string | null; detail: string; key: string }
  | { type: "cancel" }
  | { type: "reset" };

const ACTIVE: TxPhase[] = ["connecting", "preparing", "review", "awaiting-signature", "confirming"];

export function txReducer(s: TxState, e: TxEvent): TxState {
  switch (e.type) {
    case "connect":
      return s.phase === "idle" || s.phase === "confirmed" || s.phase === "failed" ? { phase: "connecting" } : s;
    case "prepare":
      return s.phase === "connecting" ? { phase: "preparing" } : s;
    case "prepared":
      return s.phase === "preparing" ? { phase: "review", prepared: e.prepared } : s;
    case "confirm":
      return s.phase === "review" ? { phase: "awaiting-signature", prepared: s.prepared } : s;
    case "broadcast":
      return s.phase === "awaiting-signature" ? { phase: "confirming", prepared: s.prepared, hash: e.hash } : s;
    case "confirmed":
      return s.phase === "confirming" || s.phase === "awaiting-signature" || (s.phase === "unknown" && s.hash === e.hash)
        ? { phase: "confirmed", hash: e.hash, height: e.height, ...(e.events ? { events: e.events } : {}) }
        : s;
    case "unknown":
      if (s.phase === "awaiting-signature" || s.phase === "confirming") {
        return { phase: "unknown", hash: e.hash, detail: e.detail, key: s.prepared.plan.key };
      }
      return s.phase === "unknown" ? { ...s, detail: e.detail } : s;
    case "fail":
      if (s.phase === "unknown" && !(e.hash && e.hash === s.hash)) return s;
      return s.phase === "idle" ? s : { phase: "failed", title: e.title, detail: e.detail, hash: e.hash, ...(e.code ? { code: e.code } : {}) };
    case "recheck":
      return s;
    case "pending":
      return s.phase === "preparing" ? { phase: "unknown", hash: e.hash, detail: e.detail, key: e.key } : s;
    case "cancel":
      return s.phase === "review" || s.phase === "connecting" || s.phase === "preparing" ? { phase: "idle" } : s;
    case "reset":
      return ACTIVE.includes(s.phase) ? s : { phase: "idle" };
  }
}

export function isBusy(s: TxState): boolean {
  return ACTIVE.includes(s.phase);
}

export const INITIAL_TX: TxState = { phase: "idle" };
