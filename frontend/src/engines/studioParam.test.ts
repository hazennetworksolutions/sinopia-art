import { describe, expect, it } from "vitest";
import { chain } from "@/config/chain";
import { engineFromParam, engineParamFor, platformEngineId } from "./studio";

describe("Studio ?engine= links", () => {
  it("reads a platform engine's short name", () => {
    expect(engineFromParam("giornatev2")).toBe(platformEngineId("giornatev2"));
  });

  it("passes a full engine id through", () => {
    const id = "gno.land/r/g1nelq24z8gwzmusc82fhacxpe9s785s68l8l2ap/tpengine";
    expect(engineFromParam(id)).toBe(id);
    expect(engineFromParam(platformEngineId("sima"))).toBe(platformEngineId("sima"));
  });

  it("does not turn odd values into paths", () => {
    for (const v of ["", "Giornate", "../core", "a/b", "x".repeat(40)]) expect(engineFromParam(v)).toBe(v);
  });

  it("writes the short name for platform engines and the full id for others", () => {
    expect(engineParamFor(platformEngineId("cinar"))).toBe("cinar");
    const other = "gno.land/r/g1dd9qqssjc6lqlyxf49pp655fyn66ac0zazqv9t/tpcopy";
    expect(engineParamFor(other)).toBe(other);
    expect(engineParamFor(`${chain.namespace}/engines/a/b`)).toBe(`${chain.namespace}/engines/a/b`);
  });

  it("round-trips", () => {
    for (const n of ["giornatev2", "sima", "kilimv2"]) expect(engineFromParam(engineParamFor(platformEngineId(n)))).toBe(platformEngineId(n));
  });
});
