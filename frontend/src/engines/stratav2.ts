/**
 * LOCAL PREVIEW ONLY — a TypeScript port of the Strata v2 "Derin Zaman" engine
 * (realms/p/<ns>/sinopia/art/strata/v2, strata.gno).
 *
 * Byte-identical with the Gno engine: the RNG is uint64 (BigInt, FNV-1a +
 * splitmix64 as in Strata v1), every other value is a small integer. Go's `/`
 * truncates toward zero, so every division here goes through `div`
 * (Math.trunc); the sine table and `isin` are the v1 engine's. Golden vectors
 * in stratav2.test.ts are asserted unchanged by the Gno test
 * (strata_test.gno TestGoldenVectors).
 *
 * Unlike Strata v1 the art reads Input.TokenID: the column's title is
 * "Section <token number>". Studio renders use TokenID "0".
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
  /** [0, n); one draw whenever n > 0. */
  intn(n: number): number {
    return n <= 0 ? 0 : Number(this.next() % BigInt(n));
  }
  /** [a, b] */
  between(a: number, b: number): number {
    return a + this.intn(b - a + 1);
  }
}

type Option = readonly [name: string, weight: number, score: number];

function pick(r: Rng, table: readonly Option[]): number {
  let x = r.intn(table.reduce((s, o) => s + o[1], 0));
  for (let i = 0; i < table.length; i++) {
    x -= table[i]![1];
    if (x < 0) return i;
  }
  return table.length - 1;
}

// --- tables (strata.gno) ------------------------------------------------------------

const ERAS: readonly Option[] = [
  ["Red Beds", 22, 0], ["Chalk Sea", 18, 0], ["Volcanic Arc", 14, 0], ["Coal Age", 14, 0],
  ["Desert Dunes", 14, 0], ["Ice Age", 10, 1], ["Lapis Vein", 6, 4],
];
const E_VOLCANIC = 2, E_DESERT = 4, E_LAPIS = 6;
/** sky gradient top, bottom */
const ERA_SKY: readonly (readonly [string, string])[] = [
  ["#e9dcc4", "#f4ecdc"], ["#dfe6e4", "#f2f2ea"], ["#d8d2d6", "#eeeae6"], ["#d6dccd", "#ecefe4"],
  ["#f0d9b0", "#f8eedc"], ["#d6e2ea", "#eef3f5"], ["#d9dbe6", "#f0eff2"],
];
/** rock colours in LITHS order */
const ERA_ROCK: readonly (readonly string[])[] = [
  ["#c0643f", "#7a3426", "#d9b38c", "#a8553a", "#b98a6a", "#9a6b5a", "#3a2620", "#e8d6c0"],
  ["#d8c49a", "#8a8a7a", "#ece4cc", "#b8a684", "#cfc7a8", "#a7a294", "#33302a", "#f4efe2"],
  ["#8d7a76", "#4a3f48", "#b8aca8", "#6e5a5a", "#9a8c8c", "#b5a3b8", "#211d22", "#d9d0d4"],
  ["#b0a080", "#4c4a44", "#c4bca4", "#8a7c64", "#9c967e", "#8c8678", "#1b1a18", "#e2ddcc"],
  ["#dd9a55", "#9c5a36", "#e8cfa0", "#c07a45", "#d2a074", "#b88a6a", "#4a3022", "#f3e6cc"],
  ["#a9b2b0", "#5f6a72", "#d2d8d6", "#87908e", "#b4bcbc", "#9aa0a8", "#262b30", "#eef2f2"],
  ["#4a5a8a", "#1f2747", "#8a93b8", "#3a4670", "#6a73a0", "#5a5f86", "#141726", "#c9cde0"],
];
const LITHS: readonly Option[] = [
  ["Sandstone", 26, 0], ["Shale", 22, 0], ["Limestone", 20, 0], ["Conglomerate", 9, 0],
  ["Marl", 10, 0], ["Tuff", 6, 0], ["Coal", 4, 0], ["Evaporite", 3, 0],
];
const SANDSTONE = 0, SHALE = 1, LIMESTONE = 2, COAL = 6;
/** column width per rock: resistant rocks stand out (a weathering profile) */
const LITH_W = [26, 16, 30, 28, 20, 22, 12, 18];
const LITH_ID = "kslcmtoe";
const LITH_PAT = [
  `<pattern id="k" width="14" height="10" patternUnits="userSpaceOnUse"><path d="M2 3h1M9 2h1M5 7h1M12 8h1" stroke="#000" stroke-opacity=".28" stroke-width="1.6" stroke-linecap="round"/></pattern>`,
  `<pattern id="s" width="22" height="6" patternUnits="userSpaceOnUse"><path d="M1 2h9M13 5h7" stroke="#000" stroke-opacity=".2"/></pattern>`,
  `<pattern id="l" width="28" height="14" patternUnits="userSpaceOnUse"><path d="M0 .5h28M0 7.5h28M7 0v7M21 7v7" stroke="#000" stroke-opacity=".16"/></pattern>`,
  `<pattern id="c" width="24" height="18" patternUnits="userSpaceOnUse"><ellipse cx="6" cy="5" rx="4" ry="3" fill="#fff" fill-opacity=".22" stroke="#000" stroke-opacity=".25"/><ellipse cx="17" cy="12" rx="5" ry="3.4" fill="#000" fill-opacity=".1" stroke="#000" stroke-opacity=".25"/><circle cx="20" cy="3" r="1.6" fill="#000" fill-opacity=".25"/></pattern>`,
  `<pattern id="m" width="16" height="8" patternUnits="userSpaceOnUse"><path d="M0 4h5M8 4h5" stroke="#000" stroke-opacity=".13"/><circle cx="12" cy="1.5" r=".9" fill="#000" fill-opacity=".2"/></pattern>`,
  `<pattern id="t" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M2 2l2 1M8 7l1 2M4 9l2-1" stroke="#fff" stroke-opacity=".35"/><circle cx="10" cy="3" r="1" fill="#000" fill-opacity=".25"/></pattern>`,
  `<pattern id="o" width="10" height="4" patternUnits="userSpaceOnUse"><path d="M0 1h10" stroke="#fff" stroke-opacity=".08"/></pattern>`,
  `<pattern id="e" width="18" height="14" patternUnits="userSpaceOnUse"><path d="M4 4l3 3 3-3-3-3zM11 10l3 3 3-3-3-3z" fill="none" stroke="#000" stroke-opacity=".15"/></pattern>`,
];
const FOLDINGS: readonly Option[] = [["Flat", 22, 0], ["Gentle", 34, 0], ["Folded", 30, 0], ["Contorted", 14, 1]];
const FOLD_AMP = [0, 18, 42, 70];
const FAULTS: readonly Option[] = [["0", 30, 0], ["1", 44, 0], ["2", 26, 1]];
const INTRUSIONS: readonly Option[] = [["None", 46, 0], ["Dike", 24, 0], ["Sill", 16, 0], ["Dike & Sill", 10, 1], ["Vein Swarm", 4, 3]];
const I_DIKE = 1, I_SILL = 2, I_BOTH = 3, I_SWARM = 4;
const FOSSILS: readonly Option[] = [
  ["None", 34, 0], ["Ammonite", 20, 0], ["Fish", 14, 0], ["Leaf", 14, 0], ["Sea Urchin", 12, 0], ["Fossil Bed", 6, 2],
];
const F_BED = 5;
const FOSSIL_SYM = [
  `<symbol id="fa" viewBox="-12 -12 24 24"><path d="M0 0a2 2 0 0 1 4 0a4 4 0 0 1-8 0a6 6 0 0 1 12 0a8 8 0 0 1-16 0a10 10 0 0 1 20 0M7 0h5M-5 1l-5 2M2-6l1-4M-1 7l-1 4" fill="none" stroke="currentColor" stroke-width="1.8"/></symbol>`,
  `<symbol id="fb" viewBox="-14 -7 28 14"><path d="M-12 0q10-9 21 0q-11 9-21 0zM9 0l4-4v8zM-9 0h18M-6-3l2 6M-2-4l2 8M2-4l2 8M6-3l1 6" fill="none" stroke="currentColor" stroke-width="1.2"/></symbol>`,
  `<symbol id="fy" viewBox="-8 -14 16 28"><path d="M0-12q8 8 0 22q-8-14 0-22zM0-10v24M0-4l4-3M0 1l4-3M0-4l-4-3M0 1l-4-3" fill="none" stroke="currentColor" stroke-width="1.2"/></symbol>`,
  `<symbol id="fd" viewBox="-10 -10 20 20"><circle r="8" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M0-6v12M-6 0h12M-4-4l8 8M4-4l-8 8" stroke="currentColor" stroke-dasharray="1 2"/></symbol>`,
];
const FOSSIL_ID = ["fa", "fb", "fy", "fd"];
const EVENTS: readonly Option[] = [
  ["None", 64, 0], ["Aquifer", 9, 3], ["Karst Cave", 9, 3], ["Oil Trap", 6, 3], ["Gold Vein", 6, 3], ["Impact Boundary", 6, 3],
];
const EV_AQUIFER = 1, EV_KARST = 2, EV_OIL = 3, EV_GOLD = 4, EV_IMPACT = 5;
const SURFACES: readonly Option[] = [["Meadow", 40, 0], ["Forest", 26, 0], ["Bare Rock", 22, 0], ["Snow", 12, 0]];
const S_MEADOW = 0, S_FOREST = 1, S_SNOW = 3;
const UNCONF_PCT = 28, SCORE_UNCONF = 1;
const TECTONICS = ["Undisturbed", "One Fault", "Two Faults", "Unconformity", "Unconformity + One Fault", "Unconformity + Two Faults"];
const TIERS: readonly [number, string][] = [[8, "Mythic"], [6, "Legendary"], [4, "Rare"], [2, "Uncommon"]];
const NAMES_A = ["Kızıl", "Ak", "Kara", "Sarı", "Boz", "Gök", "Demir", "Taş", "Çam", "Göl", "Kuru", "Ulu", "Ilı", "Yel", "Elma", "Dikmen"];
const NAMES_B = ["dere", "tepe", "kaya", "ova", "pınar", "bel", "yurt", "köy", "sırt", "yayla", "çay", "bük"];

export const STRATAV2_TRAIT_TYPES = ["Era", "Event", "Fossil", "Intrusion", "Folding", "Tectonics", "Surface", "Rarity"] as const;
export type StrataV2TraitType = (typeof STRATAV2_TRAIT_TYPES)[number];
export const STRATAV2_RARITY_TIERS = ["Common", "Uncommon", "Rare", "Legendary", "Mythic"] as const;
export const STRATAV2_MAX_SVG_BYTES = 28672;

const enumList = (t: readonly Option[]) => ["Seeded", ...t.map((o) => o[0])].map((s) => `"${s}"`).join(",");

/** strata.gno ParamsSchema, byte for byte. */
export const STRATAV2_PARAMS_SCHEMA =
  `{"type":"object","properties":{` +
  `"era":{"type":"string","title":"Era","enum":[${enumList(ERAS)}],"default":"Seeded"},` +
  `"folding":{"type":"string","title":"Folding","enum":[${enumList(FOLDINGS)}],"default":"Seeded"},` +
  `"surface":{"type":"string","title":"Surface","enum":[${enumList(SURFACES)}],"default":"Seeded"}}}`;

export const STRATAV2_DEFAULT_PARAMS = `{"era":"Seeded","folding":"Seeded","surface":"Seeded"}`;

export interface StrataV2Config {
  era: number; // -1: seeded
  folding: number; // -1: seeded
  surface: number; // -1: seeded
}

const enumIndex = (v: string, table: readonly Option[]): number | null =>
  v === "Seeded" ? -1 : ((i) => (i < 0 ? null : i))(table.findIndex((o) => o[0] === v));

/** strata.gno ParseParams: "" or the canonical JSON Studio sends, nothing else. */
export function parseStrataV2Params(params: string): StrataV2Config | null {
  if (params === "") return { era: -1, folding: -1, surface: -1 };
  const m = /^\{"era":"([^"]*)","folding":"([^"]*)","surface":"([^"]*)"\}$/.exec(params);
  if (!m) return null;
  const era = enumIndex(m[1]!, ERAS);
  const folding = enumIndex(m[2]!, FOLDINGS);
  const surface = enumIndex(m[3]!, SURFACES);
  if (era === null || folding === null || surface === null) return null;
  return { era, folding, surface };
}

export function validateStrataV2Params(params: string): boolean {
  return parseStrataV2Params(params) !== null;
}

function config(params: string): StrataV2Config {
  const cfg = parseStrataV2Params(params);
  if (!cfg) throw new Error(`stratav2: params must be "" or the canonical JSON`);
  return cfg;
}

interface Draw {
  era: number;
  folding: number;
  faults: number;
  intrusion: number;
  unconf: boolean;
  fossil: number;
  event: number;
  surface: number;
  score: number;
  rarity: string;
}

/** Draw order is part of the contract: changing it changes every token. */
function derive(seed: string, cfg: StrataV2Config): Draw {
  const r = new Rng(seed + "|traits");
  let era = pick(r, ERAS);
  let folding = pick(r, FOLDINGS);
  const faults = pick(r, FAULTS);
  const intrusion = pick(r, INTRUSIONS);
  const unconf = r.intn(100) < UNCONF_PCT;
  const fossil = pick(r, FOSSILS);
  const event = pick(r, EVENTS);
  let surface = pick(r, SURFACES);
  // params override after the draws, so the stream never shifts; a pinned trait scores 0
  let score = FAULTS[faults]![2] + INTRUSIONS[intrusion]![2] + FOSSILS[fossil]![2] + EVENTS[event]![2];
  if (unconf) score += SCORE_UNCONF;
  if (cfg.era >= 0) era = cfg.era;
  else score += ERAS[era]![2];
  if (cfg.folding >= 0) folding = cfg.folding;
  else score += FOLDINGS[folding]![2];
  if (cfg.surface >= 0) surface = cfg.surface;
  else score += SURFACES[surface]![2];
  let rarity = "Common";
  for (const [cut, name] of TIERS) {
    if (score >= cut) {
      rarity = name;
      break;
    }
  }
  return { era, folding, faults, intrusion, unconf, fossil, event, surface, score, rarity };
}

export type StrataV2Traits = Record<StrataV2TraitType, string> & { Score: number };

function traitsOf(d: Draw): StrataV2Traits {
  return {
    Era: ERAS[d.era]![0],
    Event: EVENTS[d.event]![0],
    Fossil: FOSSILS[d.fossil]![0],
    Intrusion: INTRUSIONS[d.intrusion]![0],
    Folding: FOLDINGS[d.folding]![0],
    Tectonics: TECTONICS[d.faults + (d.unconf ? 3 : 0)]!,
    Surface: SURFACES[d.surface]![0],
    Rarity: d.rarity,
    Score: d.score,
  };
}

export function strataV2Traits(seed: string, params = ""): StrataV2Traits {
  return traitsOf(derive(seed, config(params)));
}

/** "Era=…;Event=…;…;Rarity=…" in manifest order (the golden-vector form). */
export function strataV2TraitString(seed: string, params = ""): string {
  const t = strataV2Traits(seed, params);
  return STRATAV2_TRAIT_TYPES.map((k) => `${k}=${t[k]}`).join(";");
}

export interface StrataV2Trait {
  trait_type: StrataV2TraitType;
  value: string;
}

export function strataV2TraitList(seed: string, params = ""): StrataV2Trait[] {
  const t = strataV2Traits(seed, params);
  return STRATAV2_TRAIT_TYPES.map((k) => ({ trait_type: k, value: t[k] }));
}

/**
 * The section number in the column title: Input.TokenID read as a decimal,
 * modulo 1,000,000. Anything but ASCII digits (or "") is 0.
 */
export function sectionNumber(tokenId: string): number {
  let v = 0;
  for (let i = 0; i < tokenId.length; i++) {
    const c = tokenId.charCodeAt(i);
    if (c < 48 || c > 57) return 0;
    v = (v * 10 + (c - 48)) % 1000000;
  }
  return v;
}

// --- integer helpers ------------------------------------------------------------------

const div = (a: number, b: number) => Math.trunc(a / b);
const iabs = (a: number) => (a < 0 ? -a : a);
const imin = (a: number, b: number) => (a < b ? a : b);
const imax = (a: number, b: number) => (a > b ? a : b);

/** quarter wave, 256 steps per turn, x1024 (Strata v1's table) */
const QUARTER = [0, 25, 50, 75, 100, 125, 150, 175, 200, 224, 249, 273, 297, 321, 345, 369, 392, 415, 438, 460,
  483, 505, 526, 548, 569, 590, 610, 630, 650, 669, 688, 706, 724, 742, 759, 775, 792, 807, 822,
  837, 851, 865, 878, 891, 903, 915, 926, 936, 946, 955, 964, 972, 980, 987, 993, 999, 1004, 1009,
  1013, 1016, 1019, 1021, 1023, 1024, 1024];

function isin(a: number): number {
  a %= 256;
  if (a < 0) a += 256;
  if (a < 64) return QUARTER[a]!;
  if (a < 128) return QUARTER[128 - a]!;
  if (a < 192) return -QUARTER[a - 128]!;
  return -QUARTER[256 - a]!;
}
const icos = (a: number) => isin(a + 64);

const HEX = "0123456789abcdef";
const hexByte = (c: string, i: number) => HEX.indexOf(c[i]!) * 16 + HEX.indexOf(c[i + 1]!);

/** per channel a + (b - a) * t / 100 (truncated), "#rrggbb" */
function mix(a: string, b: string, t: number): string {
  let out = "#";
  for (let i = 1; i < 7; i += 2) {
    const va = hexByte(a, i), vb = hexByte(b, i);
    const v = va + div((vb - va) * t, 100);
    out += HEX[v >> 4]! + HEX[v & 15]!;
  }
  return out;
}

/** a colour that reads on top of rock colour c */
function contrast(c: string): string {
  const luma = div(299 * hexByte(c, 1) + 587 * hexByte(c, 3) + 114 * hexByte(c, 5), 1000);
  return luma > 110 ? mix(c, "#1a120c", 65) : mix(c, "#ffffff", 60);
}

// --- the section ------------------------------------------------------------------------

const W = 640, H = 800; // sheet
const SX = 16, SY = 16, SW = 480, SH = 768; // section box (local coordinates inside)
const BOT = SH + 40; // polygons close below the box
const STEP = 16, NS = SW / STEP; // 30 steps, 31 samples
const CX = 512, CTOP = 80, CH = 660; // the column
const NONE = 99;

/** relative steps between consecutive points: "dx dy dx dy" with no separator before a minus */
function relSteps(xs: number[], ys: number[], from: number): string {
  let s = "";
  let px = xs[from]!, py = ys[from]!;
  for (let i = from + 1; i < xs.length; i++) {
    const dx = xs[i]! - px, dy = ys[i]! - py;
    if (dx === 0 && dy === 0) continue;
    if (s !== "" && dx >= 0) s += " ";
    s += String(dx);
    if (dy >= 0) s += " ";
    s += String(dy);
    px = xs[i]!;
    py = ys[i]!;
  }
  return s;
}

/** an open polyline "Mx yl…" */
function openPath(xs: number[], ys: number[]): string {
  return `M${xs[0]} ${ys[0]}l` + relSteps(xs, ys, 0);
}

/** a rock body: the curve, continued 20 px past both sides, closed below the box */
function bodyPath(xs: number[], ys: number[]): string {
  return `M-20 ${BOT}V${ys[0]}h20l` + relSteps(xs, ys, 0) + `h20V${BOT}z`;
}

interface Fault {
  x0: number;
  sl: number;
  th: number;
}

class Section {
  n = 0;
  uIdx = NONE;
  a0 = 0;
  lam = 0;
  ph = 0;
  ph2 = 0;
  tilt = 0;
  uTilt = 0;
  anti = -1;
  depth: number[] = [];
  surf: number[] = [];
  faults: Fault[] = [];

  surfAt(x: number): number {
    if (x <= 0) return this.surf[0]!;
    if (x >= SW) return this.surf[NS]!;
    const i = div(x, STEP), rem = x - i * STEP;
    return this.surf[i]! + div((this.surf[i + 1]! - this.surf[i]!) * rem, STEP);
  }

  fx(f: Fault, y: number): number {
    return f.x0 + div(f.sl * (y - 300), 100);
  }

  throwAt(x: number, y: number): number {
    let t = 0;
    for (const f of this.faults) if (x > this.fx(f, y)) t += f.th;
    return t;
  }

  /** the erosion surface of the unconformity */
  eAt(x: number): number {
    return this.depth[this.uIdx]! - 8 + div(6 * isin(3 * x + this.ph) + 3 * isin(div(x * 256, 61) + this.ph2), 1024);
  }

  /** boundary k (the top of bed k+1) before faulting */
  raw(k: number, x: number): number {
    if (k === this.uIdx) return this.eAt(x);
    const old = k > this.uIdx;
    const a = old ? this.a0 + 26 : div(this.a0 * k, this.n + 4);
    let y = this.depth[k]! + div(a * isin(div(x * 256, this.lam) + this.ph + 3 * k), 1024) +
      div((a >> 2) * isin(div(x * 256, 97) + this.ph2), 1024) + div(this.tilt * (x - 240) * (k + 2), 100 * this.n);
    if (old) y += div(this.uTilt * (x - 240), 100);
    if (this.anti >= 0 && k >= 1) {
      const d = iabs(x - this.anti);
      if (d < 170) y -= div(15 * imin(k, 4) * (1024 + icos(div(d * 128, 170))), 2048);
    }
    if (old) y = imax(y, this.eAt(x) + 1);
    return y;
  }

  clampY(x: number, y: number): number {
    return imin(imax(y, this.surfAt(x) + 2), SH + 20);
  }

  /** boundary k at x after faulting, kept below the land surface */
  at(k: number, x: number): number {
    const y0 = this.raw(k, x);
    return this.clampY(x, y0 + this.throwAt(x, y0));
  }

  /** boundary k sampled every 16 px, with a step at every fault it crosses */
  boundary(k: number): [number[], number[]] {
    const xs: number[] = [], ys: number[] = [];
    const nf = this.faults.length;
    const prev: boolean[] = [];
    for (let x = 0; x <= SW; x += STEP) {
      const y0 = this.raw(k, x);
      for (let fi = 0; fi < nf; fi++) {
        const f = this.faults[fi]!;
        const side = x > this.fx(f, y0);
        if (x > 0 && side !== prev[fi]) {
          const xf = this.fx(f, y0);
          const yb = this.raw(k, xf);
          // the step lies on the fault plane: each side meets it at its own (thrown) depth
          const yl = yb + this.throwAt(xf - 2, yb), yr = yb + this.throwAt(xf + 2, yb);
          const xl = this.fx(f, yl) - 1, xr = this.fx(f, yr) + 1;
          xs.push(xl, xr);
          ys.push(this.clampY(xl, yl), this.clampY(xr, yr));
        }
        prev[fi] = side;
      }
      xs.push(x);
      ys.push(this.clampY(x, y0 + this.throwAt(x, y0)));
    }
    return [xs, ys];
  }
}

export function strataV2Svg(seed: string, params = "", tokenId = "0"): string {
  const d = derive(seed, config(params));
  const r = new Rng(seed + "|art");
  const rock = ERA_ROCK[d.era]!;
  const sky = ERA_SKY[d.era]!;
  const s = new Section();

  // --- the plan: beds, names, ages (art stream order is part of the contract) ---
  const n = r.between(10, 14);
  s.n = n;
  const lith: number[] = [];
  for (let i = 0; i < n; i++) {
    let L = pick(r, LITHS);
    if (d.event === EV_AQUIFER && i === 3) L = SANDSTONE;
    if (d.event === EV_KARST && i === 5) L = LIMESTONE;
    if (d.event === EV_OIL && i === 4) L = SHALE; // the cap rock
    if (d.event === EV_OIL && i === 5) L = SANDSTONE; // the reservoir
    lith.push(L);
  }
  const thick: number[] = [];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const t = lith[i] === COAL ? r.between(10, 16) : r.between(30, 70);
    thick.push(t);
    total += t;
  }
  const names: string[] = [];
  for (let i = 0; i < n; i++) names.push(NAMES_A[r.intn(NAMES_A.length)]! + NAMES_B[r.intn(NAMES_B.length)]!);
  const sBase = r.between(130, 190);
  const sp1 = r.intn(256), sp2 = r.intn(256), sa1 = r.between(14, 40), sa2 = r.between(6, 16);
  if (d.unconf) s.uIdx = r.between(3, imin(6, n - 3));
  const ages: number[] = [];
  let age = r.between(2, 12);
  for (let i = 0; i < n; i++) {
    ages.push(age);
    age += r.between(4, 30);
    if (i === s.uIdx) age += r.between(60, 200); // the hiatus
  }
  s.a0 = FOLD_AMP[d.folding]!;
  s.lam = r.between(150, 330);
  s.ph = r.intn(256);
  s.tilt = r.between(-14, 14);
  s.ph2 = r.intn(256);
  if (d.unconf) s.uTilt = r.between(18, 34) * (r.intn(2) === 0 ? 1 : -1);
  const nfault = d.faults;
  for (let f = 0; f < nfault; f++) {
    const x0 = r.between(90, SW - 90), sl = r.between(-35, 35);
    const th = r.between(16, 46) * (r.intn(100) < 70 ? 1 : -1);
    s.faults.push({ x0, sl, th });
  }
  if (d.event === EV_OIL) s.anti = r.between(170, SW - 170);
  const seedR = r.between(1, 900), seedG = r.between(1, 900);
  const sunX = r.between(60, 420), sunY = r.between(36, 80), sunR = r.between(16, 28);
  const ridge: number[] = [];
  for (let i = 0; i < 14; i++) ridge.push(sBase - r.between(10, 60));
  const volc = d.era === E_VOLCANIC ? r.between(2, 10) : -1;

  // --- geometry ---
  for (let i = 0; i <= NS; i++) {
    const x = i * STEP;
    s.surf.push(sBase + div(sa1 * isin(div(x * 256, 700) + sp1) + sa2 * isin(div(x * 256, 190) + sp2), 1024));
  }
  const top0 = sBase + 20, span = SH - 40 - top0;
  let cum = 0;
  for (let k = 0; k < n - 1; k++) {
    cum += thick[k]!;
    s.depth.push(top0 + div(span * cum, total));
  }
  const bx: number[][] = [], by: number[][] = [];
  for (let k = 0; k < n - 1; k++) {
    const [xs, ys] = s.boundary(k);
    bx.push(xs);
    by.push(ys);
  }
  const sxs: number[] = [];
  for (let i = 0; i <= NS; i++) sxs.push(i * STEP);

  // --- SVG ---
  const tid = String(sectionNumber(tokenId));
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`);
  out.push(`<title>Strata · Section ${tid}</title><desc>${ERAS[d.era]![0]}: ${n} formations, ${names[0]} (${ages[0]} Ma) down to ` +
    `${names[n - 1]} (${ages[n - 1]} Ma)${d.event > 0 ? "; " + EVENTS[d.event]![0] : ""}.</desc>`);
  const defs: string[] = [];
  defs.push(`<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient>`);
  const used = new Array<boolean>(8).fill(false);
  for (const L of lith) used[L] = true;
  for (let L = 0; L < 8; L++) if (used[L]) defs.push(LITH_PAT[L]!);
  const dunes = d.era === E_DESERT && used[SANDSTONE];
  if (dunes) defs.push(`<pattern id="x" width="40" height="22" patternUnits="userSpaceOnUse"><path d="M0 22l40-20M10 22l30-15M20 22l20-10" stroke="#000" stroke-opacity=".14" fill="none"/></pattern>`);
  defs.push(`<filter id="r" x="-2%" y="-2%" width="104%" height="104%"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="${seedR}"/>` +
    `<feDisplacementMap in="SourceGraphic" scale="6" xChannelSelector="R" yChannelSelector="G"/></filter>`);
  defs.push(`<filter id="g" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="1" seed="${seedG}"/>` +
    `<feColorMatrix values="0 0 0 0 .1 0 0 0 0 .08 0 0 0 0 .05 0 0 0 -1.4 .7"/><feComposite in2="SourceAlpha" operator="in"/></filter>`);
  const kinds: number[] = d.fossil === F_BED ? [0, 1, 2, 3] : d.fossil === 0 ? [] : [d.fossil - 1];
  for (const fk of kinds) defs.push(FOSSIL_SYM[fk]!);
  defs.push(`<clipPath id="cl"><rect width="${SW}" height="${SH}"/></clipPath>`);
  defs.push(`<path id="L0" d="${bodyPath(sxs, s.surf)}"/>`);
  for (let k = 0; k < n - 1; k++) defs.push(`<path id="L${k + 1}" d="${bodyPath(bx[k]!, by[k]!)}"/>`);

  // rock colour of each bed
  const col: string[] = [];
  for (let i = 0; i < n; i++) col.push(d.event === EV_AQUIFER && i === 3 ? mix(rock[SANDSTONE]!, "#3f7fa8", 45) : rock[lith[i]!]!);

  const body: string[] = [];
  // sky, sun, distant ridge
  body.push(`<rect width="${SW}" height="${SH}" fill="url(#sk)"/><circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="#fbf6ea" opacity=".8"/>`);
  const rxs: number[] = [], rys: number[] = [];
  for (let i = 0; i < 14; i++) {
    let y = ridge[i]!;
    if (volc >= 0) y = imin(y, sBase - 118 + 26 * iabs(i - volc));
    rxs.push(-20 + 40 * i);
    rys.push(y);
  }
  body.push(`<path d="M-20 ${sBase + 60}V${rys[0]}l${relSteps(rxs, rys, 0)}V${sBase + 60}z" fill="${mix(sky[1], rock[SHALE]!, 30)}"/>`);
  if (volc >= 0) {
    const vx = -20 + 40 * volc, vy = sBase - 118;
    body.push(`<path d="M${vx - 6} ${vy - 6}q-14-16 4-30q-8-18 14-28q14-12 30-2" fill="none" stroke="#fbf6ea" stroke-width="9" stroke-linecap="round" opacity=".7"/>`);
  }

  // beds
  body.push(`<g filter="url(#r)" stroke-width="1.2" stroke-opacity=".45">`);
  for (let i = 0; i < n; i++) {
    body.push(`<use href="#L${i}" fill="${col[i]}" stroke="${mix(col[i]!, "#000000", 55)}"/><use href="#L${i}" fill="url(#${LITH_ID[lith[i]!]})"/>`);
    if (dunes && lith[i] === SANDSTONE) body.push(`<use href="#L${i}" fill="url(#x)"/>`);
  }

  // intrusions: the igneous rock is older than the faults' last movement but cuts the beds
  const ign = d.era === E_VOLCANIC ? "#3a3036" : "#4a3b38";
  const ignEdge = mix(ign, "#ffffff", 45);
  const quartz = d.era === E_LAPIS ? "#e9d9a0" : "#eee8dc"; // vein swarm: pale quartz
  if (d.intrusion === I_DIKE || d.intrusion === I_BOTH || d.intrusion === I_SWARM) {
    const nd = d.intrusion === I_SWARM ? 4 : 1;
    for (let k = 0; k < nd; k++) {
      const x0 = r.between(60, SW - 60);
      const w0 = d.intrusion === I_SWARM ? r.between(4, 8) : r.between(14, 26);
      const sl = r.between(-20, 20);
      const top = d.unconf ? s.eAt(x0) + 6 : sBase + r.between(20, 60);
      const cx: number[] = [], cy: number[] = [];
      for (let y = BOT; y >= top; y -= 40) {
        cx.push(x0 + div(sl * (BOT - y), 100) + r.between(-3, 3));
        cy.push(y);
      }
      const m = cx.length;
      const xs: number[] = [], ys: number[] = [];
      for (let i = 0; i < m; i++) {
        xs.push(cx[i]! - div(w0, 2));
        ys.push(cy[i]!);
      }
      xs.push(cx[m - 1]!);
      ys.push(top - 6);
      const right: number[] = [];
      for (let i = 0; i < m; i++) right.push(cx[i]! + div(w0, 2) + r.between(-2, 2));
      for (let i = m - 1; i >= 0; i--) {
        xs.push(right[i]!);
        ys.push(cy[i]!);
      }
      if (d.intrusion === I_SWARM) body.push(`<path d="${openPath(xs, ys)}z" fill="${quartz}" stroke="#6a5f55"/>`);
      else body.push(`<path d="${openPath(xs, ys)}z" fill="${ign}" stroke="${ignEdge}" stroke-width="1.5"/>`);
    }
  }
  if (d.intrusion === I_SILL || d.intrusion === I_BOTH) {
    const k = imin(n - 3, r.between(4, 8));
    const bxs = bx[k]!, bys = by[k]!;
    const i0 = r.between(2, 10), i1 = imin(bxs.length - 1, i0 + r.between(12, 24));
    const th = r.between(8, 14);
    const m = i1 - i0;
    const xs: number[] = [], ys: number[] = [];
    for (let i = i0; i <= i1; i++) {
      xs.push(bxs[i]!);
      ys.push(bys[i]!);
    }
    for (let i = i1; i >= i0; i--) {
      xs.push(bxs[i]!);
      ys.push(bys[i]! + div(th * imin(3, imin(i - i0, i1 - i)), 3));
    }
    if (m > 0) body.push(`<path d="${openPath(xs, ys)}z" fill="${ign}" stroke="${ignEdge}"/>`);
  }
  body.push(`</g>`);

  // the unconformity: a dashed erosion line
  if (d.unconf) body.push(`<path d="${openPath(bx[s.uIdx]!, by[s.uIdx]!)}" fill="none" stroke="#2a1d16" stroke-width="2.4" stroke-dasharray="10 3 2 3"/>`);

  // fossils
  const fossilIn = new Array<number>(n).fill(-1);
  const nfos = d.fossil === F_BED ? 14 : kinds.length > 0 ? r.between(3, 6) : 0;
  for (let i = 0; i < nfos; i++) {
    const fk = kinds[r.intn(kinds.length)]!;
    const k = r.between(0, n - 3);
    const x = r.between(30, SW - 30);
    const sz0 = r.between(14, 26), rot = r.between(-40, 40);
    const yt = s.at(k, x), gap = s.at(k + 1, x) - yt;
    if (gap < 8) continue;
    const sz = imin(sz0, imax(8, gap - 4));
    const y = yt + div(gap, 2);
    body.push(`<use href="#${FOSSIL_ID[fk]}" x="${x - div(sz, 2)}" y="${y - div(sz, 2)}" width="${sz}" height="${sz}" ` +
      `transform="rotate(${rot} ${x} ${y})" color="${contrast(col[k + 1]!)}" opacity=".85"/>`);
    if (fossilIn[k + 1]! < 0) fossilIn[k + 1] = fk;
  }

  // events
  let goldLayer = -1, impactK = -1;
  if (d.event === EV_IMPACT) {
    impactK = r.between(1, n - 4);
    defs.push(`<path id="ib" d="${openPath(bx[impactK]!, by[impactK]!)}"/>`);
    body.push(`<use href="#ib" fill="none" stroke="#111" stroke-width="3"/>` +
      `<use href="#ib" y="-4" fill="none" stroke="#c9a24a" stroke-width="1.4" stroke-dasharray="1 6" stroke-linecap="round"/>`);
  }
  if (d.event === EV_KARST) {
    // a chamber in the limestone: vaulted roof, flat floor with a pool, dripstones
    const x = r.between(120, SW - 120), rw = r.between(40, 64), rh = r.between(22, 34);
    const yc = s.at(4, x) + rh + 6;
    const drip = mix(rock[LIMESTONE]!, "#ffffff", 40);
    let st = "";
    for (let xi = x - rw + 8; xi < x + rw - 8; xi += r.between(6, 11)) {
      const dd = xi - x;
      const len = r.between(3, 3 + div(rh * (rw * rw - dd * dd), rw * rw * 2));
      st += `M${xi - 1} ${yc - div(rh * (rw * rw - dd * dd), rw * rw) - 1}l1 ${len}l1-${len}z`;
      if (r.intn(3) === 0) st += `M${xi - 2} ${yc + 1}l2-${div(len, 2) + 2}l2 ${div(len, 2) + 2}z`;
    }
    body.push(`<path d="M${x - rw} ${yc}q${rw}-${2 * rh} ${2 * rw} 0q-${rw} ${div(rh, 4)}-${2 * rw} 0z" fill="#1d1712"/>` +
      `<ellipse cx="${x}" cy="${yc + 1}" rx="${div(rw, 2)}" ry="2" fill="#4f86a6"/><path d="${st}" fill="${drip}"/>`);
  }
  if (d.event === EV_GOLD) {
    defs.push(`<linearGradient id="au" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7e08a"/><stop offset=".5" stop-color="#c9952c"/><stop offset="1" stop-color="#fff2b0"/></linearGradient>`);
    let x = r.between(80, SW - 80), y = SH + 10;
    let p = `M${x} ${y}`;
    for (let i = 0; i < 14; i++) {
      const dx = r.between(-26, 26), dy = -r.between(18, 34);
      p += `l${dx} ${dy}`;
      x += dx;
      y += dy;
      if (r.intn(100) < 30) {
        const ex = r.between(-30, 30), ey = r.between(-20, 8);
        p += `l${ex} ${ey}m${-ex} ${-ey}`;
      }
    }
    body.push(`<path d="${p}" fill="none" stroke="url(#au)" stroke-width="3" stroke-linejoin="bevel"/>`);
    goldLayer = n - 1;
  }
  if (d.event === EV_OIL) {
    const crest = s.at(4, s.anti);
    const owc = crest + r.between(16, 26); // the oil-water contact is flat
    const xs: number[] = [], ys: number[] = [];
    for (let x = s.anti - 140; x <= s.anti + 140; x += 8) {
      xs.push(x);
      ys.push(imin(s.at(4, x), owc));
    }
    body.push(`<path d="${openPath(xs, ys)}z" fill="#16130f" opacity=".88"/>` +
      `<path d="M${s.anti - 140} ${owc}h280" stroke="#4f86a6" stroke-dasharray="4 3"/>`);
    const sy = s.surfAt(s.anti);
    body.push(`<path d="M${s.anti - 10} ${sy}l10-46l10 46M${s.anti - 6} ${sy - 18}h12M${s.anti - 3} ${sy - 32}h6M${s.anti} ${sy}V${crest + 4}" fill="none" stroke="#2a2420" stroke-width="1.6"/>`);
  }
  if (d.event === EV_AQUIFER) {
    const x = r.between(100, SW - 100), sy = s.surfAt(x), b = s.at(2, x) + 16;
    body.push(`<path d="M${x} ${sy}V${b}" stroke="#2c2420" stroke-width="5"/><path d="M${x} ${sy}V${b}" stroke="#5e8fae" stroke-width="2" stroke-dasharray="3 5"/>` +
      `<path d="M${x - 12} ${sy - 2}h24v-14h-24zM${x - 14} ${sy - 16}h28l-14-10z" fill="#6b4a32"/>`);
  }

  // faults: from the land surface down
  let fl = "";
  for (const f of s.faults) {
    const yt = s.surfAt(s.fx(f, sBase));
    fl += `M${s.fx(f, yt)} ${yt}L${s.fx(f, SH + 10)} ${SH + 10}`;
  }
  if (fl !== "") body.push(`<path d="${fl}" stroke="#21170f" stroke-width="2.2"/><path d="${fl}" stroke="#f0e6d6" stroke-width=".6" stroke-dasharray="6 9" stroke-opacity=".6"/>`);

  // the land surface
  const ofs = (dy: number) => s.surf.map((v) => v - dy);
  body.push(`<path d="${openPath(sxs, s.surf)}" fill="none" stroke="#3a2a1e" stroke-width="7" stroke-opacity=".55"/>`);
  if (d.surface === S_MEADOW || d.surface === S_FOREST) body.push(`<path d="${openPath(sxs, ofs(2))}" fill="none" stroke="${d.surface === S_MEADOW ? "#6f8a44" : "#4d6b38"}" stroke-width="5"/>`);
  if (d.surface === S_SNOW) body.push(`<path d="${openPath(sxs, ofs(3))}" fill="none" stroke="#fbfbf7" stroke-width="7"/>`);
  if (d.surface === S_MEADOW || d.surface === S_FOREST) {
    let t0 = "", t1 = "";
    const nt = d.surface === S_FOREST ? r.between(10, 18) : r.between(2, 4);
    for (let i = 0; i < nt; i++) {
      const x = r.between(8, SW - 8), h = r.between(16, 34);
      const y = s.surfAt(x) + 1;
      const tr = `M${x} ${y - h}l${div(h, 4)} ${h}h-${div(h, 2)}z`;
      if (r.intn(2) === 0) t0 += tr;
      else t1 += tr;
    }
    if (t0 !== "") body.push(`<path d="${t0}" fill="#3f5a36"/>`);
    if (t1 !== "") body.push(`<path d="${t1}" fill="#536e3c"/>`);
  }
  body.push(`<use href="#L0" filter="url(#g)" opacity=".55"/>`);

  defs.push(`</defs>`);
  out.push(defs.join(""));
  out.push(`<rect width="${W}" height="${H}" fill="#f3eee4"/><g transform="translate(${SX} ${SY})" clip-path="url(#cl)">`);
  out.push(body.join(""));
  out.push(`</g><rect x="${SX}" y="${SY}" width="${SW}" height="${SH}" fill="none" stroke="#2a2420" stroke-width="1.5"/>`);
  let ticks = "";
  for (let i = 1; i < 12; i++) ticks += `M${SX} ${SY + 64 * i}h6`;
  out.push(`<path d="${ticks}" stroke="#2a2420"/>`);

  // --- the stratigraphic column ---
  const yb: number[] = [];
  let acc = 0;
  for (let i = 0; i < n; i++) {
    yb.push(CTOP + div(CH * acc, total));
    acc += thick[i]!;
  }
  yb.push(CTOP + CH);
  const col2: string[] = [];
  let leaders = "";
  const labels: string[] = [];
  for (let i = 0; i < n; i++) {
    const w = LITH_W[lith[i]!]!, h = yb[i + 1]! - yb[i]!;
    col2.push(`<rect x="${CX}" y="${yb[i]}" width="${w}" height="${h}" fill="${col[i]}"/>` +
      `<rect x="${CX}" y="${yb[i]}" width="${w}" height="${h}" fill="url(#${LITH_ID[lith[i]!]})" stroke="#2a2420" stroke-width=".6"/>`);
    const mid = div(yb[i]! + yb[i + 1]!, 2);
    const ly = CTOP + div(CH * (2 * i + 1), 2 * n);
    leaders += `M${CX + w + 2} ${mid}L546 ${ly - 5}`;
    labels.push(`<text x="550" y="${ly - 2}">${names[i]}<tspan x="550" dy="10" font-size="7.5" fill="#7a6d60">${ages[i]} Ma · ${LITHS[lith[i]!]![0]}</tspan></text>`);
    if (fossilIn[i]! >= 0) {
      col2.push(`<use href="#${FOSSIL_ID[fossilIn[i]!]}" x="${CX + div(w, 2) - 5}" y="${mid - 5}" width="10" height="10" color="${contrast(col[i]!)}"/>`);
    }
  }
  out.push(col2.join(""));
  if (d.unconf) {
    const y = yb[s.uIdx + 1]!;
    out.push(`<path d="M${CX - 2} ${y}q3-3 6 0t6 0t6 0t6 0t6 0" fill="none" stroke="#2a2420" stroke-width="1.4"/>`);
  }
  // event marks left of the column
  if (d.event === EV_AQUIFER) out.push(`<path d="M501 ${div(yb[3]! + yb[4]!, 2) - 2}q2-2 4 0t4 0m-8 4q2-2 4 0t4 0" fill="none" stroke="#3f7fa8" stroke-width="1.2"/>`);
  if (d.event === EV_KARST) out.push(`<path d="M501 ${div(yb[5]! + yb[6]!, 2) + 3}q4-9 8 0z" fill="#1d1712"/>`);
  if (d.event === EV_OIL) out.push(`<path d="M505 ${div(yb[5]! + yb[6]!, 2) - 5}q5 6 0 9q-5-3 0-9z" fill="#16130f"/>`);
  if (goldLayer >= 0) out.push(`<path d="M505 ${div(yb[goldLayer]! + yb[goldLayer + 1]!, 2) - 4}l3 4-3 4-3-4z" fill="#c9952c" stroke="#6a4a12" stroke-width=".6"/>`);
  if (impactK >= 0) {
    const y = yb[impactK + 1]!;
    out.push(`<path d="M${CX - 3} ${y}h34" stroke="#111" stroke-width="2.4"/><text x="499" y="${y + 2}" font-family="Georgia, serif" font-size="6" fill="#111">Ir</text>`);
  }
  out.push(`<path d="${leaders}" fill="none" stroke="#8a7d70" stroke-width=".6"/>`);
  out.push(`<g font-family="Georgia, serif" font-size="9.5" fill="#2a2420">` +
    `<text x="${CX}" y="38" font-size="14">Section ${tid}</text>` +
    `<text x="${CX}" y="53" font-size="9" font-style="italic" fill="#6a5f55">${ERAS[d.era]![0]}</text>` +
    `<text x="${CX}" y="66" font-size="7.5" fill="#7a6d60">${n} formations · ${ages[0]}–${ages[n - 1]} Ma</text>`);
  out.push(labels.join(""));
  out.push(`<path d="M${CX} 766h50M${CX} 762v8M${CX + 25} 764v4M${CX + 50} 762v8" stroke="#2a2420" stroke-width="1.2"/>` +
    `<text x="${CX}" y="782" font-size="7.5">0 · 100 m</text><text x="628" y="782" font-size="7" font-style="italic" text-anchor="end" fill="#8a7d70">Derin Zaman</text></g></svg>`);
  return out.join("");
}

/** Same output as the chain: Render(Input{Seed, Params, TokenID}) and Traits(...). */
export function render(seedHex: string, params = "", tokenId = "0"): { svg: string; traits: StrataV2Trait[] } {
  return { svg: strataV2Svg(seedHex, params, tokenId), traits: strataV2TraitList(seedHex, params) };
}
