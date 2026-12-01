/**
 * MOCK ENGINE — stands in for a third-party engine so Studio's
 * schema-driven parameter form has something to drive. Exists only in
 * mock mode; it is not a platform engine.
 */

export const CONTOUR_SCHEMA = JSON.stringify({
  type: "object",
  properties: {
    lines: { type: "integer", title: "Contour lines", minimum: 6, maximum: 40, default: 18 },
    palette: { type: "string", title: "Palette", enum: ["Ink", "Dune", "Tide"], default: "Tide" },
    jitter: { type: "integer", title: "Jitter", minimum: 0, maximum: 100, default: 35 },
    closed: { type: "boolean", title: "Closed loops", default: true },
  },
});

const PALETTES: Record<string, { bg: string; lines: string[] }> = {
  Ink: { bg: "#0d0f12", lines: ["#e8e2d4", "#9aa3ad", "#e3a548"] },
  Dune: { bg: "#1b130b", lines: ["#f0c987", "#c98a4b", "#7a4a26"] },
  Tide: { bg: "#06141a", lines: ["#4fb3a5", "#a7e3d9", "#2c6e7a"] },
};

function rng(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ContourParams {
  lines: number;
  palette: string;
  jitter: number;
  closed: boolean;
}

export function parseContourParams(params: string): ContourParams {
  const p = (params ? JSON.parse(params) : {}) as Partial<ContourParams>;
  return {
    lines: Math.min(40, Math.max(6, Number(p.lines ?? 18))),
    palette: p.palette && p.palette in PALETTES ? p.palette : "Tide",
    jitter: Math.min(100, Math.max(0, Number(p.jitter ?? 35))),
    closed: p.closed ?? true,
  };
}

function band(i: number, lines: number): string {
  return i === 0 ? "Core" : i < lines / 3 ? "Inner" : i < (2 * lines) / 3 ? "Mid" : "Outer";
}

export function contourTraits(seed: string, params: string): { trait_type: string; value: string }[] {
  const p = parseContourParams(params);
  const r = rng(seed);
  const peaks = 1 + Math.floor(r() * 3);
  const drift = r() > 0.85 ? "Storm" : r() > 0.5 ? "Swell" : "Calm";
  return [
    { trait_type: "Palette", value: p.palette },
    { trait_type: "Peaks", value: String(peaks) },
    { trait_type: "Sea", value: drift },
    { trait_type: "Density", value: band(p.lines, 40) },
  ];
}

export function contourSvg(seed: string, params: string): string {
  const p = parseContourParams(params);
  const r = rng(seed);
  const pal = PALETTES[p.palette]!;
  const peaks = 1 + Math.floor(r() * 3);
  const centers = Array.from({ length: peaks }, () => [140 + r() * 232, 140 + r() * 232] as const);
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">`, `<rect width="512" height="512" fill="${pal.bg}"/>`];
  for (const [cx, cy] of centers) {
    for (let i = 0; i < p.lines; i++) {
      const base = 8 + i * (220 / p.lines);
      const pts: string[] = [];
      const n = 24;
      for (let k = 0; k <= n; k++) {
        const a = (k / n) * Math.PI * 2;
        const wobble = 1 + ((r() - 0.5) * p.jitter) / 260;
        pts.push(`${(cx + Math.cos(a) * base * wobble).toFixed(1)},${(cy + Math.sin(a) * base * wobble).toFixed(1)}`);
      }
      const color = pal.lines[i % pal.lines.length]!;
      const d = `M${pts.join(" L")}${p.closed ? " Z" : ""}`;
      parts.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="1.4" opacity="${(0.35 + (i % 3) * 0.2).toFixed(2)}"/>`);
    }
  }
  parts.push("</svg>");
  return parts.join("");
}

export const CONTOUR_SOURCE = `package mockline // MOCK — illustrative third-party engine

import "gno.land/p/<ns>/<platform>/engine/v1"

func Manifest() engine.Manifest {
\treturn engine.Manifest{
\t\tName: "Mockline", Version: "0.3.0", License: "CC-BY-4.0",
\t\tParamsSchema: paramsSchema, TraitTypes: []string{"Palette", "Peaks", "Sea", "Density"},
\t\tMaxSVGBytes: 48 << 10,
\t}
}

func Render(in engine.Input) string {
\tp := mustParams(in.Params)
\tr := newRNG(in.Seed)
\t// one family of closed contours per peak, wobbled by p.Jitter
\t...
}
`;
