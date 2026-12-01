import type { Collection } from "./schemas";

type DropFields = Pick<Collection, "id" | "state" | "minted">;

/** A collection the platform made for its own testing (profile `testCollections`). */
export const isTestCollection = (c: Pick<Collection, "id">, testIds: readonly string[]): boolean => testIds.includes(c.id);

/**
 * The sale is over and nobody minted: there is nothing to reveal, so the
 * "Reveal pending" badge and the reveal countdown would only confuse.
 */
export const endedEmpty = (c: Pick<Collection, "state" | "minted">): boolean =>
  c.minted === 0 && (c.state === "closed" || c.state === "revealing");

/**
 * The live drop of the home page: a sale that is open or about to open,
 * never a test collection.
 */
export function liveDrop<T extends DropFields>(all: readonly T[] | undefined, testIds: readonly string[]): T | undefined {
  const real = (all ?? []).filter((c) => !isTestCollection(c, testIds));
  return real.find((c) => c.state === "minting") ?? real.find((c) => c.state === "scheduled");
}

/**
 * The Mint page without `?c=`: the live drop, else a sale that ended and is
 * waiting for its reveal. Test collections and sales that ended with nothing
 * minted are skipped.
 */
export function currentDrop<T extends DropFields>(all: readonly T[] | undefined, testIds: readonly string[]): T | undefined {
  const live = liveDrop(all, testIds);
  if (live) return live;
  const real = (all ?? []).filter((c) => !isTestCollection(c, testIds) && !endedEmpty(c));
  return real.find((c) => c.state === "closed") ?? real.find((c) => c.state === "revealing");
}

/**
 * The home page's showcase while no drop is live: the latest revealed
 * collections (Final, something minted, not a platform test), newest first.
 */
export function recentlyRevealed<T extends DropFields>(all: readonly T[] | undefined, testIds: readonly string[], n = 4): T[] {
  return (all ?? [])
    .filter((c) => c.state === "final" && c.minted > 0 && !isTestCollection(c, testIds))
    .sort((a, b) => Number(b.id) - Number(a.id))
    .slice(0, n);
}
