import { describe, expect, it, vi } from "vitest";

// The wizard's commitment self-check reads core's Commit() formula from the profile's safe package.
vi.mock("@/config/chain", async (orig) => {
  const actual = await orig<typeof import("@/config/chain")>();
  const raw = (await import("../../../deploy/chains/onyx-1.sinopia4.json")).default;
  return { ...actual, chain: actual.parseProfile(raw) };
});

describe("creatorRealms on sinopia4", () => {
  it("reads the safe/v2 package (sinopia4 has no safe/v1)", async () => {
    const { creatorRealms } = await import("./uploadRules");
    expect(creatorRealms().safe).toBe("gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/safe/v2");
  });
});
