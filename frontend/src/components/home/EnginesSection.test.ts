import { describe, expect, it } from "vitest";
import type { Engine } from "@/chain/schemas";
import { chain } from "@/config/chain";
import { platformEngineId } from "@/engines/bundled";
import { homeEngines } from "./EnginesSection";

function engine(id: string, over: Partial<Engine> = {}): Engine {
  return {
    id,
    pkgPath: id,
    manifest: {
      name: id.split("/").pop()!,
      version: "1.0.0",
      description: "",
      license: "CC-BY-4.0",
      author: "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06",
      paramsSchema: '{"const":""}',
      traitTypes: [],
      living: false,
      maxSVGBytes: 32768,
      feeBps: 0,
      kind: "svg",
      maxMediaBytes: 0,
    },
    status: "unverified",
    claimed: true,
    fingerprint: "00",
    effectiveFeeBps: 0,
    mutable: false,
    collections: 0,
    registeredHeight: 0,
    reservation: "",
    priority: 0,
    supersededBy: null,
    deprecatedBy: null,
    ...over,
  };
}

describe("homeEngines", () => {
  const foreign = "gno.land/r/g1dd9qqssjc6lqlyxf49pp655fyn66ac0zazqv9t/tpcopy";

  it("keeps the platform's own engines, unreviewed included, the hero's engines first", () => {
    const ids = homeEngines([engine(platformEngineId("genesis")), engine(platformEngineId("zzz"))]).map((e) => e.id);
    expect(ids).toEqual([platformEngineId("genesis"), platformEngineId("zzz")]);
    const hero = chain.heroEngines.at(-1)!;
    const lead = homeEngines([engine(platformEngineId("zzz")), engine(platformEngineId(hero))]).map((e) => e.id);
    expect(lead).toEqual([platformEngineId(hero), platformEngineId("zzz")]);
  });

  it("hides other authors' engines until they are reviewed, then lists them after the platform's", () => {
    expect(homeEngines([engine(foreign)])).toEqual([]);
    const ids = homeEngines([engine(foreign, { status: "reviewed" }), engine(platformEngineId("ebru"))]).map((e) => e.id);
    expect(ids).toEqual([platformEngineId("ebru"), foreign]);
  });

  it("drops deprecated and superseded engines and the upload engine", () => {
    const list = [
      engine(platformEngineId("kilim"), { status: "deprecated" }),
      engine(platformEngineId("giornate"), { status: "superseded" }),
      ...(chain.uploadEngine ? [engine(chain.uploadEngine)] : []),
    ];
    expect(homeEngines(list)).toEqual([]);
  });
});
