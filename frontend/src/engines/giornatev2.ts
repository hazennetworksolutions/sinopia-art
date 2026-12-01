/**
 * LOCAL PREVIEW ONLY: a TypeScript twin of the Giornate II engine
 * (p/<ns>/sinopia/art/giornate/v2/giornate.gno), "Wall Scenes".
 *
 * A fresco wall with a real scene on it, caught mid-work: finished
 * day-patches (giornate) in pigment, the rest still in the red sinopia
 * underdrawing. The chain stays the source of truth; this copy only draws
 * instantly. It must stay byte-identical with the Gno engine: uint64 RNG in
 * BigInt, truncating integer division (idiv, exact here because every
 * quotient is far below 2^53), the same draw order and the same string
 * building. Golden vectors in giornatev2.test.ts come from the Gno test
 * (TestGoldenVectors).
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
  pick(weights: readonly number[]): number {
    let total = 0;
    for (const w of weights) total += w;
    let roll = this.intn(total);
    for (let i = 0; i < weights.length; i++) {
      roll -= weights[i]!;
      if (roll < 0) return i;
    }
    return weights.length - 1;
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

// ---------------------------------------------------------------------------
// Trait tables (same order, weights and scores as the Gno source)
// ---------------------------------------------------------------------------

interface Option {
  name: string;
  weight: number;
  score: number;
}
interface Pigment extends Option {
  flesh: string;
  dark: string;
  cols: string[];
}
const opt = (name: string, weight: number, score: number): Option => ({ name, weight, score });
const pig = (name: string, weight: number, score: number, flesh: string, dark: string, cols: string[]): Pigment => ({
  name, weight, score, flesh, dark, cols,
});

const PIGMENTS: Pigment[] = [
  pig("Terra Verde", 18, 0, "#e6c3a0", "#2f2a22", ["#6f8a5e", "#c69a5a", "#a8553f", "#e2d3b0", "#4f6a52"]),
  pig("Lapis & Ochre", 17, 0, "#e6c3a0", "#1f2433", ["#2f4f8a", "#c9893a", "#b5452f", "#e8dcc0", "#7a5a8a"]),
  pig("Cinnabar", 15, 0, "#e8c2a0", "#2a1d19", ["#c0392b", "#e6c178", "#3b5a7a", "#efe3c8", "#6a7a4a"]),
  pig("Pompeian", 13, 1, "#ddb08c", "#1d1a17", ["#9e2a22", "#d8b24a", "#2f2a26", "#e9d6b0", "#5a7a6a"]),
  pig("Umber", 14, 0, "#e2bf9a", "#1e1a17", ["#6a4a32", "#b88a52", "#3f4a3a", "#e2d2b2", "#8a3a2a"]),
  pig("Rose Madder", 13, 1, "#ecc8aa", "#3a2630", ["#c96b7a", "#6f8fb0", "#e3c27a", "#efe2cc", "#8a6aa0"]),
  pig("Verdaccio", 10, 2, "#cfc29c", "#34362a", ["#5f6b4a", "#9a8a5a", "#b98a6a", "#ddd2b6", "#7a6a5a"]),
];

const SC_PROCESSION = 0, SC_GATHERING = 1, SC_ENCOUNTER = 2, SC_ANNUNCIATION = 3, SC_LONE = 4, SC_LANDSCAPE = 5;
const SCENES = [opt("Procession", 24, 0), opt("Gathering", 22, 0), opt("Encounter", 20, 0),
  opt("Annunciation", 8, 3), opt("Lone Figure", 14, 2), opt("Landscape", 12, 2)];
const SKY_CLEAR = 0, SKY_STARRY = 1, SKY_GOLD = 2;
const SKIES = [opt("Clear Sky", 40, 0), opt("Starry Vault", 36, 1), opt("Gold Ground", 24, 2)];
const ST_PURE = 0, ST_FRESH = 1, ST_HALF = 2, ST_ADVANCED = 3, ST_NEARLY = 4, ST_FINISHED = 5;
const STAGES = [opt("Pure Sinopia", 6, 3), opt("Fresh Start", 16, 1), opt("Half Wall", 26, 0),
  opt("Advanced", 26, 0), opt("Nearly Done", 18, 1), opt("Finished", 8, 2)];
const BUCKETS = [
  { ...opt("Few", 18, 1), lo: 6, hi: 9 },
  { ...opt("Several", 34, 0), lo: 10, hi: 14 },
  { ...opt("Many", 32, 0), lo: 15, hi: 20 },
  { ...opt("Countless", 16, 1), lo: 21, hi: 28 },
];
const DR_SPOLVERO = 1, DR_PENTIMENTO = 2;
const DRAWINGS = [opt("Sinopia Line", 72, 0), opt("Spolvero", 16, 2), opt("Pentimento", 12, 3)];
const CD_INTACT = 0, CD_CRAQUELURE = 1, CD_LACUNAE = 2, CD_RUINED = 3;
const CONDITIONS = [opt("Intact", 40, 0), opt("Craquelure", 30, 0), opt("Lacunae", 20, 1), opt("Ruined", 10, 2)];

const weightsOf = (t: Option[]) => t.map((o) => o.weight);
const W_PIG = weightsOf(PIGMENTS), W_SCENE = weightsOf(SCENES), W_SKY = weightsOf(SKIES), W_STAGE = weightsOf(STAGES),
  W_BUCKET = weightsOf(BUCKETS), W_DRAW = weightsOf(DRAWINGS), W_COND = weightsOf(CONDITIONS);

export const GIORNATEV2_TRAIT_TYPES = ["Scene", "Pigments", "Sky", "Completion", "Giornate", "Drawing", "Condition", "Rarity"] as const;
export type Giornatev2TraitType = (typeof GIORNATEV2_TRAIT_TYPES)[number];

/** Manifest.ParamsSchema, byte for byte. */
export const GIORNATEV2_PARAMS_SCHEMA =
  `{"type":"object","additionalProperties":false,"properties":{` +
  `"palette":{"type":"string","title":"Pigments","enum":["Seeded","Terra Verde","Lapis & Ochre","Cinnabar","Pompeian","Umber","Rose Madder","Verdaccio"],"default":"Seeded"},` +
  `"scene":{"type":"string","title":"Scene","enum":["Seeded","Procession","Gathering","Encounter","Annunciation","Lone Figure","Landscape"],"default":"Seeded"},` +
  `"sky":{"type":"string","title":"Sky","enum":["Seeded","Clear Sky","Starry Vault","Gold Ground"],"default":"Seeded"},` +
  `"stage":{"type":"string","title":"Completion","enum":["Seeded","Pure Sinopia","Fresh Start","Half Wall","Advanced","Nearly Done","Finished"],"default":"Seeded"}}}`;

interface Params {
  palette: number;
  scene: number;
  sky: number;
  stage: number;
}

/** Same rule as the Gno ValidateParams: "" or the canonical JSON only. Returns null when invalid. */
function parseParams(s: string): Params | null {
  if (s === "") return { palette: -1, scene: -1, sky: -1, stage: -1 };
  const m = /^\{"palette":"([^"\\]*)","scene":"([^"\\]*)","sky":"([^"\\]*)","stage":"([^"\\]*)"\}$/.exec(s);
  if (!m) return null;
  const look = (v: string, t: Option[]): number | null => {
    if (v === "Seeded") return -1;
    const i = t.findIndex((o) => o.name === v);
    return i < 0 ? null : i;
  };
  const palette = look(m[1]!, PIGMENTS);
  const scene = look(m[2]!, SCENES);
  const sky = look(m[3]!, SKIES);
  const stage = look(m[4]!, STAGES);
  if (palette === null || scene === null || sky === null || stage === null) return null;
  return { palette, scene, sky, stage };
}

export function validateGiornatev2Params(params: string): boolean {
  return parseParams(params) !== null;
}

export interface Giornatev2Traits {
  Scene: string;
  Pigments: string;
  Sky: string;
  Completion: string;
  Giornate: string;
  Drawing: string;
  Condition: string;
  Score: number;
  Rarity: string;
}

interface Derived {
  t: Giornatev2Traits;
  pig: number;
  scene: number;
  sky: number;
  stage: number;
  gio: number;
  draw: number;
  cond: number;
}

function derive(seed: string, p: Params): Derived {
  const r = new Rng(`${seed}|traits`);
  // Draw order is part of the contract with the Gno engine.
  let pigI = r.pick(W_PIG);
  let scene = r.pick(W_SCENE);
  let sky = r.pick(W_SKY);
  let stage = r.pick(W_STAGE);
  const gio = r.pick(W_BUCKET);
  const draw = r.pick(W_DRAW);
  const cond = r.pick(W_COND);
  let score = 0;
  if (p.scene >= 0) scene = p.scene;
  else score += SCENES[scene]!.score;
  if (p.sky >= 0) sky = p.sky;
  else score += SKIES[sky]!.score;
  if (p.stage >= 0) stage = p.stage;
  else score += STAGES[stage]!.score;
  if (p.palette >= 0) pigI = p.palette;
  const t: Giornatev2Traits = {
    Scene: SCENES[scene]!.name,
    Pigments: PIGMENTS[pigI]!.name,
    Sky: SKIES[sky]!.name,
    Completion: STAGES[stage]!.name,
    Giornate: BUCKETS[gio]!.name,
    Drawing: DRAWINGS[draw]!.name,
    Condition: CONDITIONS[cond]!.name,
    Score: 0,
    Rarity: "",
  };
  score += CONDITIONS[cond]!.score;
  if (stage === ST_PURE) {
    t.Pigments = "Unpainted";
    t.Giornate = "None";
  } else {
    score += BUCKETS[gio]!.score;
    if (p.palette < 0) score += PIGMENTS[pigI]!.score;
  }
  if (stage === ST_FINISHED && draw !== DR_PENTIMENTO && (cond === CD_INTACT || cond === CD_CRAQUELURE)) t.Drawing = "Covered";
  else score += DRAWINGS[draw]!.score;
  t.Score = score;
  t.Rarity = score >= 9 ? "Mythic" : score >= 7 ? "Legendary" : score >= 5 ? "Rare" : score >= 3 ? "Uncommon" : "Common";
  return { t, pig: pigI, scene, sky, stage, gio, draw, cond };
}

function mustParse(params: string): Params {
  const p = parseParams(params);
  if (!p) throw new Error(`giornatev2: invalid params ${JSON.stringify(params)}`);
  return p;
}

export function giornatev2TraitSet(seed: string, params = ""): Giornatev2Traits {
  return derive(seed, mustParse(params)).t;
}

/** Traits in manifest order, in the shape Studio and the reader use. */
export function giornatev2Traits(seed: string, params = ""): { trait_type: string; value: string }[] {
  const t = giornatev2TraitSet(seed, params);
  return GIORNATEV2_TRAIT_TYPES.map((k) => ({ trait_type: k, value: String(t[k]) }));
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const hexv = (c: string): number => parseInt(c, 16);
const hex2 = (v: number): string => v.toString(16).padStart(2, "0");

function mix(a: string, b: string, t: number): string {
  let out = "#";
  for (let i = 1; i < 7; i += 2) {
    const x = hexv(a.slice(i, i + 2));
    const y = hexv(b.slice(i, i + 2));
    out += hex2(x + idiv((y - x) * t, 100));
  }
  return out;
}

function shade(a: string, f: number): string {
  let out = "#";
  for (let i = 1; i < 7; i += 2) out += hex2(idiv(hexv(a.slice(i, i + 2)) * f, 100));
  return out;
}

type Pt = [number, number];

function relPath(p: Pt[]): string {
  let px = p[0]![0], py = p[0]![1];
  let d = `M${px} ${py}`;
  let first = true;
  for (let i = 1; i < p.length; i++) {
    const dx = p[i]![0] - px, dy = p[i]![1] - py;
    if (dx === 0 && dy === 0) continue;
    d += first ? "l" : " ";
    first = false;
    d += `${dx} ${dy}`;
    px = p[i]![0];
    py = p[i]![1];
  }
  return d + "z";
}

// ---------------------------------------------------------------------------
// Day-patches
// ---------------------------------------------------------------------------

const CW = 600;
const CH = 800;

function area2(p: Pt[]): number {
  let s = 0;
  const n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[i]!, b = p[(i + 1) % n]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s < 0 ? -s : s;
}

function cut(poly: Pt[], px: number, py: number, dx: number, dy: number): [Pt[], Pt[]] {
  const a: Pt[] = [], b: Pt[] = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const p = poly[i]!, q = poly[(i + 1) % n]!;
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
  const polys: Pt[][] = [[[0, 0], [CW, 0], [CW, CH], [0, CH]]];
  const areas = [2 * CW * CH];
  const mn = idiv(2 * CW * CH, target * 4);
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
    const bw = maxx - minx, bh = maxy - miny;
    const cx = idiv(sx, p.length) + r.rr(idiv(-bw, 5), idiv(bw, 5));
    const cy = idiv(sy, p.length) + r.rr(idiv(-bh, 5), idiv(bh, 5));
    let ang = r.rr(-12, 12);
    if (bw > bh) ang += 64;
    const [a, b] = cut(p, cx, cy, icos(ang), isin(ang));
    if (a.length < 3 || b.length < 3) continue;
    const aa = area2(a), ab = area2(b);
    if (aa < mn || ab < mn) continue;
    polys[bi] = a;
    areas[bi] = aa;
    polys.push(b);
    areas.push(ab);
  }
  return polys;
}

// ---------------------------------------------------------------------------
// The scene: parts defined once in <defs>, drawn by <use> in both layers
// ---------------------------------------------------------------------------

interface Part {
  ref: number;
  fill: string;
  line: string;
  sw: string;
  dash: boolean;
  hatch: boolean;
  ghost: boolean;
  over: boolean;
  sketch: boolean;
}
const part = (ref: number, o: Partial<Part>): Part => ({
  ref, fill: "", line: "", sw: "", dash: false, hatch: false, ghost: false, over: false, sketch: false, ...o,
});

const path = (d: string) => `d="${d}"`;
const circleA = (cx: number, cy: number, r: number) => `cx="${cx}" cy="${cy}" r="${r}"`;
const ellipseA = (cx: number, cy: number, rx: number, ry: number) => `cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"`;

class Scene {
  defs: string[] = [];
  parts: Part[] = [];
  n = 0;
  hatch = false;
  gold = false;
  shadow = "";

  def(tag: string, attrs: string): number {
    const id = this.n++;
    this.defs.push(`<${tag} id="q${id}" ${attrs}/>`);
    return id;
  }
  fill(tag: string, attrs: string, fill: string): number {
    const id = this.def(tag, attrs);
    this.parts.push(part(id, { fill }));
    return id;
  }
  ghost(tag: string, attrs: string, fill: string): number {
    const id = this.def(tag, attrs);
    this.parts.push(part(id, { fill, ghost: true }));
    return id;
  }
  drape(d: string, fill: string): number {
    const id = this.def("path", path(d));
    this.parts.push(part(id, { fill, hatch: true }));
    this.hatch = true;
    return id;
  }
  line(d: string, colour: string, width: string): number {
    const id = this.def("path", path(d));
    this.parts.push(part(id, { line: colour, sw: width }));
    return id;
  }
  hill(yb: number, amp: number, ph: number, bottom: number, fill: string): void {
    let ridge = "";
    for (let x = 40; x <= 560; x += 20) {
      const t = idiv((x - 40) * 256, 520);
      const y = yb - idiv(amp * (1536 + isin(ph + t) + idiv(isin(3 * ph + 2 * t), 2)), 3072);
      ridge += x === 40 ? `M40 ${y}L` : ` ${x} ${y}`;
    }
    this.ghost("path", path(`${ridge}V${bottom}H40z`), fill);
    const id = this.def("path", path(ridge));
    this.parts.push(part(id, { sketch: true }));
  }

  person(r: Rng, pg: Pigment, f: Figure, halo: boolean, wings: boolean, attrIn: number): [number, number] {
    const pal = pg.cols;
    const { x, y, ht } = f;
    const hr = idiv(ht * 3, 40);
    const hy = y - ht + hr;
    const sy = hy + hr + idiv(hr * 6, 10);
    const sw = idiv(ht * 12, 100);
    const hw = idiv(ht * 17, 100) + r.rr(-4, 6);
    const c1 = pal[r.intn(4)]!;
    let c2 = pal[r.intn(5)]!;
    if (c2 === c1) c2 = pal[4]!;
    this.ghost("ellipse", ellipseA(x, y, hw + 12, 7), this.shadow);
    if (wings) {
      const wy = sy + 6;
      this.fill("path", path(
        `M${x - 8} ${wy}C${x - 60} ${wy - 80} ${x - 128} ${wy - 30} ${x - 112} ${wy + 120}` +
        `C${x - 86} ${wy + 66} ${x - 46} ${wy + 52} ${x - 8} ${wy + 40}z` +
        `M${x + 8} ${wy}C${x + 60} ${wy - 80} ${x + 128} ${wy - 30} ${x + 112} ${wy + 120}` +
        `C${x + 86} ${wy + 66} ${x + 46} ${wy + 52} ${x + 8} ${wy + 40}z`), "#ece2cc");
      let fd = "";
      for (let k = 0; k < 3; k++) {
        const o = 30 + k * 26;
        fd += `M${x - o} ${wy - 14 + k * 8}l${-24 + k * 6} ${70 - k * 14}` +
          `M${x + o} ${wy - 14 + k * 8}l${24 - k * 6} ${70 - k * 14}`;
      }
      this.line(fd, mix(pal[2]!, "#a89070", 50), "1.4");
    }
    if (halo) {
      this.gold = true;
      this.fill("circle", circleA(x, hy, idiv(hr * 17, 10)), "url(#au)");
      const dot = this.def("circle", circleA(x, hy, idiv(hr * 145, 100)));
      this.parts.push(part(dot, { line: "#8a6420", sw: "1.4", dash: true }));
    }
    const nw = idiv(hr * 4, 10);
    this.ghost("path", path(`M${x - nw} ${hy + idiv(hr, 2)}V${sy + 4}H${x + nw}V${hy + idiv(hr, 2)}z`), shade(pg.flesh, 88));
    const rb = this.drape(robe(x, y, ht, sy, sw, hw), c1);
    const ms = r.intn(2) === 0 ? -1 : 1;
    this.drape(`M${x - ms * sw} ${sy}` +
      `Q${x + ms * sw * 2} ${sy + idiv(ht, 4)} ${x + ms * hw} ${y - idiv(ht, 4)}` +
      `L${x + ms * hw} ${y - idiv(ht, 20)}` +
      `Q${x - ms * idiv(hw * 4, 10)} ${y - idiv(ht * 3, 10)} ${x - ms * sw} ${sy}z`, c2);
    let fd = "";
    for (let k = 0; k < 4; k++) {
      const fx = x - idiv(hw * 6, 10) + k * idiv(hw * 4, 10);
      fd += `M${x - idiv(sw, 2) + k * idiv(sw, 3)} ${sy + idiv(ht * 35, 100)}` +
        `Q${fx + r.rr(-8, 8)} ${y - idiv(ht, 5)} ${fx} ${y - 4}`;
    }
    this.line(fd, shade(c1, 62), "1.6");
    const hd = this.fill("ellipse", ellipseA(x, hy, idiv(hr * 82, 100), hr), pg.flesh);
    const hc = HAIRS[r.intn(HAIRS.length)]!;
    this.fill("path", path(`M${x - hr} ${hy + 4}` +
      `Q${x - hr} ${hy - idiv(hr * 125, 100)} ${x} ${hy - idiv(hr * 105, 100)}` +
      `Q${x + hr} ${hy - idiv(hr * 125, 100)} ${x + hr} ${hy + 4}` +
      `Q${x + idiv(hr * 6, 10)} ${hy - idiv(hr, 2)} ${x} ${hy - idiv(hr * 55, 100)}` +
      `Q${x - idiv(hr * 6, 10)} ${hy - idiv(hr, 2)} ${x - hr} ${hy + 4}z`), hc);
    this.line(`M${x - idiv(hr * 35, 100)} ${hy - 1}h4M${x + idiv(hr * 2, 10)} ${hy - 1}h4M${x} ${hy + 3}v${idiv(hr, 5)}M${x - 2} ${hy + idiv(hr * 45, 100)}h5`,
      "#5a3a2a", "1.4");
    const attr = attrIn < 0 ? r.pick(ATTR_W) : attrIn;
    const hx = x + r.rr(-6, 6);
    const hyy = sy + idiv(ht, 4);
    switch (attr) {
      case AT_BOOK:
        this.fill("path", path(`M${hx - 12} ${hyy - 14}h24v28h-24z`), pal[2]!);
        break;
      case AT_STAFF:
        this.line(`M${x + sw + 4} ${sy - hr * 2}V${y}`, "#6a4a2a", "3.5");
        break;
      case AT_FLOWER:
        this.line(`M${hx} ${hyy}v-34`, "#4f6a3a", "2");
        this.fill("circle", circleA(hx, hyy - 38, 6), "#f2ece0");
        break;
      case AT_SCROLL:
        this.fill("path", path(`M${hx - 14} ${hyy - 6}h28v14h-28z`), "#efe4c8");
        break;
    }
    this.fill("ellipse", ellipseA(hx, hyy + 2, 6, 5), pg.flesh);
    return [rb, hd];
  }
}

function robe(x: number, y: number, ht: number, sy: number, sw: number, hw: number): string {
  return `M${x - sw} ${sy}` +
    `C${x - sw - 6} ${sy + idiv(ht * 3, 10)} ${x - hw} ${y - idiv(ht, 5)} ${x - hw} ${y}` +
    `H${x + hw}` +
    `C${x + hw} ${y - idiv(ht, 5)} ${x + sw + 6} ${sy + idiv(ht * 3, 10)} ${x + sw} ${sy}` +
    `Q${x} ${sy - 10} ${x - sw} ${sy}z`;
}

const HAIRS = ["#4a3222", "#8a5a2a", "#2a2020", "#c9a060", "#6a6a6a"];
const AT_BOOK = 1, AT_STAFF = 2, AT_FLOWER = 3, AT_SCROLL = 4;
const ATTR_W = [30, 25, 20, 15, 10];

interface Figure {
  x: number;
  y: number;
  ht: number;
}

const SIN_RED = "#a8432c";
const INTONACO = "#efe6d4";
const ARRICCIO = "#cdb497";

/** Render(Input{Seed: seed, Params: params}) of the Gno engine. Throws on invalid params. */
export function giornatev2Svg(seed: string, params = ""): string {
  const D = derive(seed, mustParse(params));
  const pg = PIGMENTS[D.pig]!;
  const pal = pg.cols;
  const r = new Rng(`${seed}|art`);
  const s = new Scene();

  // 1. sky, hills, city, road, trees
  let yh = r.rr(440, 500);
  if (D.scene === SC_LANDSCAPE) yh = r.rr(420, 480);
  let skyFill = "url(#sk)";
  if (D.sky === SKY_STARRY) skyFill = "#23386b";
  else if (D.sky === SKY_GOLD) {
    skyFill = "url(#au)";
    s.gold = true;
  }
  const sky = s.ghost("rect", `x="40" y="40" width="520" height="${yh - 40}"`, skyFill);
  if (D.sky === SKY_CLEAR) {
    for (let c = 0; c < 3; c++) {
      const cx = r.rr(90, 510);
      const cy = r.rr(80, 220);
      s.fill("path", path(`M${cx - 40} ${cy}q10-22 30-12q14-20 34-2q22-4 20 14z`), "#f1f3ee");
    }
  } else {
    s.parts.push(part(sky, { fill: "url(#st)", ghost: true, over: true }));
  }
  s.hill(yh - 10, r.rr(40, 110), r.intn(256), yh + 40, mix(pal[4]!, "#c8c0a0", 40));
  if (D.scene !== SC_PROCESSION || r.intn(2) === 0) {
    let cx = r.rr(140, 460);
    if (D.scene === SC_LONE) cx = 150 + (cx % 2) * 300;
    const cy = yh - r.rr(30, 70);
    const camp = r.intn(6);
    let d = "", rf = "";
    for (let k = 0; k < 6; k++) {
      const x = cx - 70 + k * 24 + r.rr(-4, 4);
      let hgt = r.rr(26, 70);
      if (k === camp) hgt += 40;
      d += `M${x} ${cy}v-${hgt}h20v${hgt}z`;
      rf += `M${x - 3} ${cy - hgt}l13-14 13 14z`;
    }
    s.fill("path", path(`M${cx - 80} ${yh + 30}V${cy}h160V${yh + 30}z${d}`), pal[3]!);
    s.fill("path", path(rf), pal[2]!);
  }
  s.hill(yh + 20, r.rr(20, 60), r.intn(256), yh + 60, mix(pal[4]!, "#8a9a60", 30));
  const ground = mix(pal[4]!, "#9a8a5a", 50);
  s.shadow = shade(ground, 80);
  s.hill(yh + 40, r.rr(4, 14), r.intn(256), 760, ground);
  if (D.scene === SC_LANDSCAPE) {
    const bx = r.rr(200, 400);
    const tx = r.rr(220, 380);
    const mx = idiv(bx + tx, 2) + r.rr(-60, 60);
    const my = idiv(760 + yh, 2);
    s.fill("path", path(`M${bx - 44} 760Q${mx - 18} ${my} ${tx - 3} ${yh + 42}h6Q${mx + 18} ${my} ${bx + 44} 760z`), mix(pal[3]!, "#c9b48a", 40));
    const x = r.rr(90, 470);
    s.fill("path", path(`M${x} ${yh + 30}v-34h40v34zM${x + 30} ${yh - 4}v-30h12v30z`), pal[3]!);
    s.fill("path", path(`M${x - 4} ${yh - 4}l24-18 24 18zM${x + 28} ${yh - 34}l8-12 8 12z`), pal[2]!);
  }
  let ntree = r.rr(1, 3);
  if (D.scene === SC_LANDSCAPE) ntree = r.rr(4, 7);
  const depth = D.scene === SC_LANDSCAPE ? 230 : 60;
  for (let k = 0; k < ntree; k++) {
    const x = r.rr(70, 530);
    const y = yh + r.rr(10, depth);
    const g = 100 + idiv((y - yh - 10) * 80, 230);
    if (r.intn(2) === 0) {
      s.fill("ellipse", ellipseA(x, y - idiv(40 * g, 100), idiv(11 * g, 100), idiv(42 * g, 100)), mix("#3f5a3a", pal[4]!, 25));
    } else {
      s.line(`M${x} ${y}v-${idiv(30 * g, 100)}`, "#5a3e28", "4");
      s.fill("circle", circleA(x, y - idiv(44 * g, 100), idiv(22 * g, 100)), mix("#5d7a3c", pal[4]!, 25));
    }
  }
  if (D.scene === SC_LANDSCAPE) {
    const vx = r.rr(60, 330);
    const vy = yh + r.rr(90, 190);
    let d = "";
    for (let k = 0; k < 6; k++) d += `M${vx + k * 8} ${vy + k * 14}h${150 + k * 10}`;
    s.line(d, shade(ground, 70), "3");
    d = "";
    for (let k = 0; k < 7; k++) {
      const bx = r.rr(120, 480);
      const by = r.rr(70, yh - 120);
      const w = r.rr(5, 9);
      const h = idiv(w, 2);
      d += `M${bx - w} ${by - h}q${h} 0 ${w} ${h}q${h}-${h} ${w}-${h}`;
    }
    s.line(d, D.sky === SKY_STARRY ? "#d8dcea" : "#3a332c", "1.4");
  }

  // 2. the figures
  const gY = 760 - r.rr(50, 80);
  const figs: Figure[] = [];
  switch (D.scene) {
    case SC_PROCESSION: {
      const n = r.rr(4, 6);
      for (let k = 0; k < n; k++) {
        const x = 100 + idiv(k * 420, n - 1) + r.rr(-8, 8);
        const y = gY - r.rr(0, 10);
        figs.push({ x, y, ht: r.rr(340, 400) });
      }
      break;
    }
    case SC_GATHERING: {
      const n = r.rr(5, 7);
      const b = idiv(n, 2);
      for (let j = 0; j < b; j++) {
        const x = 300 - (b - 1) * 55 + j * 110 + r.rr(-10, 10);
        figs.push({ x, y: gY - 46, ht: r.rr(310, 350) });
      }
      const f = n - b;
      for (let j = 0; j < f; j++) figs.push({ x: 300 - (f - 1) * 60 + j * 120, y: gY, ht: r.rr(350, 400) });
      break;
    }
    case SC_ENCOUNTER: {
      const l = r.rr(2, 3);
      const rt = r.rr(2, 3);
      for (let k = l - 1; k >= 0; k--) figs.push({ x: 95 + k * 70, y: gY - k * 4, ht: r.rr(350, 400) });
      for (let k = rt - 1; k >= 0; k--) figs.push({ x: 505 - k * 70, y: gY - k * 4, ht: r.rr(350, 400) });
      break;
    }
    case SC_ANNUNCIATION: {
      const ax = r.rr(150, 180);
      figs.push({ x: ax, y: gY, ht: r.rr(360, 395) });
      const vx = r.rr(430, 450);
      figs.push({ x: vx, y: gY - 6, ht: r.rr(330, 355) });
      break;
    }
    case SC_LONE:
      figs.push({ x: 300, y: gY + 10, ht: r.rr(540, 600) });
      break;
  }
  let hm = r.intn(3);
  if (D.scene === SC_ANNUNCIATION || D.scene === SC_LONE) hm = 2;
  if (D.scene === SC_ENCOUNTER) {
    s.fill("path", path(`M250 ${gY}v-150a50 50 0 0 1 100 0v150z`), pal[3]!);
    s.fill("path", path(`M274 ${gY}v-110a26 26 0 0 1 52 0v110z`), "#2c241e");
  }
  if (D.scene === SC_ANNUNCIATION) {
    const top = gY - 328;
    s.ghost("path", path(`M368 ${gY}V${top}H522V${gY}z`), mix(pal[1]!, "#2c241e", 55));
    s.fill("path", path(`M354 ${gY}V${top}h14V${gY}zM522 ${gY}V${top}h14V${gY}zM368 ${top}H522V${top + 78}A77 60 0 0 0 368 ${top + 78}z`), pal[3]!);
    s.fill("path", path(`M344 ${top - 22}h202v22h-202z`), pal[2]!);
  }
  const robes: number[] = [], heads: number[] = [];
  figs.forEach((f, i) => {
    const halo = hm === 2 || (hm === 1 && r.intn(2) === 0);
    let attr = -1;
    let wings = false;
    if (D.scene === SC_ANNUNCIATION) {
      if (i === 0) {
        attr = AT_FLOWER;
        wings = true;
      } else attr = AT_BOOK;
    }
    const [rb, hd] = s.person(r, pg, f, halo, wings, attr);
    robes.push(rb);
    heads.push(hd);
  });
  if (D.scene === SC_ANNUNCIATION) {
    const v = figs[1]!;
    const vhy = v.y - v.ht + idiv(v.ht * 3, 40);
    s.line(`M60 60L${v.x - 8} ${vhy}M60 60L${v.x} ${vhy - 10}M60 60L${v.x - 14} ${vhy + 10}`, "#d9b54a", "1.5");
    const dx = 60 + idiv((v.x - 60) * 45, 100);
    const dy = 60 + idiv((vhy - 60) * 45, 100);
    s.fill("path", path(`M${dx - 9} ${dy}q9-9 18 0q-9 5-18 0zM${dx - 2} ${dy - 2}l-6-9 10 5z`), "#f6f1e6");
  }

  // 3. pentimento
  let pent = "";
  if (D.draw === DR_PENTIMENTO) {
    if (robes.length > 0) {
      const gi = r.intn(robes.length);
      let dx = r.rr(20, 44);
      if (r.intn(2) === 0) dx = -dx;
      const dy = r.rr(-20, 6);
      pent = `<g transform="translate(${dx} ${dy})" fill="none" stroke="${SIN_RED}" stroke-opacity=".55" stroke-width="2.4"><use href="#q${robes[gi]}"/><use href="#q${heads[gi]}"/></g>`;
    } else {
      const x = r.rr(220, 380);
      const ht = r.rr(320, 370);
      const hr = idiv(ht * 3, 40);
      const hy = gY - ht + hr;
      const sy = hy + hr + idiv(hr * 6, 10);
      pent = `<g fill="none" stroke="${SIN_RED}" stroke-opacity=".55" stroke-width="2.4"><path d="` +
        robe(x, gY, ht, sy, idiv(ht * 12, 100), idiv(ht * 17, 100)) + `"/><ellipse ${ellipseA(x, hy, idiv(hr * 82, 100), hr)}/></g>`;
    }
  }

  // 4. day-patches, painted top-down
  const gb = BUCKETS[D.gio]!;
  const polys = subdivide(r, r.rr(gb.lo, gb.hi));
  const n = polys.length;
  const key: number[] = [];
  const order: number[] = [];
  polys.forEach((p, i) => {
    let sy = 0;
    for (const q of p) sy += q[1];
    key.push(idiv(sy, p.length) + r.rr(0, 170));
    order.push(i);
  });
  for (let i = 1; i < n; i++) {
    for (let j = i; j > 0 && key[order[j - 1]!]! > key[order[j]!]!; j--) {
      const tmp = order[j - 1]!;
      order[j - 1] = order[j]!;
      order[j] = tmp;
    }
  }
  let pct = 0;
  switch (D.stage) {
    case ST_FRESH: pct = r.rr(12, 28); break;
    case ST_HALF: pct = r.rr(40, 60); break;
    case ST_ADVANCED: pct = r.rr(65, 82); break;
    case ST_NEARLY: pct = r.rr(86, 96); break;
    case ST_FINISHED: pct = 100; break;
  }
  let k = idiv(n * pct + 50, 100);
  if (pct > 0 && pct < 100) {
    if (k < 1) k = 1;
    if (k > n - 1) k = n - 1;
  }
  const arSeed = r.rr(1, 900);
  const cracks = D.cond === CD_CRAQUELURE || D.cond === CD_RUINED;
  const ckSeed = cracks ? r.rr(1, 900) : 0;
  let lac = "", core = "";
  if (D.cond === CD_LACUNAE || D.cond === CD_RUINED) {
    let nl = r.rr(1, 3);
    if (D.cond === CD_RUINED) nl = r.rr(3, 5);
    for (let l = 0; l < nl; l++) {
      const cx = r.rr(70, 530);
      const cy = r.rr(90, 730);
      const r0 = r.rr(18, 56);
      const outer: Pt[] = [], inner: Pt[] = [];
      for (let a = 0; a < 256; a += 21) {
        const rad = idiv(r0 * r.rr(70, 120), 100);
        outer.push([cx + idiv(rad * icos(a), 1024), cy + idiv(rad * isin(a), 1024)]);
        const ri = idiv(rad * 55, 100);
        inner.push([cx + idiv(ri * icos(a), 1024), cy + idiv(ri * isin(a), 1024)]);
      }
      lac += relPath(outer);
      core += relPath(inner);
    }
  }

  // 5. the document
  const fresco = k > 0;
  const sinopia = k < n || lac !== "";
  const clip = fresco && k < n;
  const o: string[] = [];
  const w = (x: string) => o.push(x);
  w(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800" width="600" height="800"><defs>`);
  if (s.gold && fresco) {
    w(`<linearGradient id="au" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9c873"/><stop offset=".5" stop-color="#c49a3e"/><stop offset="1" stop-color="#ead18a"/></linearGradient>`);
  }
  if (!fresco && D.sky !== SKY_STARRY) {
    // nothing painted: no sky defs
  } else if (D.sky === SKY_CLEAR) {
    w(`<linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fb3c8"/><stop offset="1" stop-color="#dfe6dc"/></linearGradient>`);
  } else if (D.sky === SKY_STARRY) {
    if (fresco) {
      w(`<pattern id="st" width="46" height="40" patternUnits="userSpaceOnUse"><path d="M10 6l1.6 3.4 3.4 1.6-3.4 1.6-1.6 3.4-1.6-3.4-3.4-1.6 3.4-1.6zM33 26l1.4 3 3 1.4-3 1.4-1.4 3-1.4-3-3-1.4 3-1.4z" fill="#e3c26a"/></pattern>`);
    }
    if (sinopia) {
      w(`<pattern id="sm" width="46" height="40" patternUnits="userSpaceOnUse"><path d="M10 6v8M6 10h8M33 26v8M29 30h8" stroke="${SIN_RED}" stroke-opacity=".6"/></pattern>`);
    }
  } else if (D.sky === SKY_GOLD) {
    w(`<pattern id="st" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="7" cy="7" r="1.1" fill="#8a6420" fill-opacity=".5"/></pattern>`);
  }
  if (sinopia && s.hatch) {
    w(`<pattern id="ht" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><path d="M0 3.5h7" stroke="${SIN_RED}" stroke-opacity=".55" stroke-width=".9"/></pattern>`);
  }
  if (fresco) {
    w(`<pattern id="fr" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="${pal[3]}"/><path d="M0 0l12 12L0 24zM24 0L12 12l12 12z" fill="${pal[2]}"/><path d="M12 6l6 6-6 6-6-6z" fill="${pal[0]}"/></pattern>`);
  }
  w(`<filter id="ar" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="3" seed="${arSeed}"/><feColorMatrix values="0 0 0 0 .45 0 0 0 0 .32 0 0 0 0 .22 0 0 0 -1.3 .62"/></filter>`);
  if (cracks) {
    const z = Array(31).fill("0").join(" ");
    w(`<filter id="ck" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="${ckSeed}" result="t"/><feColorMatrix in="t" values="0 0 0 0 .2 0 0 0 0 .14 0 0 0 0 .1 1 0 0 0 0" result="a"/>` +
      `<feComponentTransfer in="a" result="c"><feFuncA type="discrete" tableValues="${z} .5 ${z}"/></feComponentTransfer>` +
      `<feComposite in="c" in2="SourceAlpha" operator="in" result="d"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="d"/></feMerge></filter>`);
  }
  w(s.defs.join(""));
  if (fresco) {
    let dn = "";
    for (let i = 0; i < k; i++) dn += relPath(polys[order[i]!]!);
    w(`<path id="dn" d="${dn}"/>`);
    if (clip) w(`<clipPath id="cp"><use href="#dn"/></clipPath>`);
  }
  if (lac !== "") {
    w(`<path id="lc" d="${lac}"/>`);
    if (fresco) w(`<mask id="lm"><rect width="600" height="800" fill="#fff"/><use href="#lc" fill="#000"/></mask>`);
  }
  if (sinopia) {
    w(`<g id="sn">`);
    for (const p of s.parts) if (!p.over && !p.ghost) w(`<use href="#q${p.ref}"/>`);
    w(`</g>`);
  }
  w(`</defs>`);
  if (cracks) w(`<g filter="url(#ck)">`);

  if (sinopia) {
    w(`<rect width="600" height="800" fill="${ARRICCIO}"/><rect width="600" height="800" filter="url(#ar)"/><path d="`);
    for (let x = 40; x <= 560; x += 52) w(`M${x} 40V760`);
    for (let y = 40; y <= 760; y += 52) w(`M40 ${y}H560`);
    w(`M300 40V760M40 ${yh}H560" stroke="${SIN_RED}" stroke-opacity=".28" stroke-width=".8"/>`);
    if (D.sky === SKY_STARRY) w(`<use href="#q${sky}" fill="url(#sm)"/>`);
    else if (D.sky === SKY_GOLD) w(`<use href="#q${sky}" fill="#b5653f" fill-opacity=".22"/>`);
    w(`<path d="M40 40H560V760H40z" fill="none" stroke="${SIN_RED}" stroke-width="1.5"/>`);
    w(`<g fill="none" stroke="${SIN_RED}" stroke-linejoin="round" stroke-linecap="round"`);
    if (D.draw === DR_SPOLVERO) w(` stroke-dasharray="1.2 4" stroke-width="2.4"><use href="#sn"/>`);
    else w(` stroke-width="1.8"><use href="#sn"/><use href="#sn" transform="translate(3 -2)" stroke-opacity=".35" stroke-width="1"/>`);
    for (const p of s.parts) if (p.hatch) w(`<use href="#q${p.ref}" fill="url(#ht)" stroke="none"/>`);
    w(`</g>`);
  }

  if (fresco) {
    if (lac !== "") w(`<g mask="url(#lm)">`);
    w(clip ? `<g clip-path="url(#cp)">` : `<g>`);
    w(`<rect width="600" height="800" fill="${INTONACO}"/><g stroke="${pg.dark}" stroke-opacity=".45" stroke-width="1.1" stroke-linejoin="round">`);
    for (const p of s.parts) {
      if (p.sketch) continue;
      w(`<use href="#q${p.ref}"`);
      if (p.fill === "") {
        w(` fill="none" stroke="${p.line}" stroke-width="${p.sw}" stroke-opacity="1"`);
        if (p.dash) w(` stroke-dasharray="2 4"`);
      } else if (p.ghost) {
        w(` fill="${p.fill}" stroke="none"`);
      } else {
        w(` fill="${p.fill}"`);
      }
      w(`/>`);
    }
    w(`</g><path d="M0 0H600V800H0zM40 40V760H560V40z" fill="url(#fr)" fill-rule="evenodd" stroke="${pg.dark}" stroke-width="2"/></g>`);
    if (lac !== "") w(`</g>`);
    w(`<use href="#dn" fill="none" stroke="#fbf5ea" stroke-opacity=".5" stroke-width="2.4"/><use href="#dn" fill="none" stroke="#5a4434" stroke-opacity=".35" stroke-width=".8"/>`);
    if (clip) w(`<path d="${relPath(polys[order[k - 1]!]!)}" fill="#3a2a1a" fill-opacity=".07" stroke="#7a6050" stroke-opacity=".5" stroke-width="1.4"/>`);
  }
  w(pent);
  if (cracks) w(`</g>`);
  if (lac !== "") {
    if (fresco) {
      w(clip ? `<g clip-path="url(#cp)">` : `<g>`);
      w(`<use href="#lc" fill="none" stroke="#f3ead8" stroke-width="2.5"/></g>`);
    }
    w(`<path d="${core}" fill="#9c8770" stroke="#e2d4be" stroke-width="1.5"/>`);
  }
  w(`<rect width="600" height="800" filter="url(#ar)" opacity=".3"/></svg>`);
  return o.join("");
}

/** The engine twin's single entry point: Render + Traits of the Gno engine. */
export function render(seedHex: string, params = ""): { svg: string; traits: { trait_type: string; value: string }[] } {
  return { svg: giornatev2Svg(seedHex, params), traits: giornatev2Traits(seedHex, params) };
}
