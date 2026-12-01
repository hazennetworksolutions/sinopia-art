import { describe, expect, it } from "vitest";
import { CollectionSchema, EligibilitySchema, EngineSchema, PhaseListSchema, ProvenanceSchema } from "./schemas";

// Shapes as written by platform/realms r/core and r/mint/v1 (JSONWriter output).
const A = "g1c9ghmlhspgnmql8s4vk8u46y43mkd0v4en5d4w";

describe("realm JSON normalization", () => {
  it("maps a draft collection (no launch fields) onto the UI shape", () => {
    const c = CollectionSchema.parse({
      cid: "1", name: "OG", symbol: "OG", description: "", creator: A,
      engine: "gno.land/r/x/art/engines/genesis", params: "{}", minter: "gno.land/r/x/art/mint/v1",
      state: "draft", maxSupply: 1000, minted: 0, reserved: 0, royaltyBps: 500, royaltyAddress: A,
      primaryPayees: "", royaltyPayees: "", startHeight: 0, endHeight: 0, createdHeight: 5, token: "1",
    });
    expect(c).toMatchObject({ id: "1", engineID: "gno.land/r/x/art/engines/genesis", badge: "pending", revealDeadline: 0 });
  });

  it("treats empty provenance strings as not revealed", () => {
    const p = ProvenanceSchema.parse({
      cid: "1", chainId: "onyx-1", state: "closed", minted: 3, reserved: 0, useBeacon: true,
      creatorCommit: "ab", beaconCommit: "", entropy: "cd", creatorSecret: "", beaconSecret: "", salt: "", badge: "",
      revealDeadline: 10, finalHeight: 0, verified: false,
    });
    expect(p).toMatchObject({ beaconCommit: null, creatorSecret: null, salt: null, badge: "pending" });
  });

  it("nests the flat engine record and derives claimed from status", () => {
    const e = EngineSchema.parse({
      id: "gno.land/r/x/art/engines/genesis", name: "Genesis", version: "1", description: "", license: "CC0",
      author: A, paramsSchema: "{}", traitTypes: ["Palette"], living: false, maxSvgBytes: 65536,
      fingerprint: "ff", status: "unclaimed", registeredHeight: 1,
    });
    expect(e.manifest.maxSVGBytes).toBe(65536);
    expect(e).toMatchObject({ claimed: false, status: "unverified" });
  });

  it("indexes phases by position and reads 'no phase' eligibility", () => {
    const phases = PhaseListSchema.parse([
      { kind: "public", set: "", startHeight: 1, endHeight: 9, startPrice: 5, floorPrice: 5, stepBlocks: 0, stepAmount: 0, walletCap: 2 },
    ]);
    expect(phases[0]?.index).toBe(0);
    expect(EligibilitySchema.parse({ phase: -1, eligible: false, reason: "no sale phase is open at height 3" })).toMatchObject({ phase: null, remainingCap: 0 });
  });

  // Shapes read back from onyx-1 on 2026-10-31 (collection 2, scripts/e2e-onyx.sh).
  it("reads a live Dutch phase and an open-phase eligibility with no wallet cap", () => {
    const [p] = PhaseListSchema.parse([
      { kind: "public", set: "", startHeight: 798209, endHeight: 798259, startPrice: 3000000, floorPrice: 1000000, stepBlocks: 10, stepAmount: 500000, walletCap: 3 },
    ]);
    expect(p).toMatchObject({ index: 0, stepBlocks: 10 });
    const open = EligibilitySchema.parse({ phase: 0, kind: "public", eligible: true, reason: "", remainingCap: -1, price: 3000000 });
    expect(open.remainingCap).toBe(Number.MAX_SAFE_INTEGER);
    expect(open.price).toBe(3000000);
    expect(Math.min(open.remainingCap, 10)).toBe(10);
    expect(EligibilitySchema.parse({ phase: 0, kind: "public", eligible: false, reason: "wallet cap reached", remainingCap: 0, price: 1 }).remainingCap).toBe(0);
    expect(() => EligibilitySchema.parse({ phase: 0, eligible: true, reason: "", remainingCap: -2 })).toThrow();
  });
});
