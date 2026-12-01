"use client";

import { useSyncExternalStore } from "react";
import type { MintedRange } from "@/chain/mintFlow";

/**
 * The wallet's last confirmed mint per collection, kept for this page visit.
 * The mint form (and its tx state) unmounts when a mint sells the collection
 * out — the page switches to the sold-out / reveal view — so the success panel
 * would vanish exactly for the collector who bought the last tokens. MintView
 * reads this store and keeps showing that panel. In memory only.
 */
export interface LastMint {
  range: MintedRange | null;
  height: number;
  hash: string;
}

const byCid = new Map<string, LastMint>();
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function setLastMint(cid: string, m: LastMint | null) {
  const cur = byCid.get(cid);
  if (m === null) {
    if (!cur) return;
    byCid.delete(cid);
  } else {
    if (cur && cur.hash === m.hash) return;
    byCid.set(cid, m);
  }
  emit();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useLastMint(cid: string): LastMint | null {
  return useSyncExternalStore(
    subscribe,
    () => byCid.get(cid) ?? null,
    () => null,
  );
}
