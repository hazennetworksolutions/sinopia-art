import { afterEach, describe, expect, it, vi } from "vitest";

// Raw qeval answers recorded from onyx-1 on 2026-10-31 (read-only queries);
// the GetApproved("5") and Paused("mint") lines are synthetic (same shapes).
const ANSWERS: Record<string, string> = {
  'Token("1").GetApproved("4")':
    '("" .uverse.address)\n(&(struct{("token id not approved for anyone" string)} errors.errorString) *errors.errorString)',
  'Token("1").GetApproved("5")': '("g1rgkq0xffznzrsempr4hqqgh5u6g7fnz3x9lr0s" .uverse.address)\n(nil error)',
  'Token("1").IsApprovedForAll(address("g1nelq24z8gwzmusc82fhacxpe9s785s68l8l2ap"), address("g1rgkq0xffznzrsempr4hqqgh5u6g7fnz3x9lr0s"))': "(false bool)",
  'Paused("trade")': "(false bool)",
  'Paused("mint")': "(true bool)",
};

vi.mock("./rpc", async (orig) => ({
  ...(await orig<typeof import("./rpc")>()),
  qeval: vi.fn(async (_pkg: string, expr: string) => {
    const a = ANSWERS[expr];
    if (a === undefined) throw new Error(`unexpected qeval ${expr}`);
    return a;
  }),
}));

const { liveRealms } = await import("./realms.live");

afterEach(() => vi.clearAllMocks());

describe("live pre-flight reads", () => {
  it("parses GetApproved with and without an approval", async () => {
    expect(await liveRealms.approvedFor("1", "4")).toBeNull();
    expect(await liveRealms.approvedFor("1", "5")).toBe("g1rgkq0xffznzrsempr4hqqgh5u6g7fnz3x9lr0s");
  });
  it("parses IsApprovedForAll and Paused", async () => {
    expect(
      await liveRealms.approvedForAll("1", "g1nelq24z8gwzmusc82fhacxpe9s785s68l8l2ap", "g1rgkq0xffznzrsempr4hqqgh5u6g7fnz3x9lr0s"),
    ).toBe(false);
    expect(await liveRealms.paused("trade")).toBe(false);
    expect(await liveRealms.paused("mint")).toBe(true);
  });
  it("refuses a malformed address before it reaches the node", async () => {
    await expect(liveRealms.approvedForAll("1", "g1bad", "g1bad")).rejects.toThrow(/invalid address/);
  });
});

describe("sinopia3 profile: the sinopia4-only reads answer without a chain read", () => {
  it("returns not-available values and never queries core for them", async () => {
    const { qeval } = await import("./rpc");
    expect(await liveRealms.coreVersion()).toBe("");
    expect(await liveRealms.tokenMediaInfo("1", "1")).toBeNull();
    expect(await liveRealms.collectionsByEngine("x", 0, 10)).toBeNull();
    expect(await liveRealms.reservedFingerprints()).toEqual([]);
    expect(await liveRealms.reservation("g1nelq24z8gwzmusc82fhacxpe9s785s68l8l2ap", "00".repeat(32))).toBeNull();
    expect(qeval).not.toHaveBeenCalled();
  });
});
