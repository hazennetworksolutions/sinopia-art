import { describe, expect, it } from "vitest";
import { mockRealms } from "./mock/realms.mock";
import { svgToDataUri } from "./sanitize";
import { runVerification, type StepStatus } from "./verify";

async function verify(tid: string, tamper = false) {
  const collection = await mockRealms.collection("1");
  const engine = await mockRealms.engine(collection.engineID);
  const uri = await mockRealms.tokenArt("1", tid);
  const displayedUri = tamper ? svgToDataUri(`<svg xmlns="http://www.w3.org/2000/svg"/>`) : uri;
  const steps: Record<string, StepStatus> = {};
  const ok = await runVerification(
    mockRealms,
    { collection, engine, token: { tid, displayedUri }, endpoint: 1, endpointHost: "test" },
    (id, status) => (steps[id] = status),
  );
  return { ok, steps };
}

describe("verification flow (mock chain)", () => {
  it("passes every step for an untouched token", async () => {
    const { ok, steps } = await verify("7");
    expect(ok).toBe(true);
    expect(Object.values(steps).every((s) => s === "ok")).toBe(true);
  });

  it("flags artwork that differs from the chain's re-render", async () => {
    const { ok, steps } = await verify("7", true);
    expect(ok).toBe(false);
    expect(steps.render).toBe("fail");
    expect(steps.seed).toBe("ok");
  });
});

describe("verification flow, sinopia4 open collection", () => {
  it("skips the secrets, recomputes the open salt, expects the open badge", async () => {
    const { openSaltOf } = await import("./provenance");
    const collection = { ...(await mockRealms.collection("1")), mode: "open" as const, badge: "open" as const };
    const engine = await mockRealms.engine(collection.engineID);
    const salt = await openSaltOf("art", "onyx-1", "1");
    const prov = {
      mode: "open" as const, domain: "art", chainId: "onyx-1", cid: "1", creatorCommit: "", beaconCommit: null, creatorSecret: null,
      beaconSecret: null, entropy: "", salt, badge: "open" as const, beaconSource: "", round: 0, reserves: [],
    };
    const steps: Record<string, StepStatus> = {};
    const api = { provenance: async () => prov, tokenSeed: async () => "", renderWith: async () => "" };
    const ok = await runVerification(api, { collection, engine, endpoint: 1, endpointHost: "test" }, (id, s) => (steps[id] = s));
    expect(steps).toMatchObject({ fetch: "ok", creator: "skip", beacon: "skip", salt: "ok", badge: "ok", engine: "ok" });
    expect(ok).toBe(true);
    // a reveal-mode salt presented as open fails
    const bad = { ...prov, salt: "00".repeat(32) };
    const ok2 = await runVerification({ ...api, provenance: async () => bad }, { collection, engine, endpoint: 1, endpointHost: "test" }, (id, s) => (steps[id] = s));
    expect(ok2).toBe(false);
    expect(steps.salt).toBe("fail");
  });
});
