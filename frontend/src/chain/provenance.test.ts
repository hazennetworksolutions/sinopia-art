import { describe, expect, it } from "vitest";
import { commitPreimage, expectedBadge, saltPreimage, seedOf, seedPreimage, sha256Hex } from "./provenance";

describe("provenance hashing", () => {
  it("uses standard SHA-256 hex (FIPS 180-2 vector)", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("builds domain-separated preimages exactly as specified in §4.2", () => {
    expect(commitPreimage("art", "onyx-1", "7", "creator", "s")).toBe("art|commit|v2|onyx-1|7|creator|s");
    expect(saltPreimage("art", "7", "a", "", "e")).toBe("art|salt|v2|7|a||e");
    expect(seedPreimage("art", "7", "42", "f0")).toBe("art|seed|v1|7|42|f0");
  });

  it("gives every token of a collection a different seed", async () => {
    const a = await seedOf("art", "1", "1", "salt");
    const b = await seedOf("art", "1", "2", "salt");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(b);
  });

  it("derives the fairness badge from which secrets were revealed", () => {
    expect(expectedBadge({ creatorSecret: "a", beaconSecret: "b", salt: "x" })).toBe("2/2");
    expect(expectedBadge({ creatorSecret: "a", beaconSecret: null, salt: "x" })).toBe("creator-only");
    expect(expectedBadge({ creatorSecret: null, beaconSecret: "b", salt: "x" })).toBe("beacon-only");
    expect(expectedBadge({ creatorSecret: null, beaconSecret: null, salt: "x" })).toBe("fallback");
    expect(expectedBadge({ creatorSecret: null, beaconSecret: null, salt: null })).toBe("pending");
    // sinopia4 open mode: always "open" once final, never a fairness badge (I-17)
    expect(expectedBadge({ mode: "open", creatorSecret: null, beaconSecret: null, salt: "x" })).toBe("open");
    expect(expectedBadge({ mode: "open", creatorSecret: null, beaconSecret: null, salt: null })).toBe("pending");
    expect(expectedBadge({ mode: "reveal", creatorSecret: "a", beaconSecret: "b", salt: "x" })).toBe("2/2");
  });
});
