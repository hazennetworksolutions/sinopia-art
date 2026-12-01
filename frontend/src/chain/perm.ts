import { sha256Hex } from "./provenance";

/**
 * Token → slot → artwork assignment of uploaded collections (design §7),
 * byte-identical with `media.PermKey` / `media.Permute` and
 * `assets.SlotArtwork` (p/media/v2, unchanged from v1). Golden vectors:
 * docs/test-vectors/upload-v2.json (gen-upload-v2.py).
 *
 *   K           = sha256hex("art|upload|perm|v1|" + collectionID + "|" + salt)
 *   slot(tid)   = Permute(K, slots, tid-1)      (single-artwork stores: tid-1)
 *   (art, ed)   = SlotArtwork(slotEnds, slot)   (ed is 1-based)
 *
 * Permute is a 4-round Feistel network over b bits (b even, ≥ 2,
 * 2^b ≥ n) with cycle walking, so it is a bijection on [0, n).
 * Round function: F = big-endian uint64 of the first 8 bytes of
 * sha256(K + "|" + r + "|" + R) masked to h = b/2 bits; r and R are
 * written in decimal.
 */

export const PERM_DOMAIN = "art|upload|perm|v1|";

/** K for collection `cid` (core collection id) and its final salt (hex). */
export function permKey(cid: string, salt: string): Promise<string> {
  return sha256Hex(`${PERM_DOMAIN}${cid}|${salt}`);
}

function bitLen(v: number): number {
  return v <= 0 ? 0 : Math.floor(Math.log2(v)) + 1;
}

async function roundF(key: string, r: number, right: number, mask: bigint): Promise<number> {
  const hex = await sha256Hex(`${key}|${r}|${right}`);
  return Number(BigInt(`0x${hex.slice(0, 16)}`) & mask);
}

export async function permute(keyHex: string, n: number, x: number): Promise<number> {
  if (!Number.isSafeInteger(n) || n < 1 || n > 2 ** 40) throw new RangeError("permute: n must be ≥ 1");
  if (!Number.isSafeInteger(x) || x < 0 || x >= n) throw new RangeError("permute: x out of range");
  if (n === 1) return 0;
  let b = bitLen(n - 1);
  if (b < 2) b = 2;
  if (b % 2) b++;
  const h = b / 2;
  const mask = (1n << BigInt(h)) - 1n;
  const half = 2 ** h;
  // Cycle walking: a few walks on average since 2^b < 4n; the bound only guards a broken hash.
  for (let walk = 0; walk < 2 ** b; walk++) {
    let left = Math.floor(x / half);
    let right = x % half;
    for (let r = 0; r < 4; r++) {
      const f = await roundF(keyHex, r, right, mask);
      [left, right] = [right, left ^ f];
    }
    x = left * half + right;
    if (x < n) return x;
  }
  throw new Error("permute: cycle walk did not terminate");
}

export interface SlotHit {
  /** Artwork index (0-based) in the sealed store. */
  index: number;
  /** 1-based position inside the artwork's slot range. */
  edition: number;
  /** The artwork's editions (slot range length). */
  editions: number;
}

/**
 * `assets.SlotArtwork`: artwork i covers slots [slotEnd(i-1), slotEnd(i)).
 * `slotEnds` is the prefix sum of editions (exclusive), strictly increasing.
 */
export function slotArtwork(slotEnds: readonly number[], slot: number): SlotHit {
  const total = slotEnds.at(-1) ?? 0;
  if (!Number.isInteger(slot) || slot < 0 || slot >= total) throw new RangeError("slot out of range");
  let lo = 0;
  let hi = slotEnds.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (slotEnds[mid]! > slot) hi = mid;
    else lo = mid + 1;
  }
  const start = lo === 0 ? 0 : slotEnds[lo - 1]!;
  return { index: lo, edition: slot - start + 1, editions: slotEnds[lo]! - start };
}

/** Prefix sums of editions, as assets/v1 stores them in `slotEnd`. */
export function slotEndsOf(editions: readonly number[]): number[] {
  let acc = 0;
  return editions.map((e) => {
    if (!Number.isInteger(e) || e < 1) throw new RangeError("editions must be ≥ 1");
    acc += e;
    return acc;
  });
}

export interface Assignment extends SlotHit {
  slot: number;
  /** "shuffled" (Feistel over the slots) or "edition" (single-artwork store: slot = tid-1). */
  mode: "shuffled" | "edition";
}

/** Full assignment of token `tid` (1-based), recomputed in the browser from the salt and the store's editions. */
export async function assignToken(cid: string, salt: string, tid: number, slotEnds: readonly number[]): Promise<Assignment> {
  const slots = slotEnds.at(-1) ?? 0;
  if (!Number.isInteger(tid) || tid < 1 || tid > slots) throw new RangeError("token id out of range");
  if (slotEnds.length === 1) return { ...slotArtwork(slotEnds, tid - 1), slot: tid - 1, mode: "edition" };
  const slot = await permute(await permKey(cid, salt), slots, tid - 1);
  return { ...slotArtwork(slotEnds, slot), slot, mode: "shuffled" };
}
