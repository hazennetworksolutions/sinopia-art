/**
 * ugnot arithmetic. Every amount that ends up in a transaction is an
 * integer: values that come from the chain or the UI as JS numbers are
 * checked with `Number.isSafeInteger` and converted to bigint before any
 * multiplication, so `count × price` can never lose precision (the realms'
 * `types.MaxUnitPrice` is 1e15 ugnot, ten of them already exceed 2^53).
 */

/** `types.MaxUnitPrice` in p/types/v1 (realm limit for a unit or listing price). */
export const MAX_UNIT_PRICE_UGNOT = 1_000_000_000_000_000n;

export class AmountError extends Error {
  override name = "AmountError";
}

/** Converts a safe, non-negative integer (number, bigint or decimal string) to bigint. */
export function toUgnot(v: number | bigint | string, what = "amount"): bigint {
  if (typeof v === "bigint") {
    if (v < 0n) throw new AmountError(`${what} must not be negative`);
    return v;
  }
  if (typeof v === "number") {
    if (!Number.isSafeInteger(v) || v < 0) throw new AmountError(`${what} must be a whole number of ugnot`);
    return BigInt(v);
  }
  if (!/^(0|[1-9]\d{0,30})$/.test(v)) throw new AmountError(`${what} must be a whole number of ugnot`);
  return BigInt(v);
}

/** A price the realms accept: 1 ≤ p ≤ MaxUnitPrice. */
export function assertUnitPrice(v: number | bigint, what = "price"): bigint {
  const p = toUgnot(v, what);
  if (p < 1n || p > MAX_UNIT_PRICE_UGNOT) throw new AmountError(`${what} must be between 1 ugnot and 1,000,000,000 GNOT`);
  return p;
}

/** A mint's max unit price: 0 (a free phase) ≤ p ≤ MaxUnitPrice. */
export function assertMintPrice(v: number | bigint, what = "max unit price"): bigint {
  const p = toUgnot(v, what);
  if (p > MAX_UNIT_PRICE_UGNOT) throw new AmountError(`${what} must be between 0 and 1,000,000,000 GNOT`);
  return p;
}

/** `std.Coins` string for one ugnot amount; "" for zero, as MsgCall expects. */
export function coins(ugnot: bigint): string {
  if (ugnot < 0n) throw new AmountError("negative coins");
  return ugnot === 0n ? "" : `${ugnot}ugnot`;
}

/** Parses "123ugnot" (or "") back to bigint. Any other denom or shape is refused. */
export function parseCoins(s: string): bigint {
  if (s === "") return 0n;
  const m = /^(0|[1-9]\d{0,30})ugnot$/.exec(s);
  if (!m?.[1]) throw new AmountError(`unexpected coins "${s.slice(0, 40)}"`);
  return BigInt(m[1]);
}

/** ceil(a × num / den) in integers. */
export function mulDivCeil(a: bigint, num: bigint, den: bigint): bigint {
  if (den <= 0n) throw new AmountError("division by zero");
  return (a * num + den - 1n) / den;
}

/** Numeric value for display/legacy code paths; refuses values beyond 2^53. */
export function toSafeNumber(v: bigint): number {
  if (v > BigInt(Number.MAX_SAFE_INTEGER) || v < -BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new AmountError("amount exceeds the safe display range");
  }
  return Number(v);
}
