/**
 * LOCAL PREVIEW ONLY: a TypeScript twin of the Giornate engine
 * (p/<ns>/sinopia/art/giornate/v1/giornate.gno).
 *
 * A fresco wall caught mid-work: finished day-patches (giornate) in pigment,
 * the rest still in the red sinopia underdrawing. The chain stays the source
 * of truth; this copy only draws instantly. It must stay byte-identical with
 * the Gno engine: uint64 RNG in BigInt, truncating integer division
 * (Math.trunc, exact here because every quotient is far below 2^53), the
 * same draw order and the same string building. Golden vectors in
 * giornate.test.ts come from the Gno test (TestGoldenVectors).
 */

const MASK = (1n << 64n) - 1n;
const FNV_OFFSET = 14695981039346656037n;
const FNV_PRIME = 1099511628211n;

class Rng {
  private state: bigint;
  constructor(seed: string) {
    let h = FNV_OFFSET;
    for (const byte of new TextEncoder().encode(seed)) {
      h ^= BigInt(byte);
      h = (h * FNV_PRIME) & MASK;
    }
    this.state = h === 0n ? FNV_PRIME : h;
  }
  next(): bigint {
    this.state = (this.state + 0x9e3779b97f4a7c15n) & MASK;
    let z = this.state;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK;
    return z ^ (z >> 31n);
  }
  intn(n: number): number {
    return n <= 0 ? 0 : Number(this.next() % BigInt(n));
  }
  /** a value in [a, b] */
  rr(a: number, b: number): number {
    return a + this.intn(b - a + 1);
  }
}

/** Go's truncating integer division. */
const idiv = (a: number, b: number): number => Math.trunc(a / b);

const QSIN = [0, 25, 50, 75, 100, 125, 150, 175, 200, 224, 249, 273, 297, 321, 345, 369, 392, 415, 438, 460,
  483, 505, 526, 548, 569, 590, 610, 630, 650, 669, 688, 706, 724, 742, 759, 775, 792, 807, 822,
  837, 851, 865, 878, 891, 903, 915, 926, 936, 946, 955, 964, 972, 980, 987, 993, 999, 1004, 1009,
  1013, 1016, 1019, 1021, 1023, 1024, 1024];

function isin(a: number): number {
  a = ((a % 256) + 256) % 256;
  if (a < 64) return QSIN[a]!;
  if (a < 128) return QSIN[128 - a]!;
  if (a < 192) return -QSIN[a - 128]!;
  return -QSIN[256 - a]!;
}
const icos = (a: number): number => isin(a + 64);

interface Option {
  name: string;
  weight: number;
  score: number;
}
interface Pigment extends Option {
  plaster: string;
  red: string;
  dark: string;
  wall: string;
  cols: string[];
}
interface Bucket extends Option {
  lo: number;
  hi: number;
}
interface Stage extends Option {
  pct: number;
}

const pig = (name: string, weight: number, score: number, plaster: string, red: string, dark: string, wall: string, cols: string[]): Pigment => ({
  name, weight, score, plaster, red, dark, wall, cols,
});
const opt = (name: string, weight: number, score: number): Option => ({ name, weight, score });

const PIGMENTS: Pigment[] = [
  pig("Terra Verde", 20, 0, "#ebe1ca", "#a4432c", "#2f2a22", "#d8c9a4", ["#7d8b6a", "#a9b38f", "#c9a96e", "#55634a", "#e6d8b5"]),
  pig("Lapis & Ochre", 18, 0, "#ece3cd", "#9e3b26", "#1f2433", "#e2d3ae", ["#2f4f8f", "#c8962e", "#e3c27a", "#1c2f5c", "#b9a68a"]),
  pig("Cinnabar", 15, 0, "#efe4cc", "#8f3a22", "#2a1d19", "#e8d3b0", ["#b5321f", "#e0a25a", "#3a2a24", "#7a2418", "#d9b98c"]),
  pig("Pompeian", 14, 0, "#efe3c9", "#9a3a24", "#1d1a17", "#8e1f17", ["#1d1a17", "#d9a441", "#f2e6cc", "#5e1510", "#c98a5b"]),
  pig("Umber", 12, 0, "#e4d6ba", "#93402a", "#1e1a17", "#c2a77d", ["#3b2f28", "#6b5440", "#a68a64", "#e9dcc0", "#8a3b26"]),
  pig("Rose Madder", 10, 1, "#f0e5d2", "#a54a3a", "#3a2630", "#efd9c4", ["#c46a6a", "#6d3b47", "#e8b4a0", "#9a8a9e", "#f5e9d8"]),
  pig("Verdaccio", 7, 2, "#e8e3cf", "#9d4a30", "#34362a", "#c3c3a8", ["#6f7258", "#4a4c3a", "#9a9c80", "#e2e0cc", "#8a7a58"]),
  pig("Giotto Blue", 4, 3, "#f1e8d4", "#a03e28", "#141d3a", "#2b4c9a", ["#e9d8b4", "#c98f3f", "#1a2e66", "#f3ead6", "#8a3f2a"]),
];
const GIORNATE: Bucket[] = [
  { ...opt("Few", 24, 1), lo: 5, hi: 8 },
  { ...opt("Several", 44, 0), lo: 9, hi: 14 },
  { ...opt("Many", 24, 1), lo: 15, hi: 21 },
  { ...opt("Countless", 8, 2), lo: 22, hi: 30 },
];
const COMPLETIONS: Stage[] = [
  { ...opt("Fresh Start", 14, 1), pct: 25 },
  { ...opt("Half Wall", 28, 0), pct: 50 },
  { ...opt("Advanced", 30, 0), pct: 70 },
  { ...opt("Nearly Done", 18, 1), pct: 88 },
  { ...opt("Pure Sinopia", 5, 3), pct: 0 },
  { ...opt("Finished", 5, 3), pct: 100 },
];
const MOTIFS = [opt("Procession", 24, 0), opt("Tondi", 20, 0), opt("Arcade", 20, 0), opt("Stair", 14, 1), opt("Mandorla", 14, 1), opt("Annunciation", 8, 2)];
const HATCHES = [opt("Parallel", 50, 0), opt("Cross", 32, 0), opt("Stipple", 18, 1)];
const CONSTRUCTIONS = [opt("Axes", 45, 0), opt("Squaring Grid", 35, 0), opt("Compass Arcs", 20, 1)];
const GILDINGS = [opt("None", 78, 0), opt("Leaf Halos", 17, 1), opt("Gold Ground", 5, 3)];
const CRAQUELURES = [opt("None", 55, 0), opt("Light", 33, 0), opt("Heavy", 12, 2)];

export const GIORNATE_TRAIT_TYPES = ["Pigments", "Giornate", "Completion", "Motif", "Hatch", "Construction", "Gilding", "Craquelure", "Rarity"] as const;
export type GiornateTraitType = (typeof GIORNATE_TRAIT_TYPES)[number];

/** Manifest.ParamsSchema, byte for byte. */
export const GIORNATE_PARAMS_SCHEMA =
  `{"type":"object","additionalProperties":false,"properties":{` +
  `"palette":{"type":"string","title":"Pigments","enum":["Seeded","Terra Verde","Lapis & Ochre","Cinnabar","Pompeian","Umber","Rose Madder","Verdaccio","Giotto Blue"],"default":"Seeded"},` +
  `"stage":{"type":"string","title":"Completion","enum":["Seeded","Pure Sinopia","Fresh Start","Half Wall","Advanced","Nearly Done","Finished"],"default":"Seeded"},` +
  `"patches":{"type":"string","title":"Giornate","enum":["Seeded","Few","Several","Many","Countless"],"default":"Seeded"},` +
  `"grain":{"type":"boolean","title":"Plaster grain","default":true}}}`;

interface Params {
  palette: number;
  stage: number;
  patches: number;
  grain: boolean;
}

/** Same rule as the Gno ValidateParams: "" or the canonical JSON only. Returns null when invalid. */
function parseParams(s: string): Params | null {
  const p: Params = { palette: -1, stage: -1, patches: -1, grain: true };
  if (s === "") return p;
  const m = /^\{"palette":"([^"\\]*)","stage":"([^"\\]*)","patches":"([^"\\]*)","grain":(true|false)\}$/.exec(s);
  if (!m) return null;
  const look = (v: string, names: string[]): number | null => {
    if (v === "Seeded") return -1;
    const i = names.indexOf(v);
    return i < 0 ? null : i;
  };
  const palette = look(m[1]!, PIGMENTS.map((x) => x.name));
  const stage = look(m[2]!, COMPLETIONS.map((x) => x.name));
  const patches = look(m[3]!, GIORNATE.map((x) => x.name));
  if (palette === null || stage === null || patches === null) return null;
  return { palette, stage, patches, grain: m[4] === "true" };
}

export function validateGiornateParams(params: string): boolean {
  return parseParams(params) !== null;
}

function pickIndex(r: Rng, table: Option[]): number {
  const total = table.reduce((s, o) => s + o.weight, 0);
  let roll = r.intn(total);
  for (let i = 0; i < table.length; i++) {
    roll -= table[i]!.weight;
    if (roll < 0) return i;
  }
  return table.length - 1;
}

export interface GiornateTraits {
  Pigments: string;
  Giornate: string;
  Completion: string;
  Motif: string;
  Hatch: string;
  Construction: string;
  Gilding: string;
  Craquelure: string;
  Score: number;
  Rarity: string;
}

interface Derived {
  t: GiornateTraits;
  pig: number;
  gio: number;
  comp: number;
  motif: number;
  hatch: number;
  cons: number;
  gild: number;
  craq: number;
  grain: boolean;
}

function derive(seed: string, p: Params): Derived {
  const r = new Rng(`${seed}|traits`);
  // Draw order is part of the contract with the Gno engine.
  let pigI = pickIndex(r, PIGMENTS);
  let gio = pickIndex(r, GIORNATE);
  let comp = pickIndex(r, COMPLETIONS);
  const motif = pickIndex(r, MOTIFS);
  const hatch = pickIndex(r, HATCHES);
  const cons = pickIndex(r, CONSTRUCTIONS);
  const gild = pickIndex(r, GILDINGS);
  const craq = pickIndex(r, CRAQUELURES);

  let score = 0;
  if (p.palette >= 0) pigI = p.palette;
  if (p.patches >= 0) gio = p.patches;
  else score += GIORNATE[gio]!.score;
  if (p.stage >= 0) comp = p.stage;
  else score += COMPLETIONS[comp]!.score;
  const pct = COMPLETIONS[comp]!.pct;

  const t: GiornateTraits = {
    Pigments: PIGMENTS[pigI]!.name,
    Giornate: GIORNATE[gio]!.name,
    Completion: COMPLETIONS[comp]!.name,
    Motif: MOTIFS[motif]!.name,
    Hatch: HATCHES[hatch]!.name,
    Construction: CONSTRUCTIONS[cons]!.name,
    Gilding: GILDINGS[gild]!.name,
    Craquelure: CRAQUELURES[craq]!.name,
    Score: 0,
    Rarity: "",
  };
  score += MOTIFS[motif]!.score + CRAQUELURES[craq]!.score;
  if (pct === 0) {
    t.Pigments = "Unpainted";
    t.Gilding = "None";
  } else {
    score += GILDINGS[gild]!.score;
    if (p.palette < 0) score += PIGMENTS[pigI]!.score;
  }
  if (pct === 100) {
    t.Hatch = "None";
    t.Construction = "None";
  } else {
    score += HATCHES[hatch]!.score + CONSTRUCTIONS[cons]!.score;
  }
  t.Score = score;
  t.Rarity = score >= 8 ? "Mythic" : score >= 6 ? "Legendary" : score >= 4 ? "Rare" : score >= 2 ? "Uncommon" : "Common";
  return { t, pig: pigI, gio, comp, motif, hatch, cons, gild, craq, grain: p.grain };
}

function mustParse(params: string): Params {
  const p = parseParams(params);
  if (!p) throw new Error(`giornate: invalid params ${JSON.stringify(params)}`);
  return p;
}

export function giornateTraitSet(seed: string, params = ""): GiornateTraits {
  return derive(seed, mustParse(params)).t;
}

/** Traits in manifest order, in the shape Studio and the reader use. */
export function giornateTraits(seed: string, params = ""): { trait_type: string; value: string }[] {
  const t = giornateTraitSet(seed, params);
  return GIORNATE_TRAIT_TYPES.map((k) => ({ trait_type: k, value: String(t[k]) }));
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

const W = 1000;
const H = 1250;
type Pt = [number, number];

function area2(p: Pt[]): number {
  let s = 0;
  const n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[i]!;
    const b = p[(i + 1) % n]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s < 0 ? -s : s;
}

function cut(poly: Pt[], px: number, py: number, dx: number, dy: number): [Pt[], Pt[]] {
  const a: Pt[] = [];
  const b: Pt[] = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % n]!;
    const sa = dx * (p[1] - py) - dy * (p[0] - px);
    const sb = dx * (q[1] - py) - dy * (q[0] - px);
    if (sa >= 0) a.push(p);
    if (sa <= 0) b.push(p);
    if ((sa > 0 && sb < 0) || (sa < 0 && sb > 0)) {
      const c: Pt = [p[0] + idiv((q[0] - p[0]) * sa, sa - sb), p[1] + idiv((q[1] - p[1]) * sa, sa - sb)];
      a.push(c);
      b.push(c);
    }
  }
  return [a, b];
}

function subdivide(r: Rng, target: number): Pt[][] {
  const polys: Pt[][] = [[[0, 0], [W, 0], [W, H], [0, H]]];
  const areas = [2 * W * H];
  const mn = idiv(2 * W * H, target * 4);
  for (let tries = 0; polys.length < target && tries < 400; tries++) {
    let bi = 0;
    for (let i = 1; i < areas.length; i++) if (areas[i]! > areas[bi]!) bi = i;
    const p = polys[bi]!;
    let minx = p[0]![0], maxx = p[0]![0], miny = p[0]![1], maxy = p[0]![1], sx = 0, sy = 0;
    for (const q of p) {
      sx += q[0];
      sy += q[1];
      if (q[0] < minx) minx = q[0];
      if (q[0] > maxx) maxx = q[0];
      if (q[1] < miny) miny = q[1];
      if (q[1] > maxy) maxy = q[1];
    }
    const bw = maxx - minx;
    const bh = maxy - miny;
    const cx = idiv(sx, p.length) + r.rr(-idiv(bw, 5), idiv(bw, 5));
    const cy = idiv(sy, p.length) + r.rr(-idiv(bh, 5), idiv(bh, 5));
    let ang = r.rr(-12, 12);
    if (bw > bh) ang += 64;
    const [a, b] = cut(p, cx, cy, icos(ang), isin(ang));
    if (a.length < 3 || b.length < 3) continue;
    const aa = area2(a);
    const ab = area2(b);
    if (aa < mn || ab < mn) continue;
    polys[bi] = a;
    areas[bi] = aa;
    polys.push(b);
    areas.push(ab);
  }
  return polys;
}

const pts = (p: Pt[]): string => p.map((q) => `${q[0]},${q[1]}`).join(" ");

interface Shape {
  g: string;
  ci: number;
  halo: boolean;
}

const rect = (x: number, y: number, w: number, h: number) => `rect x="${x}" y="${y}" width="${w}" height="${h}"`;
const circle = (cx: number, cy: number, rad: number) => `circle cx="${cx}" cy="${cy}" r="${rad}"`;

function composition(r: Rng, motif: string): Shape[] {
  const sh: Shape[] = [];
  const add = (g: string, ci: number, halo: boolean) => sh.push({ g, ci, halo });
  switch (motif) {
    case "Procession": {
      const n = r.rr(4, 7);
      const gap = idiv(W - 160, n);
      const base = r.rr(1000, 1120);
      add(rect(40, base, 920, H - base), 3, false);
      for (let i = 0; i < n; i++) {
        const w = idiv(gap * 62, 100);
        const x = 80 + i * gap + idiv(gap - w, 2);
        const hgt = r.rr(480, 640);
        const y = base - hgt;
        add(`${rect(x, y, w, hgt + 20)} rx="${idiv(w, 2)}"`, i % 3, false);
        const hr = idiv(w * 30, 100);
        const cx = x + idiv(w, 2);
        add(circle(cx, y - hr + 10, hr + idiv(hr, 2)), 4, true);
        add(circle(cx, y - hr + 10, hr), 2, false);
      }
      break;
    }
    case "Tondi": {
      const n = r.rr(3, 6);
      const big = r.rr(260, 360);
      const bx = r.rr(380, 620);
      const by = r.rr(420, 700);
      add(circle(bx, by, big), 0, true);
      for (let i = 0; i < n; i++) {
        const rad = r.rr(50, 170);
        const cx = r.rr(rad, W - rad);
        const cy = r.rr(rad, H - rad);
        add(circle(cx, cy, rad), 1 + (i % 4), false);
      }
      const cx = r.rr(400, 600);
      const cy = r.rr(500, 700);
      add(circle(cx, cy, idiv(big, 3)), 2, false);
      break;
    }
    case "Arcade": {
      const n = r.rr(2, 4);
      const span = idiv(W - 120, n);
      const top = r.rr(380, 560);
      const bot = r.rr(1050, 1180);
      add(rect(0, top - r.rr(140, 220), W, H), 3, false);
      for (let i = 0; i < n; i++) {
        const rad = idiv(span * r.rr(30, 42), 100);
        const cx = 60 + i * span + idiv(span, 2);
        const x0 = cx - rad;
        const x1 = cx + rad;
        add(`path d="M${x0} ${bot}V${top}A${rad} ${rad} 0 0 1 ${x1} ${top}V${bot}Z"`, i % 2, false);
        add(circle(cx, top - idiv(rad, 6), idiv(rad, 3)), 4, true);
      }
      add(rect(0, bot, W, H - bot), 2, false);
      break;
    }
    case "Stair": {
      const steps = r.rr(4, 8);
      const sw = idiv(W, steps);
      const sh2 = idiv(700, steps);
      let d = `M0 ${H}`;
      for (let i = 0; i < steps; i++) d += `V${H - 120 - i * sh2}H${(i + 1) * sw}`;
      d += `V${H}Z`;
      add(`path d="${d}"`, 0, false);
      const rad = r.rr(90, 160);
      const cx = r.rr(150, 400);
      const cy = r.rr(200, 380);
      add(circle(cx, cy, rad), 4, true);
      const x = r.rr(500, 700);
      const y = r.rr(150, 300);
      const w = r.rr(60, 120);
      const h = r.rr(300, 500);
      add(`${rect(x, y, w, h)} rx="40"`, 1, false);
      break;
    }
    case "Mandorla": {
      const cx = 500;
      const cy = r.rr(560, 700);
      const hh = r.rr(380, 470);
      const rr = hh + r.rr(40, 160);
      add(`path d="M${cx} ${cy - hh}A${rr} ${rr} 0 0 1 ${cx} ${cy + hh}A${rr} ${rr} 0 0 1 ${cx} ${cy - hh}Z"`, 0, true);
      add(`${rect(cx - 90, cy - hh + 170, 180, 2 * hh - 260)} rx="90"`, 1, false);
      add(circle(cx, cy - hh + 120, 95), 4, true);
      add(circle(cx, cy - hh + 120, 60), 2, false);
      for (let side = -1; side <= 1; side += 2) {
        const sx = cx + side * r.rr(320, 390);
        const sy = r.rr(200, 320);
        const sr = r.rr(50, 90);
        add(circle(sx, sy, sr), 3, false);
      }
      break;
    }
    default: {
      // Annunciation
      const base = r.rr(1080, 1160);
      add(rect(0, base, W, H - base), 3, false);
      add(`path d="M380 ${base}V420A120 120 0 0 1 620 420V${base}Z"`, 2, false);
      [180, 820].forEach((cx, i) => {
        add(`${rect(cx - 80, base - 560, 160, 580)} rx="80"`, i, false);
        add(circle(cx, base - 620, 90), 4, true);
        add(circle(cx, base - 620, 58), 2, false);
      });
      const x1 = r.rr(560, 700);
      const y1 = r.rr(560, 760);
      const x2 = r.rr(380, 470);
      add(`path d="M0 0L${x1} ${y1}L${x2} 0Z"`, 4, true);
    }
  }
  return sh;
}

const GOLD = "#c9a24a";

export function giornateSvg(seed: string, params = ""): string {
  const D = derive(seed, mustParse(params));
  const pg = PIGMENTS[D.pig]!;
  const cols = pg.cols;
  const red = pg.red;
  const dark = pg.dark;
  const r = new Rng(`${seed}|art`);

  const g = GIORNATE[D.gio]!;
  const polys = subdivide(r, r.rr(g.lo, g.hi));
  const n = polys.length;

  const key: number[] = [];
  const order: number[] = [];
  polys.forEach((p, i) => {
    let sy = 0;
    for (const q of p) sy += q[1];
    key.push(idiv(sy, p.length) + r.rr(0, 260));
    order.push(i);
  });
  for (let i = 1; i < n; i++) {
    for (let j = i; j > 0 && key[order[j - 1]!]! > key[order[j]!]!; j--) {
      const tmp = order[j - 1]!;
      order[j - 1] = order[j]!;
      order[j] = tmp;
    }
  }
  const k = idiv(n * COMPLETIONS[D.comp]!.pct + 50, 100);
  const painted: boolean[] = new Array<boolean>(n).fill(false);
  for (let i = 0; i < k; i++) painted[order[i]!] = true;

  const motif = MOTIFS[D.motif]!.name;
  const hatch = HATCHES[D.hatch]!.name;
  const cons = CONSTRUCTIONS[D.cons]!.name;
  const gild = GILDINGS[D.gild]!.name;
  const shapes = composition(r, motif);
  const hz = r.rr(380, 640);
  const fr = r.rr(50, 70);
  let rot = 45;
  if (hatch === "Parallel") rot = r.rr(30, 60);
  const grainSeed = r.rr(1, 999);

  const o: string[] = [];
  const w = (s: string) => o.push(s);
  w(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1250" width="1000" height="1250">`);
  const sinopia = k < n;
  const fresco = k > 0;
  if (sinopia || D.grain) w(`<defs>`);
  if (sinopia) {
    if (hatch === "Stipple") {
      w(`<pattern id="h" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="2.2" fill="${red}" opacity=".6"/><circle cx="11" cy="10" r="1.6" fill="${red}" opacity=".5"/></pattern>`);
    } else if (hatch === "Cross") {
      w(`<pattern id="h" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V16M0 0H16" stroke="${red}" stroke-width="2.5" opacity=".5"/></pattern>`);
    } else {
      w(`<pattern id="h" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(${rot})"><path d="M0 0V16" stroke="${red}" stroke-width="3" opacity=".55"/></pattern>`);
    }
  }
  if (D.grain) {
    w(`<filter id="t" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="${grainSeed}"/><feColorMatrix values="0 0 0 0 .35 0 0 0 0 .3 0 0 0 0 .25 0 0 0 .55 0"/></filter>`);
  }
  if (sinopia && fresco) {
    for (let pass = 0; pass < 2; pass++) {
      w(pass === 0 ? `<clipPath id="P">` : `<clipPath id="S">`);
      polys.forEach((p, i) => {
        if (painted[i] === (pass === 0)) w(`<polygon points="${pts(p)}"/>`);
      });
      w(`</clipPath>`);
    }
  }
  if (sinopia || D.grain) w(`</defs>`);
  w(`<rect width="1000" height="1250" fill="${pg.plaster}"/>`);

  if (sinopia) {
    w(fresco ? `<g clip-path="url(#S)">` : `<g>`);
    if (cons === "Squaring Grid") {
      const step = r.rr(100, 140);
      w(`<path d="`);
      for (let x = step; x < W; x += step) w(`M${x} 0V1250`);
      for (let y = step; y < H; y += step) w(`M0 ${y}H1000`);
      w(`" stroke="${red}" stroke-width="1.5" opacity=".45"/>`);
    } else if (cons === "Compass Arcs") {
      const cx = r.rr(300, 700);
      const cy = r.rr(300, 900);
      const step = r.rr(110, 170);
      w(`<g fill="none" stroke="${red}" stroke-width="1.5" opacity=".45">`);
      for (let rad = 120; rad < 1300; rad += step) w(`<${circle(cx, cy, rad)}/>`);
      w(`</g>`);
    }
    w(`<path d="M0 ${fr}H1000M0 ${H - fr}H1000M0 ${hz}H1000" stroke="${red}" stroke-width="3" opacity=".6"/>`);
    w(`<path d="M500 0V1250M0 416H1000M0 833H1000M0 0L1000 1250M1000 0L0 1250" stroke="${red}" stroke-width="2" opacity=".5"/>`);
    shapes.forEach((s, i) => {
      const fill = i % 2 === 0 ? "url(#h)" : "none";
      w(`<${s.g} fill="${fill}" stroke="${red}" stroke-width="5" stroke-linejoin="round"/>`);
      const dx = r.rr(-9, 9);
      const dy = r.rr(-9, 9);
      w(`<${s.g} fill="none" stroke="${red}" stroke-width="2" opacity=".5" transform="translate(${dx} ${dy})"/>`);
    });
    w(`</g>`);
  }

  if (fresco) {
    w(sinopia ? `<g clip-path="url(#P)">` : `<g>`);
    if (gild === "Gold Ground") {
      w(`<rect width="1000" height="1250" fill="${GOLD}"/>`);
    } else {
      w(`<rect width="1000" height="1250" fill="${pg.wall}"/><rect width="1000" height="${hz}" fill="${cols[3]!}"/><rect y="${hz - 14}" width="1000" height="14" fill="${cols[2]!}"/>`);
    }
    for (const s of shapes) {
      const fill = s.halo && gild !== "None" ? GOLD : cols[s.ci % 5]!;
      w(`<${s.g} fill="${fill}" stroke="${dark}" stroke-width="3" stroke-opacity=".35"/>`);
    }
    w(`<path d="M0 0H1000V${fr}H0ZM0 ${H - fr}H1000V1250H0Z" fill="${dark}"/>`);
    w(`<path d="`);
    for (let x = 10; x < W; x += 125) w(`M${x} 10h115v${fr - 20}h-115zM${x} ${H - fr + 10}h115v${fr - 20}h-115z`);
    w(`" fill="${cols[1]!}"/><g fill="${cols[2]!}">`);
    for (let x = 67; x < W; x += 125) w(`<${circle(x, idiv(fr, 2), 9)}/><${circle(x, H - idiv(fr, 2), 9)}/>`);
    w(`</g>`);
    if (gild !== "None") {
      for (const s of shapes) if (s.halo) w(`<${s.g} fill="none" stroke="#8a6a24" stroke-width="3"/>`);
    }
    if (sinopia) w(`<polygon points="${pts(polys[order[k - 1]!]!)}" fill="${dark}" opacity=".09"/>`);
    w(`</g>`);
  }

  w(`<path d="`);
  for (const p of polys) {
    p.forEach((q, i) => w(`${i === 0 ? "M" : "L"}${q[0]},${q[1]}`));
    w("Z");
  }
  w(`" fill="none" stroke="${dark}" stroke-width="2.5" opacity=".35" stroke-linejoin="round"/>`);
  const craq = CRAQUELURES[D.craq]!.name;
  const cracks = craq === "Light" ? 7 : craq === "Heavy" ? 20 : 0;
  if (cracks > 0) {
    w(`<path d="`);
    for (let c = 0; c < cracks; c++) {
      let x = r.rr(0, W);
      let y = r.rr(0, H);
      w(`M${x} ${y}`);
      let a = r.intn(256);
      const segs = r.rr(5, 12);
      for (let s = 0; s < segs; s++) {
        a += r.rr(-24, 24);
        const ln = r.rr(14, 46);
        x += idiv(icos(a) * ln, 1024);
        y += idiv(isin(a) * ln, 1024);
        w(`L${x} ${y}`);
      }
    }
    w(`" fill="none" stroke="${dark}" stroke-width="1.6" opacity=".45"/>`);
  }
  if (D.grain) w(`<rect width="1000" height="1250" filter="url(#t)" opacity=".5"/>`);
  w(`</svg>`);
  return o.join("");
}

/** The engine twin's single entry point: Render + Traits of the Gno engine. */
export function render(seedHex: string, params = ""): { svg: string; traits: { trait_type: string; value: string }[] } {
  return { svg: giornateSvg(seedHex, params), traits: giornateTraits(seedHex, params) };
}
