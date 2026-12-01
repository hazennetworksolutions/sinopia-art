import { chain, type CoreApiVersion } from "@/config/chain";

/**
 * The seam between the two core generations this codebase serves (one per
 * build, chosen by the chain profile's `coreVersion`; docs/mainnet-plan.md
 * §4.4: no dual-core UI):
 *   3 = sinopia3, the live Onyx core;
 *   4 = sinopia4 (docs/mainnet/wp-c-api.md, C1 frozen 2026-11-10).
 *
 * Everything that differs between them in the *shape* of a call lives here
 * (argument orders, which reads exist); the live adapter (realms.live.ts)
 * picks its version-specific reads from `chain.coreApi`, and the allowlist
 * (msgs.ts) and the signing summary (summary.ts) take argument positions
 * from `coreCall`. JSON shapes are handled by additive schemas (schemas.ts):
 * sinopia4 only adds keys and enum values, so one schema reads both.
 */

export const CORE_API: CoreApiVersion = chain.coreApi;

/** Value of core.Version() a profile with coreApi 4 must find on chain. */
export const CORE_VERSION_STRING: Record<CoreApiVersion, string> = { 3: "", 4: "sinopia-core/4" };

/** Argument positions of the core calls whose order changed (K-1: grc721 order, collection key first). */
export interface CoreCallShapes {
  /** v3 `Approve(cur, cid, tid, to)` · v4 `Approve(cur, cid, to, tid)`. */
  approve: { cid: number; tid: number; to: number };
  /** v3 `TransferFrom(cur, cid, tid, from, to)` · v4 `TransferFrom(cur, cid, from, to, tid)`; null = not offered. */
  transferFrom: { cid: number; from: number; to: number; tid: number } | null;
}

const SHAPES: Record<CoreApiVersion, CoreCallShapes> = {
  3: { approve: { cid: 0, tid: 1, to: 2 }, transferFrom: { cid: 0, tid: 1, from: 2, to: 3 } },
  4: { approve: { cid: 0, to: 1, tid: 2 }, transferFrom: { cid: 0, from: 1, to: 2, tid: 3 } },
};

export function coreCallShapes(v: CoreApiVersion = CORE_API): CoreCallShapes {
  return SHAPES[v];
}

/** Places named values at their positions for this core. */
export function orderArgs<K extends string>(positions: Record<K, number>, values: Record<K, string>): string[] {
  const out: string[] = [];
  for (const k of Object.keys(positions) as K[]) out[positions[k]] = values[k];
  return out;
}

/** Reads named values back out of an argument list. */
export function pickArgs<K extends string>(positions: Record<K, number>, args: readonly string[]): Record<K, string> {
  const out = {} as Record<K, string>;
  for (const k of Object.keys(positions) as K[]) out[k] = args[positions[k]] ?? "";
  return out;
}

/**
 * True when the profile's core has the sinopia4 reads (TokenMediaInfo,
 * TokenCard, CollectionsByEngine, ReservedFingerprints, Version, …).
 */
export const hasCore4Reads = (v: CoreApiVersion = CORE_API) => v >= 4;
