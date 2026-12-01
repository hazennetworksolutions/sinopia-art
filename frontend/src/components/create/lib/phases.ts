import type { PhaseSpec } from "@/chain/uploadTx";

/** "1.5" GNOT → 1_500_000n ugnot; null when not a decimal with ≤ 6 places. */
export function parseGnotInput(s: string): bigint | null {
  const m = /^(\d{1,9})(?:\.(\d{1,6}))?$/.exec(s.trim());
  if (!m) return null;
  return BigInt(m[1]!) * 1_000_000n + BigInt((m[2] ?? "").padEnd(6, "0") || "0");
}

export interface PhaseForm {
  kind: "public" | "allow";
  set: string;
  /** Blocks after now (phase 1) or after the previous phase ends. */
  gap: number;
  duration: number;
  dutch: boolean;
  startPrice: string;
  floorPrice: string;
  stepBlocks: number;
  stepAmount: string;
  walletCap: number;
}

/** ~2 hours of Onyx blocks (3.54 s): the default sale of a generative collection. */
export const SHORT_SALE_BLOCKS = 2_040;

export const DEFAULT_PHASE: PhaseForm = { kind: "public", set: "", gap: 150, duration: 24_400, dutch: false, startPrice: "1", floorPrice: "1", stepBlocks: 0, stepAmount: "0", walletCap: 0 };

/** Absolute PhaseSpecs from the form, anchored at `height`; null + reason when a value is not a number. */
export function phasesFrom(forms: PhaseForm[], height: number): { phases: PhaseSpec[]; error: string | null } {
  const phases: PhaseSpec[] = [];
  let at = height;
  for (const [i, f] of forms.entries()) {
    const start = parseGnotInput(f.startPrice);
    const floor = f.dutch ? parseGnotInput(f.floorPrice) : start;
    const step = f.dutch ? parseGnotInput(f.stepAmount) : 0n;
    if (start === null || floor === null || step === null) return { phases, error: `Phase ${i + 1}: prices are GNOT amounts like 1 or 0.5 (up to 6 decimals).` };
    const startHeight = at + Math.max(1, Math.floor(f.gap));
    const endHeight = startHeight + Math.max(1, Math.floor(f.duration)) - 1;
    phases.push({
      kind: f.kind,
      set: f.kind === "allow" ? f.set.trim() : "",
      startHeight,
      endHeight,
      startPrice: start,
      floorPrice: floor,
      stepBlocks: f.dutch ? Math.floor(f.stepBlocks) : 0,
      stepAmount: step,
      walletCap: Math.max(0, Math.floor(f.walletCap)),
    });
    at = endHeight;
  }
  return { phases, error: null };
}

