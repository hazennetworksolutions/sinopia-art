import { describe, expect, it, vi } from "vitest";

/**
 * The mock adapter on the sinopia4 profile answers the access-policy reads
 * like core: every registration closed except the bootstrap-opened genesis
 * and upload engines; CreateRefusal mirrors access.gno.
 */

vi.mock("@/config/chain", async (orig) => {
  const actual = await orig<typeof import("@/config/chain")>();
  const raw = (await import("../../../deploy/chains/onyx-1.sinopia4.json")).default;
  return { ...actual, chain: actual.parseProfile(raw), PROFILE_ID: "onyx-1.sinopia4" };
});

const { mockRealms } = await import("./mock/realms.mock");
const { MOCK_ENGINES, DEMO_ADDRESS } = await import("./mock/fixtures");
const { GENESIS_ENGINE_ID, platformEngineId } = await import("@/engines/bundled");
const { classifyRefusal } = await import("./access");

describe("mock realms: engine access policy (sinopia4)", () => {
  it("engine records carry policy and licence count", async () => {
    const list = await mockRealms.engines(0, 50);
    expect(list.find((e) => e.id === GENESIS_ENGINE_ID)?.policy).toBe("open");
    const kilim = list.find((e) => e.manifest.name === "Kilim")!;
    expect(kilim).toMatchObject({ policy: "closed", licences: 0 });
    expect(await mockRealms.enginePolicy(kilim.id)).toBe("closed");
    expect(await mockRealms.licences(kilim.id, 0, 50)).toEqual([]);
    expect(await mockRealms.licence(kilim.id, DEMO_ADDRESS)).toBeNull();
  });

  it("CreateRefusal: closed for a stranger, allowed for the author and on an open engine", async () => {
    const kilim = MOCK_ENGINES.find((e) => e.manifest.name === "Kilim")!;
    expect(classifyRefusal((await mockRealms.createRefusal(kilim.id, DEMO_ADDRESS, ""))!).kind).toBe("closed");
    expect(await mockRealms.createRefusal(kilim.id, kilim.manifest.author, "")).toBe("");
    expect(await mockRealms.createRefusal(GENESIS_ENGINE_ID, DEMO_ADDRESS, "")).toBe("");
    expect(await mockRealms.createRefusal("gno.land/r/none", DEMO_ADDRESS, "")).toBe("unknown engine gno.land/r/none");
  });

  it("Studio lists the v2 and new engines with their policy: Katman open, the nine signature engines closed", async () => {
    const list = await mockRealms.engines(0, 50);
    const names = ["kilimv2", "stratav2", "rubricav2", "cantierev2", "giornatev2", "sima", "cinar", "ebru", "pafta", "katman"];
    for (const n of names) {
      const e = list.find((x) => x.id === platformEngineId(n));
      expect(e, n).toBeDefined();
      expect(e!.policy, n).toBe(n === "katman" ? "open" : "closed");
    }
    expect(list.find((x) => x.id === platformEngineId("cinar"))!.manifest.living).toBe(true);
    expect(await mockRealms.createRefusal(platformEngineId("katman"), DEMO_ADDRESS, "")).toBe("");
    expect(classifyRefusal((await mockRealms.createRefusal(platformEngineId("pafta"), DEMO_ADDRESS, ""))!).kind).toBe("closed");
  });
});
