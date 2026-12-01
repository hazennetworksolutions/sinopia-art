import { describe, expect, it } from "vitest";
import type { Engine } from "@/chain/schemas";
import { creatableEngines } from "./StepEngine";

const AUTHOR = "g1nm8kd8hsmp6pr7mudj2c3y2hnmnl8awx7vcz4m";
const OTHER = "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06";

const engine = (id: string, policy: Engine["policy"]): Engine =>
  ({
    id: `gno.land/r/x/engines/${id}`,
    status: "reviewed",
    policy,
    effectiveFeeBps: 100,
    manifest: { name: id, version: "1.0.0", description: "", author: AUTHOR, feeBps: 100, kind: "svg", paramsSchema: "{}", maxSVGBytes: 1 },
  }) as unknown as Engine;

describe("creatableEngines", () => {
  const list = [engine("sima", "closed"), engine("ebru", "open"), engine("pafta", "licensed"), engine("old", undefined)];

  it("hides other authors' signature engines", () => {
    expect(creatableEngines(list, OTHER).map((e) => e.manifest.name)).toEqual(["ebru", "pafta", "old"]);
    expect(creatableEngines(list, null).map((e) => e.manifest.name)).toEqual(["ebru", "pafta", "old"]);
  });

  it("keeps a signature engine for its author", () => {
    expect(creatableEngines(list, AUTHOR).map((e) => e.manifest.name)).toEqual(["sima", "ebru", "pafta", "old"]);
  });

  it("is empty when every engine is someone else's signature engine", () => {
    expect(creatableEngines([engine("sima", "closed"), engine("cinar", "closed")], OTHER)).toEqual([]);
  });
});
