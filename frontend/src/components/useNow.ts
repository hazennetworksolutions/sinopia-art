import { useSyncExternalStore } from "react";

/**
 * Wall-clock seconds (ms, floored to the second) that re-render once a
 * second, for countdowns. 0 during static pre-render and hydration, so the
 * server HTML never contains a time.
 */
function subscribe(onTick: () => void): () => void {
  const id = setInterval(onTick, 1_000);
  return () => clearInterval(id);
}

const snapshot = () => Math.floor(Date.now() / 1000) * 1000;

export function useNow(): number {
  return useSyncExternalStore(subscribe, snapshot, () => 0);
}
