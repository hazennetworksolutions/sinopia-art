import { describe, expect, it } from "vitest";
import { blocksToNextStep, curvePoints, floorHeight, phasePrice, quoteMint, mintDeposit, primarySplit } from "./price";
import type { Phase } from "./schemas";

const G = 1_000_000;
const dutch: Phase = {
  index: 1, kind: "public", set: "", startHeight: 1000, endHeight: 5000,
  startPrice: 90 * G, floorPrice: 30 * G, stepBlocks: 500, stepAmount: 10 * G, walletCap: 5,
};
const fixed: Phase = { ...dutch, startPrice: 30 * G, floorPrice: 30 * G, stepAmount: 0, stepBlocks: 1 };

describe("Dutch price", () => {
  it("starts at the start price and steps down on block boundaries", () => {
    expect(phasePrice(dutch, 900)).toBe(90 * G);
    expect(phasePrice(dutch, 1000)).toBe(90 * G);
    expect(phasePrice(dutch, 1499)).toBe(90 * G);
    expect(phasePrice(dutch, 1500)).toBe(80 * G);
    expect(phasePrice(dutch, 2499)).toBe(70 * G);
    expect(phasePrice(dutch, 2999)).toBe(60 * G);
  });
  it("never goes below the floor", () => {
    expect(phasePrice(dutch, 4000)).toBe(30 * G);
    expect(phasePrice(dutch, 1_000_000)).toBe(30 * G);
  });
  it("treats start == floor as a fixed price", () => {
    expect(phasePrice(fixed, 1_000_000)).toBe(30 * G);
    expect(curvePoints(fixed)).toEqual([{ height: 1000, price: 30 * G }, { height: 5000, price: 30 * G }]);
  });
  it("finds the floor height and the next step", () => {
    expect(floorHeight(dutch)).toBe(4000);
    expect(blocksToNextStep(dutch, 1200)).toBe(300);
    expect(blocksToNextStep(dutch, 4000)).toBeNull();
    expect(blocksToNextStep(dutch, 800)).toBe(200);
  });
  it("draws a step curve that agrees with phasePrice", () => {
    const pts = curvePoints(dutch);
    expect(pts[0]).toEqual({ height: 1000, price: 90 * G });
    expect(pts.at(-1)).toEqual({ height: 5000, price: 30 * G });
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      expect(b.height).toBeGreaterThanOrEqual(a.height);
      if (b.height > a.height) expect(phasePrice(dutch, a.height)).toBe(a.price);
    }
  });
});

describe("quoteMint", () => {
  it("adds the storage deposit estimate", () => {
    expect(quoteMint(70 * G, 3)).toEqual({
      unitPrice: 70 * G, count: 3, subtotal: 210 * G,
      depositEstimate: mintDeposit(3), total: 210 * G + mintDeposit(3),
    });
  });

  it("covers the deposits measured on onyx-1", () => {
    expect(mintDeposit(1)).toBeGreaterThanOrEqual(410_800); // a wallet's first mint (sinopia2, filetests)
    expect(mintDeposit(2)).toBeGreaterThanOrEqual(616_100);
  });
});

describe("primarySplit (mint/v1 split, engine-author fee)", () => {
  it("matches mint.Quote on onyx-1 (sinopia2 cid 2: 2 GNOT, 250 bps protocol, 100 bps engine)", () => {
    expect(primarySplit(2_000_000, 250, 100)).toEqual({ protocol: 50_000n, engine: 20_000n, creator: 1_930_000n });
  });
  it("rounds each fee down and gives the remainder to the creator (I-4)", () => {
    const s = primarySplit(20_002, 250, 100);
    expect(s).toEqual({ protocol: 500n, engine: 200n, creator: 19_302n });
    expect(s.protocol + s.engine + s.creator).toBe(20_002n);
    expect(primarySplit(10_000, 250, 0).engine).toBe(0n); // creator is the engine author
  });
});
