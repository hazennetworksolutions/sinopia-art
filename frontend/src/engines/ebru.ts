/**
 * LOCAL PREVIEW ONLY — a TypeScript port of the Ebru engine
 * (realms/p/<ns>/sinopia/art/ebru/v1, ebru.gno).
 *
 * Ebru is Turkish paper marbling, computed: paint drops are laid on a bath
 * and every drop pushes the boundaries already floating outwards while
 * keeping their area (P' = C + (P - C) * sqrt(1 + r^2 / |P - C|^2)); styluses
 * and combs then drag the paint. The pattern types are the real ebru styles
 * (Battal, Gelgit, Taraklı, Şal, Hatip, Bülbül Yuvası, Çiçekli), drawn
 * originally.
 *
 * Byte-identical with the Gno engine: the RNG is uint64 (BigInt), every other
 * value is a small integer (|v| < 2^53) and `div` is Go's truncating
 * division. Golden vectors in ebru.test.ts are asserted by ebru_test.gno too.
 */

const MASK = (1n << 64n) - 1n;

class Rng {
  private state: bigint;
  constructor(seed: string) {
    let h = 14695981039346656037n;
    for (const byte of new TextEncoder().encode(seed)) {
      h ^= BigInt(byte);
      h = (h * 1099511628211n) & MASK;
    }
    this.state = h === 0n ? 1099511628211n : h;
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
  between(a: number, b: number): number {
    return a + this.intn(b - a + 1);
  }
}

type Option = readonly [name: string, weight: number];

function pick(r: Rng, table: readonly Option[]): number {
  let x = r.intn(table.reduce((s, o) => s + o[1], 0));
  for (let i = 0; i < table.length; i++) {
    x -= table[i]![1];
    if (x < 0) return i;
  }
  return table.length - 1;
}

// --- trait tables (weights out of the table total) ---------------------------

const PATTERNS: readonly Option[] = [
  ["Battal", 24], ["Gelgit", 18], ["Taraklı", 15], ["Şal", 13], ["Hatip", 12], ["Bülbül Yuvası", 10], ["Çiçekli", 8],
];
const P_BATTAL = 0, P_GELGIT = 1, P_TARAKLI = 2, P_SAL = 3, P_HATIP = 4, P_BULBUL = 5, P_CICEKLI = 6;

/** Palettes: name, weight, five paints (in throwing order), the leaf paint index for Çiçekli. */
const PALETTE_SET: readonly (readonly [string, number, readonly string[], number])[] = [
  ["Lahore & Ochre", 20, ["#2f4f8f", "#a63a2a", "#d9a63a", "#f2ece0", "#4f7a4a"], 4],
  ["Spring", 16, ["#d98a9a", "#4f7a4a", "#e8c25a", "#f4efe4", "#8a6aa8"], 1],
  ["Night", 14, ["#1f2d55", "#c9a24a", "#7a2a3a", "#e8e2d4", "#3f6a7a"], 4],
  ["Earth", 14, ["#8a5a3a", "#c98a4a", "#3a4a3a", "#e9dcc4", "#a63a2a"], 2],
  ["Sea", 13, ["#2a6a8a", "#7ab0c0", "#e0d2a8", "#1f3a4a", "#c96a4a"], 3],
  ["Soot & Gold", 8, ["#2a2624", "#b8902f", "#f0e8d8", "#8a3a2a", "#5a5a5a"], 4],
  ["Sinopia", 5, ["#b5432c", "#2e4a3a", "#e3b35a", "#efe4cc", "#6a3a5a"], 1],
];
const PALETTES: readonly Option[] = PALETTE_SET.map((p) => [p[0], p[1]] as const);
const PAL_SOOT = 5, PAL_SINOPIA = 6;

const GROUND_SET: readonly (readonly [string, number, string])[] = [
  ["Cream", 40, "#efe6d2"], ["Celadon", 18, "#cfe0d6"], ["Rose", 16, "#f0d8d4"], ["Mustard", 14, "#d9b45a"],
  ["Indigo", 12, "#22305a"],
];
const GROUNDS: readonly Option[] = GROUND_SET.map((g) => [g[0], g[1]] as const);
const G_INDIGO = 4;

const STONES: readonly Option[] = [["Large", 30], ["Medium", 45], ["Small", 25]];
const FLOWS: readonly Option[] = [["Vertical", 60], ["Horizontal", 40]];
const FINISHES: readonly Option[] = [["Clean", 72], ["Zerefşan", 14], ["Neftli", 14]];
const F_ZEREFSAN = 1, F_NEFTLI = 2;
const FRAMES: readonly Option[] = [["Full Sheet", 72], ["Cetvel", 18], ["Kenar", 10]];
const FR_CETVEL = 1, FR_KENAR = 2;

const TIERS = ["Common", "Uncommon", "Rare", "Legendary", "Mythic"] as const;

export const EBRU_TRAIT_TYPES = ["Pattern", "Palette", "Ground", "Stones", "Flow", "Finish", "Frame", "Rarity"] as const;
export type EbruTraitType = (typeof EBRU_TRAIT_TYPES)[number];

/** ebru.gno ParamsSchema, byte for byte. */
export const EBRU_PARAMS_SCHEMA =
  `{"type":"object","properties":{` +
  `"pattern":{"type":"string","title":"Pattern","enum":["Seeded","Battal","Gelgit","Taraklı","Şal","Hatip",` +
  `"Bülbül Yuvası","Çiçekli"],"default":"Seeded"},` +
  `"palette":{"type":"string","title":"Palette","enum":["Seeded","Lahore & Ochre","Spring","Night","Earth","Sea",` +
  `"Soot & Gold","Sinopia"],"default":"Seeded"}}}`;

/** Canonical form of the defaults; renders exactly like "". */
export const EBRU_DEFAULT_PARAMS = `{"pattern":"Seeded","palette":"Seeded"}`;

export interface EbruConfig {
  pattern: number; // -1: seeded
  palette: number; // -1: seeded
}

function enumIndex(table: readonly Option[], v: string): number {
  if (v === "Seeded") return -1;
  const i = table.findIndex((o) => o[0] === v);
  return i < 0 ? -2 : i;
}

/** ebru.gno ParseParams: "" or the canonical JSON Studio sends, nothing else. */
export function parseEbruParams(params: string): EbruConfig | null {
  if (params === "") return { pattern: -1, palette: -1 };
  const m = /^\{"pattern":"([^"]*)","palette":"([^"]*)"\}$/.exec(params);
  if (!m) return null;
  const pattern = enumIndex(PATTERNS, m[1]!), palette = enumIndex(PALETTES, m[2]!);
  return pattern < -1 || palette < -1 ? null : { pattern, palette };
}

export function validateEbruParams(params: string): boolean {
  return parseEbruParams(params) !== null;
}

function config(params: string): EbruConfig {
  const cfg = parseEbruParams(params);
  if (!cfg) throw new Error(`ebru: params must be "" or {"pattern":<enum>,"palette":<enum>} without spaces`);
  return cfg;
}

interface Draw {
  pattern: number;
  palette: number;
  ground: number;
  stones: number;
  flow: number;
  finish: number;
  frame: number;
}

function derive(seed: string, cfg: EbruConfig): Draw {
  const r = new Rng(seed + "|traits");
  // Draw order is part of the contract: changing it changes every token.
  const d: Draw = {
    pattern: pick(r, PATTERNS),
    palette: pick(r, PALETTES),
    ground: pick(r, GROUNDS),
    stones: pick(r, STONES),
    flow: pick(r, FLOWS),
    finish: pick(r, FINISHES),
    frame: pick(r, FRAMES),
  };
  // Params override after the draws, so the stream never shifts.
  if (cfg.pattern >= 0) d.pattern = cfg.pattern;
  if (cfg.palette >= 0) d.palette = cfg.palette;
  return d;
}

/** Patterns with a comb or stylus pass along the flow axis. */
const combed = (p: number) => p === P_GELGIT || p === P_TARAKLI || p === P_SAL || p === P_BULBUL;

function rarity(d: Draw): number {
  let s = 0;
  if (d.pattern === P_BULBUL || d.pattern === P_CICEKLI) s += 3;
  else if (d.pattern === P_HATIP) s += 2;
  else if (d.pattern === P_SAL) s += 1;
  if (d.palette === PAL_SINOPIA) s += 3;
  else if (d.palette === PAL_SOOT) s += 2;
  if (d.ground === G_INDIGO) s += 1;
  if (d.finish !== 0) s += 1;
  if (d.frame === FR_KENAR) s += 3;
  else if (d.frame === FR_CETVEL) s += 1;
  if (s >= 8) return 4;
  if (s >= 6) return 3;
  if (s >= 4) return 2;
  if (s >= 2) return 1;
  return 0;
}

export type EbruTraits = Record<EbruTraitType, string>;

export function ebruTraits(seed: string, params = ""): EbruTraits {
  const d = derive(seed, config(params));
  return {
    Pattern: PATTERNS[d.pattern]![0],
    Palette: PALETTES[d.palette]![0],
    Ground: GROUNDS[d.ground]![0],
    Stones: STONES[d.stones]![0],
    Flow: combed(d.pattern) ? FLOWS[d.flow]![0] : "Still",
    Finish: FINISHES[d.finish]![0],
    Frame: FRAMES[d.frame]![0],
    Rarity: TIERS[rarity(d)]!,
  };
}

/** "Pattern=…;Palette=…;…;Rarity=…" in manifest order (the golden-vector form). */
export function ebruTraitString(seed: string, params = ""): string {
  const t = ebruTraits(seed, params);
  return EBRU_TRAIT_TYPES.map((k) => `${k}=${t[k]}`).join(";");
}

// --- integer helpers (Go semantics) --------------------------------------------

const div = (a: number, b: number) => Math.trunc(a / b);

/** floor(sqrt(n)) for 0 <= n < 2^46, bit by bit (the Gno code's loop). */
function isqrt(n: number): number {
  if (n <= 0) return 0;
  let res = 0, bit = 2 ** 44;
  while (bit > n) bit /= 4;
  while (bit !== 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = Math.floor(res / 2) + bit;
    } else {
      res = Math.floor(res / 2);
    }
    bit = bit >= 4 ? bit / 4 : 0;
  }
  return res;
}

/** 256-step sine table, Q10, from the quarter wave every Sinopia engine uses. */
const SIN: readonly number[] = (() => {
  const q = [
    0, 25, 50, 75, 100, 125, 150, 175, 200, 224, 249, 273, 297, 321, 345, 369, 392, 415, 438, 460, 483, 505, 526, 548,
    569, 590, 610, 630, 650, 669, 688, 706, 724, 742, 759, 775, 792, 807, 822, 837, 851, 865, 878, 891, 903, 915, 926,
    936, 946, 955, 964, 972, 980, 987, 993, 999, 1004, 1009, 1013, 1016, 1019, 1021, 1023, 1024, 1024,
  ];
  const t: number[] = [];
  for (let i = 0; i < 256; i++) {
    const j = i & 127;
    const v = j <= 64 ? q[j]! : q[128 - j]!;
    t.push(i >= 128 ? -v : v);
  }
  return t;
})();

/**
 * Drop factor table, Q12: FLUT[t] = sqrt(1024 / (t + 1/2)) for the bucket
 * t = floor(1024 * d^2 / (d^2 + r^2)), i.e. the stretch sqrt(1 + r^2/d^2)
 * at the bucket's middle. Exact isqrt below bucket 32 (points near the
 * drop's centre).
 */
const FLUT: readonly number[] = (() => {
  const t: number[] = [];
  for (let i = 0; i < 1024; i++) t.push(isqrt(div(2 ** 35, 2 * i + 1)));
  return t;
})();

// --- the bath ------------------------------------------------------------------

/** Sub-pixel scale of the simulation (coordinates are px * Q). */
const Q = 8;
const W = 600, H = 800;
/** Points this far outside the sheet (px) are pruned in runs. */
const M = 160;
/** Point budget (also bounds the SVG size). */
const CAP = 2800;

class Bath {
  xs: number[][] = [];
  ys: number[][] = [];
  cols: string[] = [];
  /** Per-polygon bounding boxes (a superset after drops; exact after bounds()). */
  x0: number[] = [];
  x1: number[] = [];
  y0: number[] = [];
  y1: number[] = [];
  fresh = true;
  total = 0;
  cap = CAP;
}

/** Recomputes every bounding box (after a pass that moved points without tracking them). */
function bounds(b: Bath): void {
  b.x0 = [];
  b.x1 = [];
  b.y0 = [];
  b.y1 = [];
  for (let p = 0; p < b.xs.length; p++) {
    const xs = b.xs[p]!, ys = b.ys[p]!;
    let x0 = xs[0]!, x1 = x0, y0 = ys[0]!, y1 = y0;
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i]!, y = ys[i]!;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    b.x0.push(x0);
    b.x1.push(x1);
    b.y0.push(y0);
    b.y1.push(y1);
  }
  b.fresh = true;
}

/**
 * A drop of radius r (px) at (cx, cy) pushes every boundary within 3r out
 * (the area-preserving stretch up to 1.5r, tapered to nothing at 3r so far
 * paint is left in place), refines the edges within 1.5r inside the point
 * budget, then floats a circle of n points.
 */
function drop(b: Bath, cxp: number, cyp: number, rp: number, col: string, n: number, rot: number): void {
  if (!b.fresh) bounds(b);
  const cx = cxp * Q, cy = cyp * Q, r = rp * Q, r2 = r * r, far = 3 * r, far2 = 9 * r2, near2 = div(9 * r2, 4);
  const lim = Math.max(6 * Q, div(r, 2));
  let total = b.total;
  for (let p = 0; p < b.xs.length; p++) {
    if (b.x1[p]! < cx - far || b.x0[p]! > cx + far || b.y1[p]! < cy - far || b.y0[p]! > cy + far) continue;
    const xs = b.xs[p]!, ys = b.ys[p]!, len = xs.length;
    const fx = xs[0]!, fy = ys[0]!;
    let x0 = b.x0[p]!, x1 = b.x1[p]!, y0 = b.y0[p]!, y1 = b.y1[p]!;
    let mids: number[] | null = null;
    for (let i = 0; i < len; i++) {
      const x = xs[i]!, y = ys[i]!, dx = x - cx, dy = y - cy, d2 = dx * dx + dy * dy;
      if (d2 >= far2 || d2 === 0) continue;
      const t = div(d2 * 1024, d2 + r2);
      if (t < 709 && total < b.cap) {
        let ex = fx - x, ey = fy - y;
        if (i + 1 < len) {
          ex = xs[i + 1]! - x;
          ey = ys[i + 1]! - y;
        }
        if ((ex < 0 ? -ex : ex) + (ey < 0 ? -ey : ey) > lim) {
          if (mids === null) mids = [];
          const m = push(x + div(ex, 2), y + div(ey, 2), cx, cy, r2);
          mids.push(i, m[0], m[1]);
          if (m[0] < x0) x0 = m[0];
          if (m[0] > x1) x1 = m[0];
          if (m[1] < y0) y0 = m[1];
          if (m[1] > y1) y1 = m[1];
          total++;
        }
      }
      let nx: number, ny: number;
      if (t < 32) {
        const s = isqrt(d2 + r2), q = isqrt(d2);
        nx = cx + div(dx * s, q);
        ny = cy + div(dy * s, q);
      } else {
        let f = FLUT[t]! - 4096;
        if (d2 > near2) f = div(f * (far2 - d2), far2 - near2);
        nx = x + div(dx * f, 4096);
        ny = y + div(dy * f, 4096);
      }
      xs[i] = nx;
      ys[i] = ny;
      if (nx < x0) x0 = nx;
      if (nx > x1) x1 = nx;
      if (ny < y0) y0 = ny;
      if (ny > y1) y1 = ny;
    }
    if (mids !== null) {
      const nx: number[] = [], ny: number[] = [];
      let k = 0;
      for (let i = 0; i < len; i++) {
        nx.push(xs[i]!);
        ny.push(ys[i]!);
        if (k < mids.length && mids[k] === i) {
          nx.push(mids[k + 1]!);
          ny.push(mids[k + 2]!);
          k += 3;
        }
      }
      b.xs[p] = nx;
      b.ys[p] = ny;
    }
    b.x0[p] = x0;
    b.x1[p] = x1;
    b.y0[p] = y0;
    b.y1[p] = y1;
  }
  const xs: number[] = [], ys: number[] = [];
  for (let k = 0; k < n; k++) {
    const a = (rot + div(k * 256, n)) & 255;
    xs.push(cx + div(r * SIN[(a + 64) & 255]!, 1024));
    ys.push(cy + div(r * SIN[a]!, 1024));
  }
  b.xs.push(xs);
  b.ys.push(ys);
  b.cols.push(col);
  b.x0.push(cx - r);
  b.x1.push(cx + r);
  b.y0.push(cy - r);
  b.y1.push(cy + r);
  b.total = total + n;
}

/** One point pushed by a drop (the refinement midpoints), as in drop(). */
function push(x: number, y: number, cx: number, cy: number, r2: number): [number, number] {
  const dx = x - cx, dy = y - cy, d2 = dx * dx + dy * dy;
  if (d2 >= 9 * r2 || d2 === 0) return [x, y];
  const t = div(d2 * 1024, d2 + r2);
  if (t < 32) {
    const s = isqrt(d2 + r2), q = isqrt(d2);
    return [cx + div(dx * s, q), cy + div(dy * s, q)];
  }
  let f = FLUT[t]! - 4096;
  const near2 = div(9 * r2, 4);
  if (d2 > near2) f = div(f * (9 * r2 - d2), 9 * r2 - near2);
  return [x + div(dx * f, 4096), y + div(dy * f, 4096)];
}

function zone(x: number, y: number): number {
  if (x < -M * Q) return 1;
  if (x > (W + M) * Q) return 2;
  if (y < -M * Q) return 3;
  if (y > (H + M) * Q) return 4;
  return 0;
}

/**
 * Prunes the inside of every run of points beyond one edge of the margin
 * (exact for what the sheet shows: no later operation brings them back) and
 * halves the edges longer than maxLen px that touch the margin box, within
 * the point budget. Polygons left with fewer than 3 points are dropped.
 */
function resample(b: Bath, maxLen: number): void {
  const m = maxLen * Q;
  const oxs: number[][] = [], oys: number[][] = [], ocols: string[] = [];
  let total = b.total;
  for (let p = 0; p < b.xs.length; p++) {
    const xs = b.xs[p]!, ys = b.ys[p]!, len = xs.length;
    const zs: number[] = [];
    for (let i = 0; i < len; i++) zs.push(zone(xs[i]!, ys[i]!));
    const nx: number[] = [], ny: number[] = [];
    for (let i = 0; i < len; i++) {
      const z = zs[i]!, j = i + 1 < len ? i + 1 : 0;
      if (z !== 0 && zs[i > 0 ? i - 1 : len - 1] === z && zs[j] === z) {
        total--;
        continue;
      }
      nx.push(xs[i]!);
      ny.push(ys[i]!);
      if (total < b.cap && (z === 0 || zs[j] === 0)) {
        const ex = xs[j]! - xs[i]!, ey = ys[j]! - ys[i]!;
        if ((ex < 0 ? -ex : ex) + (ey < 0 ? -ey : ey) > m) {
          nx.push(xs[i]! + div(ex, 2));
          ny.push(ys[i]! + div(ey, 2));
          total++;
        }
      }
    }
    if (nx.length < 3) {
      total -= nx.length;
      continue;
    }
    oxs.push(nx);
    oys.push(ny);
    ocols.push(b.cols[p]!);
  }
  b.xs = oxs;
  b.ys = oys;
  b.cols = ocols;
  b.total = total;
  b.fresh = false;
}

/**
 * A comb table: the summed drag of tines at pos (px along the cross axis),
 * each moving the paint by z px with fall-off lam px, tapered to 0 at R px.
 * Index = px + M; values in Q units.
 */
function combTable(size: number, pos: readonly number[], dirs: readonly number[], z: number, lam: number, rr: number): number[] {
  const t = new Array<number>(size + 2 * M).fill(0);
  for (let k = 0; k < pos.length; k++) {
    for (let d = -rr; d <= rr; d++) {
      const idx = pos[k]! + d + M;
      if (idx < 0 || idx >= t.length) continue;
      const ad = d < 0 ? -d : d;
      t[idx]! += dirs[k]! * div(z * Q * lam * (rr - ad), (ad + lam) * rr);
    }
  }
  return t;
}

/** Applies a comb table: horizontal = false moves y by T[x] (vertical tines), true moves x by T[y]. */
function comb(b: Bath, t: readonly number[], horizontal: boolean, wave: readonly number[] | null): void {
  b.fresh = false;
  const top = t.length - 1;
  for (let p = 0; p < b.xs.length; p++) {
    const xs = b.xs[p]!, ys = b.ys[p]!;
    const along = horizontal ? ys : xs, moved = horizontal ? xs : ys;
    for (let i = 0; i < xs.length; i++) {
      let a = along[i]!;
      if (wave !== null) {
        let w = div(moved[i]!, Q) + M;
        if (w < 0) w = 0;
        else if (w >= wave.length) w = wave.length - 1;
        a -= wave[w]!;
      }
      let idx = div(a, Q) + M;
      if (idx < 0) idx = 0;
      else if (idx > top) idx = top;
      moved[i]! += t[idx]!;
    }
  }
}

/**
 * Stylus stroke along the y axis (or x when horizontal) at cross position c,
 * from a to b (px): points near the line move by z px towards b, fading with
 * the distance (fall-off lam, cut at 6 lam) and at both ends.
 */
function stroke(bth: Bath, c: number, a: number, b: number, z: number, lam: number, horizontal: boolean): void {
  bth.fresh = false;
  const dir = b >= a ? 1 : -1;
  const lo = (dir > 0 ? a : b) * Q, hi = (dir > 0 ? b : a) * Q;
  const cq = c * Q, lamQ = lam * Q, rq = 6 * lamQ, zq = z * Q;
  const ramp = Math.max(3 * lamQ, zq + lamQ);
  for (let p = 0; p < bth.xs.length; p++) {
    const xs = bth.xs[p]!, ys = bth.ys[p]!;
    const across = horizontal ? ys : xs, along = horizontal ? xs : ys;
    for (let i = 0; i < xs.length; i++) {
      let d = across[i]! - cq;
      if (d < 0) d = -d;
      if (d >= rq) continue;
      const v = along[i]!;
      if (v <= lo - ramp || v >= hi + ramp) continue;
      let w = 256;
      if (v < lo) w = div((v - lo + ramp) * 256, ramp);
      else if (v > hi) w = div((hi + ramp - v) * 256, ramp);
      along[i]! += dir * div(div(zq * lamQ * (rq - d), (d + lamQ) * rq) * w, 256);
    }
  }
}

/** Bülbül yuvası: a grid of stylus spirals; each turns the paint by turns*(1-d^2/R^2)^2 (256 = one turn). */
function nests(b: Bath, n: Nests, turns: readonly number[]): void {
  b.fresh = false;
  for (let p = 0; p < b.xs.length; p++) {
    const xs = b.xs[p]!, ys = b.ys[p]!;
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i]!, y = ys[i]!, k = discAt(n, x, y);
      if (k < 0) continue;
      const kx = n.cx[k]! * Q, ky = n.cy[k]! * Q, dx = x - kx, dy = y - ky;
      const u = div((n.r2 - dx * dx - dy * dy) * 256, n.r2);
      const a = div(turns[k]! * u * u, 65536) & 255;
      const c = SIN[(a + 64) & 255]!, s = SIN[a]!;
      xs[i] = kx + div(dx * c - dy * s, 1024);
      ys[i] = ky + div(dx * s + dy * c, 1024);
    }
  }
}

/** Nest grid: centres (px), columns, cell size (px), squared radius (Q units). */
interface Nests {
  cx: readonly number[];
  cy: readonly number[];
  cols: number;
  cw: number;
  ch: number;
  r2: number;
}

/** The nest whose disc holds (x, y) (Q units), or -1. Every disc lies inside its grid cell. */
function discAt(n: Nests, x: number, y: number): number {
  if (x < 0 || y < 0) return -1;
  const ci = div(x, n.cw * Q), k = div(y, n.ch * Q) * n.cols + ci;
  if (ci >= n.cols || k >= n.cx.length) return -1;
  const dx = x - n.cx[k]! * Q, dy = y - n.cy[k]! * Q;
  return dx * dx + dy * dy < n.r2 ? k : -1;
}

/**
 * Splits the edges inside the nests' discs before they turn. A first pass
 * measures them, so the piece length (at least minLen px) spreads the
 * remaining point budget evenly over every disc.
 */
function refineDiscs(b: Bath, n: Nests, minLen: number): void {
  b.fresh = false;
  let sum = 0;
  for (let p = 0; p < b.xs.length; p++) {
    const xs = b.xs[p]!, ys = b.ys[p]!, len = xs.length;
    for (let i = 0; i < len; i++) {
      const j = i + 1 < len ? i + 1 : 0;
      const ex = xs[j]! - xs[i]!, ey = ys[j]! - ys[i]!;
      if (discAt(n, xs[i]! + div(ex, 2), ys[i]! + div(ey, 2)) >= 0) sum += (ex < 0 ? -ex : ex) + (ey < 0 ? -ey : ey);
    }
  }
  const budget = b.cap - b.total;
  if (budget <= 0) return;
  const m = Math.max(minLen * Q, div(sum, budget) + 1);
  let total = b.total;
  for (let p = 0; p < b.xs.length; p++) {
    const xs = b.xs[p]!, ys = b.ys[p]!, len = xs.length;
    const nx: number[] = [], ny: number[] = [];
    for (let i = 0; i < len; i++) {
      const j = i + 1 < len ? i + 1 : 0;
      const x = xs[i]!, y = ys[i]!;
      nx.push(x);
      ny.push(y);
      const ex = xs[j]! - x, ey = ys[j]! - y;
      const l = (ex < 0 ? -ex : ex) + (ey < 0 ? -ey : ey);
      if (l <= m || discAt(n, x + div(ex, 2), y + div(ey, 2)) < 0) continue;
      const pieces = div(l, m) + 1;
      for (let q = 1; q < pieces && total < b.cap; q++) {
        nx.push(x + div(ex * q, pieces));
        ny.push(y + div(ey * q, pieces));
        total++;
      }
    }
    b.xs[p] = nx;
    b.ys[p] = ny;
  }
  b.total = total;
}

// --- composition ----------------------------------------------------------------

const STONE_R: readonly (readonly [number, number, number])[] = [
  // radius lo, hi, count of the first layer
  [110, 150, 14], [84, 118, 20], [60, 90, 24],
];

interface Painter {
  R: Rng;
  pal: readonly string[];
  ci: number;
}

const nextCol = (pt: Painter) => pt.pal[pt.ci++ % 5]!;

/** The stone layer: big drops then smaller ones in between (battal). */
function stones(b: Bath, pt: Painter, size: number, light: boolean): void {
  const R = pt.R, sr = STONE_R[size]!;
  const n1 = light ? div(sr[2] * 2, 3) : sr[2];
  for (let k = 0; k < n1; k++) {
    const r = R.between(sr[0], sr[1]);
    drop(b, R.between(0, W), R.between(0, H), r, nextCol(pt), div(r, 4), R.intn(256));
  }
  resample(b, 12);
  const n2 = div(n1, 2);
  for (let k = 0; k < n2; k++) {
    const r = R.between(div(sr[0], 2), div(sr[1], 2));
    drop(b, R.between(10, W - 10), R.between(10, H - 10), r, nextCol(pt), div(r, 3), R.intn(256));
  }
  resample(b, 12);
}

/** Gelgit: a stylus drawn back and forth along lines sp px apart, in two half strokes; more = a comb follows. */
function gelgit(b: Bath, R: Rng, horizontal: boolean, sp: number, z: number, more: boolean): void {
  const size = horizontal ? H : W;
  const pos: number[] = [], dirs: number[] = [];
  let dir = R.intn(2) === 1 ? 1 : -1;
  for (let x = R.between(4, sp); x < size; x += sp) {
    pos.push(x);
    dirs.push(dir);
    dir = -dir;
  }
  const t = combTable(size, pos, dirs, div(z, 2), 12, 3 * sp);
  comb(b, t, horizontal, null);
  resample(b, 10);
  comb(b, t, horizontal, null);
  if (more) resample(b, 12); // only when another comb follows
}

function render(seed: string, d: Draw): string {
  const R = new Rng(seed + "|art"); // separate stream: trait draws never shift the art
  const pal = PALETTE_SET[d.palette]![2];
  const ground = GROUND_SET[d.ground]![2];
  const pt: Painter = { R, pal, ci: R.intn(5) };
  const b = new Bath();
  const hz = d.flow === 1;

  switch (d.pattern) {
    case P_BATTAL: {
      stones(b, pt, d.stones, false);
      const n3 = R.between(5, 8);
      for (let k = 0; k < n3; k++) {
        drop(b, R.between(10, W - 10), R.between(10, H - 10), R.between(14, 26), nextCol(pt), 20, R.intn(256));
      }
      break;
    }
    case P_GELGIT:
      stones(b, pt, d.stones, false);
      gelgit(b, R, hz, R.between(34, 46), R.between(110, 150), false);
      break;
    case P_TARAKLI: {
      stones(b, pt, d.stones, false);
      gelgit(b, R, hz, R.between(40, 52), R.between(100, 130), true);
      const size = hz ? W : H, sp = R.between(22, 28);
      const pos: number[] = [], dirs: number[] = [];
      for (let y = R.between(2, sp); y < size; y += sp) {
        pos.push(y);
        dirs.push(1);
      }
      comb(b, combTable(size, pos, dirs, 18, 7, 2 * sp), !hz, null);
      break;
    }
    case P_SAL: {
      stones(b, pt, d.stones, false);
      gelgit(b, R, hz, R.between(40, 52), R.between(100, 130), true);
      const size = hz ? W : H, sp = R.between(44, 56), amp = R.between(16, 26), per = R.between(70, 110);
      const pos: number[] = [], dirs: number[] = [];
      for (let y = R.between(2, sp); y < size; y += sp) {
        pos.push(y);
        dirs.push(1);
      }
      const other = (hz ? H : W) + 2 * M;
      const wave: number[] = [];
      for (let i = 0; i < other; i++) wave.push(div(amp * Q * SIN[div((i - M) * 256, per) & 255]!, 1024));
      comb(b, combTable(size, pos, dirs, 30, 16, 2 * sp), !hz, wave);
      break;
    }
    case P_HATIP: {
      stones(b, pt, d.stones, true);
      const cols = R.between(2, 3), rows = 3;
      const cx: number[] = [], cy: number[] = [], rr: number[] = [];
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const x = div(W * (2 * i + 1), 2 * cols) + R.between(-12, 12), y = div(H * (2 * j + 1), 2 * rows) + R.between(-12, 12);
          const r = R.between(34, 48);
          cx.push(x);
          cy.push(y);
          rr.push(r);
          for (let k = 0; k < 4; k++) drop(b, x, y, div(r * (4 - k), 4), nextCol(pt), 36 - 6 * k, R.intn(256));
        }
      }
      resample(b, 10);
      const down = R.intn(2) === 1;
      for (let k = 0; k < cx.length; k++) {
        const r = rr[k]!;
        if (down) stroke(b, cx[k]!, cy[k]! - div(r * 3, 2), cy[k]! + div(r * 3, 2), div(r * 4, 5), div(r, 7), false);
        else stroke(b, cx[k]!, cy[k]! + div(r * 3, 2), cy[k]! - div(r * 3, 2), div(r * 4, 5), div(r, 7), false);
      }
      break;
    }
    case P_BULBUL: {
      b.cap = CAP - 1400; // the nests need points of their own
      stones(b, pt, d.stones, false);
      gelgit(b, R, hz, R.between(36, 46), R.between(90, 120), false);
      b.cap = CAP;
      const cols = 3, rows = 4, cw = div(W, cols), ch = div(H, rows), rad = div(Math.min(cw, ch) * 7, 20);
      const cx: number[] = [], cy: number[] = [], turns: number[] = [];
      const spin = R.intn(2) === 1 ? 1 : -1;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          cx.push(i * cw + div(cw, 2) + R.between(-6, 6));
          cy.push(j * ch + div(ch, 2) + R.between(-6, 6));
          turns.push(spin * R.between(150, 230));
        }
      }
      const nest: Nests = { cx, cy, cols, cw, ch, r2: rad * rad * Q * Q };
      refineDiscs(b, nest, 3);
      nests(b, nest, turns);
      break;
    }
    case P_CICEKLI: {
      stones(b, pt, d.stones, true);
      const leaf = pal[PALETTE_SET[d.palette]![3]]!;
      const n = R.between(3, 4);
      const fx: number[] = [], fy: number[] = [], fr: number[] = [];
      for (let k = 0; k < n; k++) {
        const x = div(W * (2 * k + 1), 2 * n) + R.between(-10, 10), y = R.between(250, 430) + (k % 2) * 90;
        const r = R.between(40, 52);
        fx.push(x);
        fy.push(y);
        fr.push(r);
        // stem and leaves first: the cup floats on top of them
        drop(b, x, y + div(r * 5, 3), div(r, 4), leaf, 16, 0);
        drop(b, x - div(r * 3, 4), y + div(r * 5, 2), div(r, 3), leaf, 20, 0);
        drop(b, x + div(r * 3, 4), y + div(r * 5, 2), div(r, 3), leaf, 20, 0);
        const petal = nextCol(pt);
        drop(b, x, y, r, petal, 40, 0);
        drop(b, x, y + div(r, 6), div(r * 3, 5), nextCol(pt), 32, 0);
        drop(b, x, y + div(r, 4), div(r, 4), petal, 20, 0);
      }
      resample(b, 8);
      for (let k = 0; k < n; k++) {
        const x = fx[k]!, y = fy[k]!, r = fr[k]!;
        // three petal tips: the stylus pulled up through the cup
        stroke(b, x - div(r * 2, 5), y + div(r, 3), y - div(r * 3, 2), div(r * 3, 5), div(r, 8), false);
        stroke(b, x + div(r * 2, 5), y + div(r, 3), y - div(r * 3, 2), div(r * 3, 5), div(r, 8), false);
        stroke(b, x, y, y - div(r * 7, 4), div(r * 4, 5), div(r, 8), false);
        // stem pulled down, leaves pulled up and out
        stroke(b, x, y + div(r * 3, 2), y + div(r * 9, 2), div(r * 5, 2), div(r, 10), false);
        stroke(b, x - div(r * 3, 4), y + div(r * 3, 1), y + div(r * 3, 2), div(r * 3, 2), div(r, 8), false);
        stroke(b, x + div(r * 3, 4), y + div(r * 3, 1), y + div(r * 3, 2), div(r * 3, 2), div(r, 8), false);
      }
      break;
    }
  }
  return svgOf(b, R, d, ground);
}

// --- output -----------------------------------------------------------------------

/** The path of one polygon: rounded to px, runs beyond the margin pruned, steps under 2 px merged. */
function pathOf(xs: readonly number[], ys: readonly number[]): string {
  const len = xs.length;
  const zs: number[] = [];
  let inside = false;
  for (let i = 0; i < len; i++) {
    const z = zone(xs[i]!, ys[i]!);
    zs.push(z);
    if (z === 0) inside = true;
  }
  if (!inside) {
    // a polygon fully beyond the margin is drawn only when it may cover the sheet
    let x0 = xs[0]!, x1 = x0, y0 = ys[0]!, y1 = y0;
    for (let i = 1; i < len; i++) {
      if (xs[i]! < x0) x0 = xs[i]!;
      if (xs[i]! > x1) x1 = xs[i]!;
      if (ys[i]! < y0) y0 = ys[i]!;
      if (ys[i]! > y1) y1 = ys[i]!;
    }
    if (x1 < 0 || x0 > W * Q || y1 < 0 || y0 > H * Q) return "";
  }
  let d = "", px = 0, py = 0, cnt = 0;
  for (let i = 0; i < len; i++) {
    const z = zs[i]!;
    if (z !== 0 && zs[i > 0 ? i - 1 : len - 1] === z && zs[i + 1 < len ? i + 1 : 0] === z) continue;
    const x = div(xs[i]! + (xs[i]! < 0 ? -4 : 4), Q), y = div(ys[i]! + (ys[i]! < 0 ? -4 : 4), Q);
    if (cnt === 0) {
      d = "M" + x + " " + y + "l";
      px = x;
      py = y;
      cnt = 1;
      continue;
    }
    const dx = x - px, dy = y - py;
    if ((dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy) < 2) continue;
    if (cnt > 1 && dx >= 0) d += " ";
    d += String(dx);
    if (dy >= 0) d += " ";
    d += String(dy);
    px = x;
    py = y;
    cnt++;
  }
  return cnt < 3 ? "" : d + "z";
}

function svgOf(b: Bath, R: Rng, d: Draw, ground: string): string {
  const s1 = R.between(1, 900), s2 = R.between(1, 900);
  let body = "";
  for (let p = 0; p < b.xs.length; p++) {
    const path = pathOf(b.xs[p]!, b.ys[p]!);
    if (path !== "") body += `<path fill="${b.cols[p]}" d="${path}"/>`;
  }
  let defs =
    `<filter id="o" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".02" numOctaves="2" seed="${s1}"/>` +
    `<feDisplacementMap in="SourceGraphic" scale="5" xChannelSelector="R" yChannelSelector="G"/></filter>` +
    `<filter id="p" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="2" seed="${s2}"/>` +
    `<feColorMatrix values="0 0 0 0 .3 0 0 0 0 .25 0 0 0 0 .2 0 0 0 -1.6 .78"/></filter>`;
  let paint = `<g filter="url(#o)" stroke="#1a1410" stroke-opacity=".14" stroke-width="1.2">${body}</g>`;
  if (d.finish === F_NEFTLI) {
    // turpentine: the paint breaks into small cells that show the bath
    defs +=
      `<filter id="n" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="1" seed="${R.between(1, 900)}"/>` +
      `<feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 12 0 0 0 -3.3"/><feComposite in="SourceGraphic" operator="in"/></filter>`;
    paint = `<g filter="url(#n)">${paint}</g>`;
  }
  let over = "";
  if (d.finish === F_ZEREFSAN) {
    // gold dust shaken over the sheet
    const a = R.between(0, 89), c = R.between(0, 89);
    defs +=
      `<pattern id="z" width="37" height="41" patternUnits="userSpaceOnUse" patternTransform="rotate(${a})">` +
      `<circle cx="5" cy="9" r="1.3"/><circle cx="23" cy="4" r=".8"/><circle cx="17" cy="27" r="1.6"/><circle cx="31" cy="33" r=".9"/></pattern>` +
      `<pattern id="y" width="53" height="47" patternUnits="userSpaceOnUse" patternTransform="rotate(${c})">` +
      `<circle cx="11" cy="20" r="1.1"/><circle cx="40" cy="12" r="1.8"/><circle cx="29" cy="41" r=".7"/></pattern>`;
    over = `<g fill="#c9a24a" opacity=".85"><rect width="600" height="800" fill="url(#z)"/><rect width="600" height="800" fill="url(#y)"/></g>`;
  }
  let frame = "";
  if (d.frame === FR_CETVEL) {
    frame = `<g fill="none" stroke="#c9a24a"><rect x="16" y="16" width="568" height="768" stroke-width="3"/>` +
      `<rect x="23" y="23" width="554" height="754" stroke-width="1"/></g>`;
  } else if (d.frame === FR_KENAR) {
    // the sheet as the margin (kenar) of a calligraphy panel: a plain field ruled in gold, with gilt corner pieces
    defs += `<path id="k" d="M0 0h58q-30 26-58 58z" fill="#c9a24a"/>`;
    frame = `<rect x="120" y="160" width="360" height="480" fill="#f4ecda"/>` +
      `<use href="#k" transform="translate(128 168)"/><use href="#k" transform="translate(472 168) scale(-1 1)"/>` +
      `<use href="#k" transform="translate(128 632) scale(1 -1)"/><use href="#k" transform="translate(472 632) scale(-1 -1)"/>` +
      `<g fill="none" stroke="#c9a24a"><rect x="120" y="160" width="360" height="480" stroke-width="4"/>` +
      `<rect x="128" y="168" width="344" height="464" stroke-width="1"/>` +
      `<rect x="112" y="152" width="376" height="496" stroke="#1a1410" stroke-opacity=".5" stroke-width="1"/></g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800"><defs>${defs}</defs>` +
    `<rect width="600" height="800" fill="${ground}"/>${paint}${over}` +
    `<rect width="600" height="800" filter="url(#p)" opacity=".35"/>${frame}</svg>`;
}

export function ebruSvg(seed: string, params = ""): string {
  return render(seed, derive(seed, config(params)));
}


export interface EbruTrait {
  trait_type: EbruTraitType;
  value: string;
}

export function ebruTraitList(seed: string, params = ""): EbruTrait[] {
  const t = ebruTraits(seed, params);
  return EBRU_TRAIT_TYPES.map((k) => ({ trait_type: k, value: t[k] }));
}

/** Same output as the chain: Render(Input{Seed, Params}) and Traits(...). */
export function renderEbru(seedHex: string, params = ""): { svg: string; traits: EbruTrait[] } {
  return { svg: ebruSvg(seedHex, params), traits: ebruTraitList(seedHex, params) };
}
