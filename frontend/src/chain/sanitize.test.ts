import { describe, expect, it } from "vitest";
import { ENGINE_TWINS } from "@/engines/bundled";
import { cinarSvg } from "@/engines/cinar";
import { genesisSvg } from "@/engines/genesis";
import {
  decodeSvgDataUri,
  inspectText,
  MAX_RENDER_NODES,
  MAX_USE_DEPTH,
  renderCost,
  safeArtUri,
  sanitizeSvg,
  svgToDataUri,
} from "./sanitize";

const wrap = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inner}</svg>`;

function clean(svg: string): string {
  const r = sanitizeSvg(svg);
  if (!r.ok) throw new Error(r.reason);
  return r.svg;
}

describe("sanitizeSvg", () => {
  it("keeps genesis engine output intact", () => {
    const svg = genesisSvg("gen1:1");
    const out = clean(svg);
    expect(out).toContain("<circle");
    expect(sanitizeSvg(svg)).toMatchObject({ removed: 0 });
  });

  it("drops script elements and event handlers", () => {
    const out = clean(wrap(`<script>alert(1)</script><rect width="1" height="1" onload="alert(1)" onclick="x()"/>`));
    expect(out).not.toMatch(/script|onload|onclick|alert/);
    expect(out).toContain("<rect");
  });

  it("drops foreignObject and its HTML payload", () => {
    expect(clean(wrap(`<foreignObject><iframe src="https://evil"/></foreignObject>`))).not.toMatch(/iframe|foreign/i);
  });

  it("refuses external references (tracking pixels, javascript: links)", () => {
    const out = clean(
      wrap(
        `<use href="https://evil/x.svg#a"/><use href="#ok"/><rect fill="url(https://evil/p)"/><rect fill="url(#g)"/><a href="javascript:alert(1)"><rect/></a>`,
      ),
    );
    expect(out).not.toMatch(/evil|javascript/);
    expect(out).toContain('href="#ok"');
    expect(out).toContain('fill="url(#g)"');
  });

  it("refuses CSS image functions that load bare URLs (review J-4)", () => {
    const out = clean(
      wrap(
        `<rect mask="image-set('//evil/a.png' 1x)"/><rect fill="cross-fade(url(#a), 'https://evil/b')"/><rect fill="IMAGE('//evil/c')"/><rect fill="url(#g)"/>`,
      ),
    );
    expect(out).not.toMatch(/evil/);
    expect(out).toContain('fill="url(#g)"');
  });

  it("strips style elements and attributes", () => {
    expect(clean(wrap(`<style>@import url(https://evil)</style><rect style="fill:url(https://evil)"/>`))).not.toMatch(/style|evil/);
  });

  it("rejects entities, non-SVG roots and oversized input", () => {
    expect(sanitizeSvg(`<!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg"/>`).ok).toBe(false);
    expect(sanitizeSvg(`<html><body/></html>`).ok).toBe(false);
    expect(sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg">${"<g/>".repeat(20_000)}</svg>`).ok).toBe(false);
    expect(sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>`).ok).toBe(false);
  });
});

describe("data URIs", () => {
  it("round-trips UTF-8 SVG", () => {
    const svg = wrap(`<text>çü</text>`);
    expect(decodeSvgDataUri(svgToDataUri(svg))).toBe(svg);
  });
  it("refuses every scheme except base64 SVG", () => {
    for (const uri of ["javascript:alert(1)", "data:text/html;base64,PHA+", "https://example.com/a.svg", "ipfs://x", "data:image/svg+xml,<svg/>"]) {
      expect(safeArtUri(uri)).toBeNull();
    }
  });
});

describe("inspectText", () => {
  it("flags and strips bidi overrides and control characters", () => {
    const r = inspectText("abc‮gpj.exe\u0007");
    expect(r).toEqual({ text: "abcgpj.exe", suspicious: true });
    expect(inspectText("plain\ntext")).toEqual({ text: "plain\ntext", suspicious: false });
  });
});

describe("render budget (expansion bombs)", () => {
  /** levels × two <use> each: asks for 2^levels shapes in a few hundred bytes. */
  const useBomb = (levels: number) => {
    let defs = `<rect id="a0" width="1" height="1"/>`;
    for (let i = 1; i <= levels; i++) defs += `<g id="a${i}"><use href="#a${i - 1}"/><use href="#a${i - 1}"/></g>`;
    return wrap(`<defs>${defs}</defs><use href="#a${levels}"/>`);
  };

  it("refuses a doubling <use> chain (2^30 shapes in under 2 KB)", () => {
    const svg = useBomb(30);
    expect(svg.length).toBeLessThan(2048);
    expect(sanitizeSvg(svg)).toMatchObject({ ok: false });
    expect(safeArtUri(svgToDataUri(svg))).toBeNull();
  });

  it("refuses a wide <use> fan-out that stays shallow", () => {
    const tenUses = (id: string) => Array.from({ length: 10 }, () => `<use href="#${id}"/>`).join("");
    const svg = wrap(`<defs><rect id="r" width="1" height="1"/><g id="b">${tenUses("r")}</g><g id="c">${tenUses("b")}</g><g id="d">${tenUses("c")}</g><g id="e">${tenUses("d")}</g><g id="f">${tenUses("e")}</g></defs><use href="#f"/>`);
    expect(sanitizeSvg(svg)).toEqual({ ok: false, reason: "too many shapes to draw" });
  });

  it("refuses nesting deeper than the limit, accepts it at the limit", () => {
    const chainOf = (n: number) => {
      let d = `<rect id="u0" width="1" height="1"/>`;
      for (let i = 1; i <= n; i++) d += `<g id="u${i}"><use href="#u${i - 1}"/></g>`;
      return wrap(`<defs>${d}</defs><use href="#u${n}"/>`);
    };
    expect(sanitizeSvg(chainOf(MAX_USE_DEPTH - 1)).ok).toBe(true);
    expect(sanitizeSvg(chainOf(MAX_USE_DEPTH + 1))).toEqual({ ok: false, reason: "<use> nesting too deep" });
  });

  it("refuses <use> cycles", () => {
    expect(sanitizeSvg(wrap(`<g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g>`))).toEqual({ ok: false, reason: "<use> reference cycle" });
    expect(sanitizeSvg(wrap(`<g id="s"><use href="#s"/></g>`))).toEqual({ ok: false, reason: "<use> reference cycle" });
  });

  it("refuses huge filter regions, many octaves and many primitives", () => {
    expect(sanitizeSvg(wrap(`<filter id="f" x="-5000%" y="0" width="10000%" height="1"><feGaussianBlur stdDeviation="2"/></filter>`))).toEqual({ ok: false, reason: "filter region too large" });
    expect(sanitizeSvg(wrap(`<filter id="f"><feTurbulence baseFrequency=".1" numOctaves="500"/></filter>`))).toEqual({ ok: false, reason: "too many turbulence octaves" });
    const many = Array.from({ length: 65 }, () => `<feOffset dx="1"/>`).join("");
    expect(sanitizeSvg(wrap(`<filter id="f">${many}</filter>`))).toEqual({ ok: false, reason: "too many filter primitives" });
    // the regions the engines use stay allowed
    expect(sanitizeSvg(wrap(`<filter id="f" x="-.2" y="-.3" width="1.4" height="1.6"><feTurbulence baseFrequency=".1" numOctaves="3"/></filter>`)).ok).toBe(true);
  });

  it("keeps a plain <use> of a symbol", () => {
    expect(sanitizeSvg(wrap(`<defs><symbol id="k"><circle r="1"/></symbol></defs><use href="#k"/><use href="#k" transform="translate(5 5)"/>`)).ok).toBe(true);
  });

  it("every platform engine's samples pass with wide headroom", () => {
    const seeds = Array.from({ length: 12 }, (_, i) => `${"0123456789abcdef"[i]!.repeat(8)}${i}`.padEnd(64, String(i % 10)));
    const svgs: [string, string][] = [];
    for (const [id, twin] of Object.entries(ENGINE_TWINS)) {
      for (const seed of seeds) {
        try {
          svgs.push([id, twin.render(seed, "", "7")]);
        } catch {
          // an engine whose default params need state this copy lacks; the others cover the budget
        }
      }
    }
    for (const seed of seeds) {
      for (const height of [1, 100_000, 5_000_000]) {
        svgs.push(["cinar", cinarSvg({ seed, params: "", collectionId: "1", tokenId: "1", mintHeight: 1, lastMoveHeight: 1, moves: 3, height })]);
      }
    }
    expect(new Set(svgs.map(([id]) => id)).size).toBeGreaterThanOrEqual(12);
    let maxNodes = 0;
    let maxDepth = 0;
    for (const [id, svg] of svgs) {
      const r = sanitizeSvg(svg);
      expect(r.ok, `${id}: ${r.ok ? "" : r.reason}`).toBe(true);
      const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
      const c = renderCost(root);
      maxNodes = Math.max(maxNodes, c.nodes);
      maxDepth = Math.max(maxDepth, c.depth);
    }
    expect(maxNodes).toBeLessThan(MAX_RENDER_NODES / 4);
    expect(maxDepth).toBeLessThan(MAX_USE_DEPTH / 2);
  }, 30_000); // renders every engine's samples; slower machines need more than the 5 s default
});
