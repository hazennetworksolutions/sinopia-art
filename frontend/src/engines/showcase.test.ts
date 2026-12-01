import { describe, expect, it } from "vitest";
import sinopia4 from "../../../deploy/chains/onyx-1.sinopia4.json";
import { SHOWCASE_SEEDS, showcaseSeeds } from "./showcase";

describe("showcase seeds", () => {
  it("are 64-hex seeds, no duplicates", () => {
    const all = Object.values(SHOWCASE_SEEDS).flat();
    for (const s of all) expect(s).toMatch(/^[0-9a-f]{64}$/);
    expect(new Set(all).size).toBe(all.length);
  });

  it("cover every hero engine of the live profile", () => {
    for (const name of sinopia4.heroEngines) expect(showcaseSeeds(name).length, name).toBeGreaterThan(0);
  });

  it("are the intro video's seeds: sha256(\"hazen-intro|<engine>|<i>\")", async () => {
    const { createHash } = await import("node:crypto");
    const video = (e: string, i: number) => createHash("sha256").update(`hazen-intro|${e}|${i}`).digest("hex");
    for (const [e, seeds] of Object.entries(SHOWCASE_SEEDS)) {
      const known = new Set(Array.from({ length: 6 }, (_, i) => video(e, i)));
      for (const s of seeds) expect(known.has(s), `${e} ${s}`).toBe(true);
    }
  });

  it("unknown engines have none", () => {
    expect(showcaseSeeds("genesis")).toEqual([]);
  });
});
