import { describe, expect, it } from "vitest";
import { genesisSvg } from "@/engines/genesis";
import { decodeSvgDataUri, inspectText, safeArtUri, sanitizeSvg, svgToDataUri } from "./sanitize";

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
