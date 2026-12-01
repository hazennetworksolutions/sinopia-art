import type { Phase } from "./schemas";

/**
 * Dutch auction price, mirroring `mint.Price(cid, height)` (design §4.5):
 *   price(h) = max(floor, start − ⌊(h − startH) / stepBlocks⌋ × stepAmount)
 * The chain is authoritative; this is used to draw the curve and to
 * pre-fill `maxUnitPrice`, never to decide what a collector pays.
 */
export function phasePrice(p: Phase, height: number): number {
  if (height <= p.startHeight) return p.startPrice;
  if (p.startPrice === p.floorPrice || p.stepAmount === 0) return p.floorPrice;
  const steps = Math.floor((height - p.startHeight) / p.stepBlocks);
  return Math.max(p.floorPrice, p.startPrice - steps * p.stepAmount);
}

export function isDutch(p: Phase): boolean {
  return p.startPrice > p.floorPrice && p.stepAmount > 0;
}

/** Height at which the price first reaches the floor. */
export function floorHeight(p: Phase): number {
  if (!isDutch(p)) return p.startHeight;
  const steps = Math.ceil((p.startPrice - p.floorPrice) / p.stepAmount);
  return Math.min(p.endHeight, p.startHeight + steps * p.stepBlocks);
}

/** Step-function vertices for drawing the curve between start and end height. */
export function curvePoints(p: Phase): { height: number; price: number }[] {
  const pts: { height: number; price: number }[] = [];
  let h = p.startHeight;
  let price = phasePrice(p, h);
  pts.push({ height: h, price });
  if (isDutch(p)) {
    while (h < p.endHeight && price > p.floorPrice) {
      h = Math.min(p.endHeight, h + p.stepBlocks);
      pts.push({ height: h, price });
      price = phasePrice(p, h);
      pts.push({ height: h, price });
    }
  }
  if (h < p.endHeight) pts.push({ height: p.endHeight, price });
  return pts;
}

export function activePhase(phases: Phase[], height: number): Phase | null {
  return phases.find((p) => height >= p.startHeight && height <= p.endHeight) ?? null;
}

export function nextPhase(phases: Phase[], height: number): Phase | null {
  return phases.filter((p) => p.startHeight > height).sort((a, b) => a.startHeight - b.startHeight)[0] ?? null;
}

/** Blocks until the next price step (null if the price is already final). */
export function blocksToNextStep(p: Phase, height: number): number | null {
  if (!isDutch(p) || height >= floorHeight(p) || height > p.endHeight) return null;
  if (height < p.startHeight) return p.startHeight - height;
  const into = (height - p.startHeight) % p.stepBlocks;
  return p.stepBlocks - into;
}

export interface MintQuote {
  unitPrice: number;
  count: number;
  subtotal: number;
  depositEstimate: number;
  total: number;
}

/**
 * How mint/v1 splits a primary sale of `amount` (mint.Quote): protocol fee
 * (frozen at Launch), the engine author's fee (0 when the creator is the
 * author) and the rest to the creator's payees. Integer math, rounding down
 * like safe.BpsOf.
 */
export function primarySplit(amount: number, protocolBps: number, engineBps: number) {
  const a = BigInt(amount);
  const protocol = (a * BigInt(protocolBps)) / 10_000n;
  const engine = (a * BigInt(engineBps)) / 10_000n;
  return { protocol, engine, creator: a - protocol - engine };
}

/**
 * Storage deposit of a mint, measured on onyx-1 (2026-11-01, sinopia2) and
 * in the realms' z_bytes_* filetests (100 ugnot/byte): about 206,000 ugnot
 * per token (the grc721 owner entry; the packed token state adds ~16 B),
 * plus ~205,000 once for a wallet's first token of the collection (its
 * grc721 balance entry). A wallet's first mint of 1 token ~410,800, of 2
 * tokens 616,100; a repeat mint 206,500. Shown as an upper estimate.
 * sinopia4 core-final round: + 4,100 ugnot for a new first-owner run
 * (41 B; a wallet minting again right after itself adds nothing) and
 * ~107,000 once per 128 tokens for the first mint of a bucket (1,068 B);
 * the worst case stays under the 1.5x deposit cap.
 */
export const MINT_DEPOSIT_BASE_UGNOT = 205_000;
export const DEPOSIT_PER_TOKEN_UGNOT = 206_000;

export function mintDeposit(count: number): number {
  return MINT_DEPOSIT_BASE_UGNOT + DEPOSIT_PER_TOKEN_UGNOT * count;
}

export function quoteMint(unitPrice: number, count: number): MintQuote {
  const subtotal = unitPrice * count;
  const depositEstimate = mintDeposit(count);
  return { unitPrice, count, subtotal, depositEstimate, total: subtotal + depositEstimate };
}
