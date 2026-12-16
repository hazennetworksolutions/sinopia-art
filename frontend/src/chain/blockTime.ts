import { chain, MOCK_MODE } from "@/config/chain";

/**
 * The chain's block time, measured from two block headers on our own RPC.
 * Blocks are the truth everywhere on the site; wall-clock times are estimates,
 * and an estimate made with the profile's fixed average drifts when the chain
 * slows down or speeds up (mainnet went from ≈ 3.5 s to ≈ 3.9 s in Dec 2026).
 * Until a measurement lands, and in mock mode, the profile's average is used.
 */

const MIN_MS = 500;
const MAX_MS = 30_000;
const WINDOW = 2_000;

let measured: number | null = null;

/** Milliseconds per block between two headers, or null when the pair is not usable. */
export function msPerBlock(h1: number, t1: number, h2: number, t2: number): number | null {
  if (!(h2 > h1) || !Number.isFinite(t1) || !Number.isFinite(t2)) return null;
  const v = (t2 - t1) / (h2 - h1);
  return v >= MIN_MS && v <= MAX_MS ? Math.round(v) : null;
}

/** The block time every estimate uses: the measured one when there is one. */
export function blockMs(): number {
  return measured ?? chain.avgBlockMs;
}

export function setMeasuredBlockMs(v: number | null): void {
  if (v !== null && v >= MIN_MS && v <= MAX_MS) measured = v;
}

/** For tests. */
export function resetMeasuredBlockMs(): void {
  measured = null;
}

interface StatusJson {
  result?: { sync_info?: { latest_block_height?: string; latest_block_time?: string } };
}
interface BlockJson {
  result?: { block?: { header?: { time?: string } } };
}

/** Reads the head and the block WINDOW blocks earlier from the first RPC that answers. */
export async function measureBlockMs(): Promise<number | null> {
  if (MOCK_MODE) return null;
  for (const ep of chain.rpc) {
    try {
      const s = (await (await fetch(`${ep}/status`, { cache: "no-store", signal: AbortSignal.timeout(6_000) })).json()) as StatusJson;
      const h2 = Number(s.result?.sync_info?.latest_block_height);
      const t2 = Date.parse(s.result?.sync_info?.latest_block_time ?? "");
      if (!Number.isSafeInteger(h2) || h2 <= WINDOW) continue;
      const h1 = h2 - WINDOW;
      const b = (await (await fetch(`${ep}/block?height=${h1}`, { cache: "no-store", signal: AbortSignal.timeout(6_000) })).json()) as BlockJson;
      const t1 = Date.parse(b.result?.block?.header?.time ?? "");
      const v = msPerBlock(h1, t1, h2, t2);
      if (v !== null) {
        setMeasuredBlockMs(v);
        return v;
      }
    } catch {
      // try the next endpoint
    }
  }
  return null;
}
