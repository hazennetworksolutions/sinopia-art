import { describe, expect, it } from "vitest";
import { checkLine, lineOf } from "@/chain/uploadRules";
import { svgProblem } from "@/chain/assertSvg";
import { katmanParams, kitRoot, kitSvg, type KatmanKit } from "./katman";
import { emptyPart, foreignIds, kitProblems, kitStats, kitStore, normalizePart } from "./katmanKit";

const EXPORT = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generator: an editor -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="64" height="64" viewBox="0 0 64 64" version="1.1">
<defs><linearGradient id="grad"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="currentColor"/></linearGradient>
<clipPath id='clip'><circle cx="32" cy="32" r="20"/></clipPath></defs>
<g clip-path="url(#clip)"><rect width="64" height="64" fill="url( #grad )"/><use xlink:href="#grad"/></g>
</svg>`;

function part(k: number, name: string, weight: number, inner: string) {
  return { name, weight, svg: kitRoot(64, 64) + inner + "</svg>" };
}

const KIT: KatmanKit = {
  layers: [
    { name: "Back", parts: [part(0, "Sky", 5, `<rect width="64" height="64" fill="currentColor"/>`), { name: "None", weight: 1, svg: emptyPart(0, 64, 64) }] },
    { name: "Head", parts: [part(1, "Round", 4, `<circle cx="32" cy="34" r="18" fill="currentColor"/>`), part(1, "Square", 2, `<rect x="14" y="16" width="36" height="36"/>`)] },
  ],
};

describe("katman wizard helpers", () => {
  it("normalizes an editor export into a part of layer k", () => {
    const r = normalizePart(EXPORT, 2);
    if ("error" in r) throw new Error(r.error);
    expect(r.w).toBe(64);
    expect(r.h).toBe(64);
    expect(r.svg.startsWith(kitRoot(64, 64))).toBe(true);
    expect(r.svg).toContain(`id="k2-grad"`);
    expect(r.svg).toContain(`id='k2-clip'`);
    expect(r.svg).toContain(`url(#k2-clip)`);
    expect(r.svg).toContain(`url(#k2-grad)`);
    expect(r.svg).toContain(`xlink:href="#k2-grad"`);
    expect(svgProblem(r.svg)).toBeNull();
    // idempotent
    const again = normalizePart(r.svg, 2);
    expect("svg" in again && again.svg).toBe(r.svg);
    expect(foreignIds(r.svg.slice(kitRoot(64, 64).length), 2)).toEqual([]);
    expect(foreignIds(`<g id="x"/><use href="#k1-y"/>`, 2)).toEqual(["x", "k1-y"]);
  });

  it("refuses what cannot be a part", () => {
    expect(normalizePart("<g/>", 0)).toHaveProperty("error");
    expect(normalizePart(`<svg viewBox="10 0 64 64"><g/></svg>`, 0)).toEqual({ error: expect.stringContaining("0 0") });
    expect(normalizePart(`<svg viewBox="0 0 64.5 64"><g/></svg>`, 0)).toEqual({ error: expect.stringContaining("whole pixels") });
    expect(normalizePart(`<svg viewBox="0 0 64 64"><style>g{}</style></svg>`, 0)).toEqual({ error: expect.stringContaining("not allowed") });
    expect(normalizePart(`<svg viewBox="0 0 64 64"><image href="#a"/></svg>`, 0)).toHaveProperty("error");
  });

  it("accepts a well-formed kit and lays it out as an assets/v1 store", async () => {
    const params = katmanParams(5, "Terracotta");
    expect(kitProblems(KIT, params)).toEqual([]);
    const st = await kitStore(KIT, "My kit");
    expect(st.traitTypes).toBe("Back|Head");
    expect(st.tiers).toBe("Back|Head");
    expect(st.lines.map((l) => [l.tier, l.values.join(","), l.editions])).toEqual([
      ["Back", "Sky,", 5], ["Back", "None,", 1], ["Head", ",Round", 4], ["Head", ",Square", 2],
    ]);
    for (const l of st.lines) expect(checkLine(l, { traitTypes: ["Back", "Head"], tiers: ["Back", "Head"] })).toBeNull();
    expect(lineOf(st.lines[0]!).startsWith("chain|svg|")).toBe(true);
    expect(st.files).toEqual(KIT.layers.flatMap((l) => l.parts.map((p) => p.svg)));
    // the empty part composes to nothing visible but a <g>
    expect(kitSvg("x", KIT, params)).toContain("<svg");
  });

  it("reports every reason the chain would refuse", () => {
    const p = katmanParams(5, "Riso");
    const bad = (kit: KatmanKit, want: RegExp) => expect(kitProblems(kit, p).join("\n")).toMatch(want);
    bad({ layers: [] }, /1\.\.8 layers/);
    bad({ layers: [{ name: "Tier", parts: KIT.layers[0]!.parts }] }, /reserved/);
    bad({ layers: [KIT.layers[0]!, { name: "back", parts: KIT.layers[1]!.parts }] }, /must differ/);
    bad({ layers: [{ name: "A", parts: [] }] }, /at least one part/);
    bad({ layers: [{ name: "A", parts: [part(0, "x", 1, "<g/>"), part(0, "x", 1, "<g></g>")] }] }, /two parts of a layer/);
    bad({ layers: [{ name: "A", parts: [part(0, "x", 0, "<g/>")] }] }, /weight must be/);
    bad({ layers: [{ name: "A", parts: [part(0, "x", 9000, "<g/>"), part(0, "y", 2000, "<g></g>")] }] }, /add up to 11000/);
    bad({ layers: [{ name: "A", parts: [part(0, "x", 1, "<g/>"), part(0, "y", 1, "<g/>")] }] }, /same file twice/);
    bad({ layers: [{ name: "A", parts: [part(0, "x", 1, "<g/>"), { name: "y", weight: 1, svg: kitRoot(65, 64) + "<g/></svg>" }] }] }, /one canvas/);
    bad({ layers: [{ name: "A", parts: [part(0, "x", 1, `<g id="g"/>`)] }] }, /ids must start with k0-/);
    const big = (n: number, fill: string) => `<rect width="5" height="7" fill="${fill}"/>`.repeat(n);
    bad({ layers: [{ name: "A", parts: [part(0, "x", 1, big(380, "#a1b2c3"))] }, { name: "B", parts: [part(1, "y", 1, big(380, "#c3b2a1"))] }] }, /largest token would be/);
    expect(kitProblems(KIT, "{}")[0]).toMatch(/params/);
  });

  it("estimates duplicates (no re-roll)", () => {
    const s = kitStats(KIT, 10);
    expect(s.combinations).toBe(4);
    // (5/6)^2+(1/6)^2 = 26/36; (4/6)^2+(2/6)^2 = 20/36
    expect(s.pairChance).toBeCloseTo((26 / 36) * (20 / 36), 12);
    expect(s.expectedPairs).toBeCloseTo(45 * (26 / 36) * (20 / 36), 9);
    expect(s.anyDuplicate).toBeGreaterThan(0.99);
  });
});
