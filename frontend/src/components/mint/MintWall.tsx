"use client";

import type { Collection } from "@/chain/schemas";
import { formatInt } from "@/chain/format";

/** Walls larger than this would need tiles too small to read; the progress bar covers them. */
export const WALL_MAX = 256;

/** Columns for a near-square wall: 64 → 8, 100 → 10, 256 → 16. */
export function wallColumns(supply: number): number {
  return Math.min(16, Math.max(4, Math.ceil(Math.sqrt(supply))));
}

export function showWall(c: Collection): boolean {
  return c.mode !== "open" && c.maxSupply > 0 && c.maxSupply <= WALL_MAX && c.state !== "final";
}

/** A minted token before the reveal: sealed, the lunette of the mark pressed into it. */
function Sealed({ tid }: { tid: number }) {
  return (
    <li className="wall-tile wall-sealed" title={`#${tid}: minted, sealed until the reveal`}>
      <svg aria-hidden="true" viewBox="0 0 40 40" className="h-1/2 w-1/2">
        <path d="M11 33V19a9 9 0 0 1 18 0v14Z" fill="var(--accent)" opacity="0.9" />
        <path d="M5 30V16a9 9 0 0 1 18 0" fill="none" stroke="var(--sinopia)" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
      <span className="sr-only">Token {tid}, minted, sealed until the reveal</span>
    </li>
  );
}

/** A sheet not minted yet: only its red underdrawing. */
function Open({ tid }: { tid: number }) {
  return (
    <li className="wall-tile wall-open" title={`#${tid}: not minted yet`}>
      <span className="sr-only">Token {tid}, not minted yet</span>
    </li>
  );
}

/**
 * The whole edition as a wall: every minted token a sealed card, every sheet
 * still for sale a red underdrawing. The cards turn over at the reveal (the
 * reveal grid takes over then).
 */
export function MintWall({ c }: { c: Collection }) {
  if (!showWall(c)) return null;
  const cols = wallColumns(c.maxSupply);
  const left = Math.max(0, c.maxSupply - c.minted);
  return (
    <section aria-labelledby="wall" className="panel flex flex-col gap-4 p-4 sm:p-6" data-testid="mint-wall">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="wall" className="font-semibold">
          The edition
        </h2>
        <p className="font-mono text-xs text-muted">
          {formatInt(c.minted)} sealed · {formatInt(left)} open
        </p>
      </div>
      <ul className="grid gap-1.5 sm:gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} aria-live="polite">
        {Array.from({ length: c.maxSupply }, (_, i) =>
          i < c.minted ? <Sealed key={i} tid={i + 1} /> : <Open key={i} tid={i + 1} />,
        )}
      </ul>
      <p className="text-xs text-ink-2">
        Each sealed card is a minted token. Nobody knows which artwork it holds until the sale ends and both secrets are
        revealed; then every card turns over.
      </p>
    </section>
  );
}
