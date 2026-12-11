import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/chain/provenance";
import { aliasTwin, ENGINE_TWINS, platformEngineId } from "./bundled";
import { engineSampleSeed } from "./localArt";

/**
 * Mainnet profile (deploy/chains/gnoland-1.json): each engine ships its latest
 * version under its plain name, with the old subtitle taken out of the art.
 * The aliased twin must draw exactly what the mainnet engine draws: these are
 * the fingerprints core reserves on mainnet, computed by the Gno engines on
 * gno v1.8.1 with the deploy's edits applied.
 */
const MAINNET_FP: Record<string, string> = {
  kilim: "7c8eef053f2934fd380052afb732757b93a262aaf91012ad3ead8c94735deee0",
  strata: "678329dca3b1779f419303b987599f8ba08081c52027819548d72c54a42d1395",
  rubrica: "94976a6b2ff033d26c685fca5ad8a0feb1023b795a7af7cf84fd6c2d7733959f",
  cantiere: "da3f50c09c0528943b9ba1341aebd3825bafdfca91e400c1d3185c8ce57a4720",
  giornate: "d4e4e9e530cc25a7ecaba21bc44444cd7958b112d6981a7b094883257321f3b1",
};

type Alias = { twin: string; replace: [string, string][] };
const profile = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../../../deploy/chains/gnoland-1.json"), "utf8"),
) as { engineAliases: Record<string, Alias> };

describe("mainnet engine aliases", () => {
  it("cover exactly the renamed engines", () => {
    expect(Object.keys(profile.engineAliases).sort()).toEqual(Object.keys(MAINNET_FP).sort());
  });

  it.each(Object.keys(MAINNET_FP))("%s: the aliased twin's sample is the mainnet fingerprint", async (name) => {
    const alias = profile.engineAliases[name]!;
    const src = ENGINE_TWINS[platformEngineId(alias.twin)]!;
    const svg = aliasTwin(src, alias.replace).render(await engineSampleSeed(), "");
    for (const [from, to] of alias.replace) {
      expect(svg).not.toContain(from);
      expect(svg).toContain(to);
    }
    expect(await sha256Hex(svg)).toBe(MAINNET_FP[name]);
  });
});
