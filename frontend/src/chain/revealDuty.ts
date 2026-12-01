import type { Collection } from "./schemas";
import { CORE } from "./uploadRules";

/** What the creator's side of the reveal needs, read from the chain. */
export interface RevealProvenance {
  creatorCommit: string;
  creatorRevealed: boolean;
  beaconRevealed: boolean;
}

type DutyFields = Pick<Collection, "state" | "minted" | "endHeight" | "revealDeadline" | "beaconSource" | "mode">;

/**
 * The creator's reveal duty for one collection at `head`:
 * - `upcoming`: the sale is on; after `saleEnd` the creator has until `until` to reveal.
 * - `reveal`: the sale has closed, the creator's secret is not on chain and it is still the creator's turn.
 * - `late`: the beacon may now finish alone ("beacon-only") at any moment; revealing first may still win.
 * - `finalize`: the creator has revealed; anyone may finalize when `ready`.
 * - `expired`: the deadline passed without the creator; anyone finalizes with what was revealed.
 * null when nothing is asked of the creator (draft, final, open mode, no commitment, a sale that ended unminted).
 */
export type RevealDuty =
  | { kind: "upcoming"; saleEnd: number; until: number; deadline: number }
  | { kind: "reveal"; until: number; deadline: number }
  | { kind: "late"; deadline: number }
  | { kind: "finalize"; ready: boolean; deadline: number }
  | { kind: "expired"; deadline: number };

/** Last block of the creator's own turn: the committed beacon may go first from `revealDeadline − BeaconGraceBlocks`. */
export function creatorUntil(c: Pick<Collection, "revealDeadline" | "beaconSource">): number {
  return c.beaconSource === "committed" ? c.revealDeadline - CORE.beaconGraceBlocks - 1 : c.revealDeadline;
}

export function revealDuty(c: DutyFields, p: RevealProvenance | undefined, head: number): RevealDuty | null {
  if (c.state === "draft" || c.state === "final" || c.mode === "open" || c.revealDeadline <= 0) return null;
  if (p && !p.creatorCommit) return null;
  const deadline = c.revealDeadline;
  const until = creatorUntil(c);
  if (c.state === "scheduled" || c.state === "minting") return { kind: "upcoming", saleEnd: c.endHeight, until, deadline };
  if (c.minted === 0 || !p) return null;
  if (p.creatorRevealed) return { kind: "finalize", ready: p.beaconRevealed || c.beaconSource !== "committed" || head > deadline, deadline };
  if (head > deadline) return { kind: "expired", deadline };
  if (head > until) return { kind: "late", deadline };
  return { kind: "reveal", until, deadline };
}

/** Duties worth interrupting the creator for anywhere on the site. */
export const isUrgent = (d: RevealDuty | null): d is Extract<RevealDuty, { kind: "reveal" | "late" | "finalize" | "expired" }> =>
  d !== null && d.kind !== "upcoming" && !(d.kind === "finalize" && !d.ready);
