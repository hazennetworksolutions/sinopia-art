/**
 * TypeScript twin of the Pafta engine (realms/p/<ns>/sinopia/art/pafta/v1,
 * pafta.gno): byte-identical SVG and traits for the same inputs.
 *
 * Pafta is a collection of 256 map sheets that together form one large
 * survey map (16 × 16 sheets). The terrain is a single global field, so the
 * edges of neighbouring sheets join exactly; each token is one sheet.
 *
 * Fairness: the map and every token's sheet come from the collection's final
 * salt (commit–reveal), which exists only after the sale closed and both
 * secrets were revealed:
 *
 *   mapSeed   = sha256hex("art|pafta|map|v1|" + cid + "|" + salt)
 *   permKey   = sha256hex("art|pafta|perm|v1|" + cid + "|" + salt)
 *   tile(tid) = Permute(permKey, 256, tid-1)       (p/media/v2, chain/perm.ts)
 *
 * The token's own seed (core's safe.Seed(cid, tid, salt)) only chooses what
 * is drawn on its sheet (settlement, landmark, names). Without a collection
 * (core.RenderWith, Studio, the registration sample) the sheet is a
 * "standalone" one: its map seed is the token seed and its position a draw
 * of that seed.
 *
 * Integer maths only. The RNG is uint64 (BigInt); every other value is a
 * small integer; `div` is Go's truncating division and `fdiv` floors.
 */

import { sha256Hex } from "@/chain/provenance";
import { permute } from "@/chain/perm";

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
  u32(): number {
    return Number(this.next() & 0xffffffffn);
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

/** A draw that is always taken (the stream never shifts) and reduced later. */
const reduce = (v: bigint, n: number) => (n <= 0 ? -1 : Number(v % BigInt(n)));

// --- integer helpers (Go semantics) -----------------------------------------

const div = (a: number, b: number) => Math.trunc(a / b);
/** Floor division (b > 0). */
const fdiv = (a: number, b: number) => Math.floor(a / b);

// --- geometry ----------------------------------------------------------------

/** Sheets per side; a collection is exactly SHEETS tokens. */
export const PAFTA_SIDE = 16;
export const PAFTA_SHEETS = 256;
const G = 24; // lattice cells per sheet side
const C = 20; // px per cell
const M = G * C; // 480: the map face of a sheet
const SPAN = G + 3; // lattice points per side incl. a one-cell margin (-1 .. G+1)
const WORLD = PAFTA_SIDE * G; // 384 lattice units per map side
const OFF = 96; // noise coordinates are offset to stay positive
const W = 560;
const H = 660;
const OX = 40;
const OY = 96;

/**
 * Where the map face sits inside every sheet: a composite view (gallery,
 * reader) crops each token's SVG to this box and lays the boxes edge to edge
 * on the 16 × 16 grid (`sheetCol`, `sheetRow`).
 */
export const PAFTA_MAP_BOX = { width: W, height: H, x: OX, y: OY, size: M } as const;

// --- tables --------------------------------------------------------------------

interface Palette {
  name: string;
  weight: number;
  paper: string;
  ink: string;
  ink2: string;
  sea: string;
  deep: string;
  wl: string; // water lining
  coast: string;
  bathy: string;
  t0: string;
  t1: string;
  t2: string;
  t3: string;
  contour: string;
  index: string;
  hatch: string;
  forest: string;
  tree: string;
  red: string;
  grid: string;
}

const PALETTES: readonly Palette[] = [
  {
    name: "Survey", weight: 35, paper: "#f4efe2", ink: "#2a2420", ink2: "#6a5d50", sea: "#bcdbe6", deep: "#a2c6d8",
    wl: "#d6eaf0", coast: "#2f5a78", bathy: "#7ea6bd", t0: "#eef0d6", t1: "#efe3bb", t2: "#e6cfa4", t3: "#d8b78c",
    contour: "#b08458", index: "#8a5a32", hatch: "#7a5634", forest: "#dce7bf", tree: "#7a9a58", red: "#b5452f",
    grid: "#34404a",
  },
  {
    name: "Atlas", weight: 25, paper: "#f6f3ea", ink: "#1f2a30", ink2: "#5a6670", sea: "#93c6e4", deep: "#6aa6d3",
    wl: "#b4daf0", coast: "#1d4f7a", bathy: "#4f86b8", t0: "#bcdb9c", t1: "#e4e4a2", t2: "#e3c184", t3: "#c9966c",
    contour: "#8f6c40", index: "#6e4c28", hatch: "#f6efe4", forest: "#a3cc88", tree: "#3f7a3a", red: "#c0392b",
    grid: "#20303a",
  },
  {
    name: "Admiralty", weight: 25, paper: "#f3eee0", ink: "#1c2633", ink2: "#5b6577", sea: "#cfe3ee", deep: "#f8f6ef",
    wl: "#a9cde2", coast: "#1c2633", bathy: "#6f93ad", t0: "#eedfb6", t1: "#e7d3a2", t2: "#dcc290", t3: "#ceb07c",
    contour: "#a08050", index: "#7a5a30", hatch: "#8b6b40", forest: "#e3dcae", tree: "#8a8a50", red: "#b03070",
    grid: "#1c2633",
  },
  {
    name: "Antique", weight: 15, paper: "#efe2c4", ink: "#3b2a1a", ink2: "#7a6040", sea: "#cdd4bf", deep: "#bcc6b0",
    wl: "#dde0cb", coast: "#5a4024", bathy: "#9a8660", t0: "#efe2c0", t1: "#e7d3a9", t2: "#dcc191", t3: "#cdaa77",
    contour: "#9a7448", index: "#6e4a28", hatch: "#6e4a28", forest: "#e0d3a7", tree: "#7a6a3a", red: "#9a3020",
    grid: "#3b2a1a",
  },
];
const PALETTE_OPTS: readonly Option[] = PALETTES.map((p) => [p.name, p.weight] as const);

const LANDFORMS: readonly Option[] = [["Island", 40], ["Archipelago", 25], ["Mainland Coast", 20], ["Inland Sea", 15]];
const LF_ISLAND = 0, LF_ARCHIPELAGO = 1, LF_COAST = 2; // 3: Inland Sea

const SETTLE_KINDS: readonly Option[] = [["Hamlet", 40], ["Village", 38], ["Town", 22]];
const S_HAMLET = 0;

const LANDMARKS: readonly Option[] = [
  ["None", 60], ["Lighthouse", 9], ["Wreck", 8], ["Castle", 8], ["Ruins", 7], ["Windmill", 5], ["Treasure", 3],
];
const LM_NONE = 0, LM_LIGHTHOUSE = 1, LM_WRECK = 2, LM_CASTLE = 3, LM_RUINS = 4, LM_WINDMILL = 5, LM_TREASURE = 6;

/** Place-name parts: [lower, upper] (Turkish casing). */
const NAME_A: readonly (readonly [string, string])[] = [
  ["Kara", "KARA"], ["Ak", "AK"], ["Kızıl", "KIZIL"], ["Gök", "GÖK"], ["Yel", "YEL"], ["Tuz", "TUZ"],
  ["Mercan", "MERCAN"], ["Sakız", "SAKIZ"], ["Ilgın", "ILGIN"], ["Defne", "DEFNE"], ["Martı", "MARTI"],
  ["Lodos", "LODOS"], ["Poyraz", "POYRAZ"], ["Sünger", "SÜNGER"], ["İnci", "İNCİ"], ["Kum", "KUM"],
];
const NAME_B: readonly (readonly [string, string])[] = [
  ["ada", "ADA"], ["burun", "BURUN"], ["koy", "KOY"], ["liman", "LİMAN"], ["kaya", "KAYA"], ["yalı", "YALI"],
  ["tepe", "TEPE"], ["köy", "KÖY"], ["pınar", "PINAR"], ["dere", "DERE"], ["ova", "OVA"], ["kale", "KALE"],
];

export const PAFTA_TRAIT_TYPES = ["Sheet", "Terrain", "Relief", "Settlement", "Landmark", "Palette", "Landform", "Rarity"] as const;
export type PaftaTraitType = (typeof PAFTA_TRAIT_TYPES)[number];

/** pafta.gno ParamsSchema, byte for byte. */
export const PAFTA_PARAMS_SCHEMA =
  `{"type":"object","properties":{` +
  `"palette":{"type":"string","title":"Palette","enum":["Seeded","Survey","Atlas","Admiralty","Antique"],"default":"Seeded"},` +
  `"landform":{"type":"string","title":"Landform","enum":["Seeded","Island","Archipelago","Mainland Coast","Inland Sea"],` +
  `"default":"Seeded"}}}`;

/** Canonical form of the defaults; renders exactly like "". */
export const PAFTA_DEFAULT_PARAMS = `{"palette":"Seeded","landform":"Seeded"}`;

export interface PaftaConfig {
  palette: number; // -1: from the map seed
  landform: number; // -1: from the map seed
}

/** pafta.gno ParseParams: "" or the canonical JSON Studio sends, nothing else. */
export function parsePaftaParams(params: string): PaftaConfig | null {
  if (params === "") return { palette: -1, landform: -1 };
  const m = /^\{"palette":"([^"]*)","landform":"([^"]*)"\}$/.exec(params);
  if (!m) return null;
  const p = m[1] === "Seeded" ? -1 : PALETTE_OPTS.findIndex((o) => o[0] === m[1]);
  const l = m[2] === "Seeded" ? -1 : LANDFORMS.findIndex((o) => o[0] === m[2]);
  if ((p < 0 && m[1] !== "Seeded") || (l < 0 && m[2] !== "Seeded")) return null;
  return { palette: p, landform: l };
}

export function validatePaftaParams(params: string): boolean {
  return parsePaftaParams(params) !== null;
}

function config(params: string): PaftaConfig {
  const cfg = parsePaftaParams(params);
  if (!cfg) throw new Error(`pafta: params must be "" or {"palette":<enum>,"landform":<enum>} without spaces`);
  return cfg;
}

// --- placement -------------------------------------------------------------------

/** Where a token lies: the map it belongs to and its sheet (0..255, row-major). */
export interface PaftaPlace {
  mapSeed: string;
  tile: number;
}

/** "A1" … "P16": row letter + column number. */
export function sheetCode(tile: number): string {
  return String.fromCharCode(65 + div(tile, PAFTA_SIDE)) + String((tile % PAFTA_SIDE) + 1);
}

/**
 * The placement of a seed without a collection (core.RenderWith, Studio,
 * the registration sample): a sheet of the seed's own map, drawn among the
 * sheets with land at their centre (any sheet when the map has none).
 */
export function paftaStandalonePlace(seed: string, params = ""): PaftaPlace {
  const mask = landMask(mapInfo(seed, config(params)));
  const tiles: number[] = [];
  for (let t = 0; t < PAFTA_SHEETS; t++) if (mask[t]) tiles.push(t);
  const v = new Rng(seed + "|place").next();
  if (tiles.length === 0) return { mapSeed: seed, tile: reduce(v, PAFTA_SHEETS) };
  return { mapSeed: seed, tile: tiles[reduce(v, tiles.length)]! };
}

export const PAFTA_MAP_DOMAIN = "art|pafta|map|v1|";
export const PAFTA_PERM_DOMAIN = "art|pafta|perm|v1|";

/** The collection's map seed; salt = core.Salt(cid) (exists only once Final). */
export const paftaMapSeed = (cid: string, salt: string) => sha256Hex(`${PAFTA_MAP_DOMAIN}${cid}|${salt}`);
/** The collection's sheet permutation key. */
export const paftaPermKey = (cid: string, salt: string) => sha256Hex(`${PAFTA_PERM_DOMAIN}${cid}|${salt}`);

/** Token `tid` (1..256) of a Final collection: art.Placement in Gno. */
export async function paftaPlacement(cid: string, tid: number, salt: string): Promise<PaftaPlace> {
  if (!Number.isInteger(tid) || tid < 1 || tid > PAFTA_SHEETS) throw new RangeError("pafta: token id must be 1..256");
  const [mapSeed, key] = await Promise.all([paftaMapSeed(cid, salt), paftaPermKey(cid, salt)]);
  return { mapSeed, tile: await permute(key, PAFTA_SHEETS, tid - 1) };
}

// --- the map ---------------------------------------------------------------------

interface MapInfo {
  sh: number; // relief hash key
  sh2: number; // forest hash key
  palette: number;
  landform: number;
  dir: number; // Mainland Coast: side the land lies on
  nameA: number;
  nameB: number;
}

function mapInfo(mapSeed: string, cfg: PaftaConfig): MapInfo {
  const r = new Rng(mapSeed + "|map");
  // Draw order is part of the contract; params override after the draws.
  const sh = r.u32();
  const sh2 = r.u32();
  let palette = pick(r, PALETTE_OPTS);
  let landform = pick(r, LANDFORMS);
  const dir = r.intn(4);
  const nameA = r.intn(NAME_A.length);
  const nameB = r.intn(NAME_B.length);
  if (cfg.palette >= 0) palette = cfg.palette;
  if (cfg.landform >= 0) landform = cfg.landform;
  return { sh, sh2, palette, landform, dir, nameA, nameB };
}

function hash32(sh: number, o: number, ix: number, iy: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(o + 1, 1442695041)) ^ sh;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Octaves: cell size, amplitude, octave id. */
type Oct = readonly [number, number, number];
const RELIEF: readonly Oct[] = [[96, 1000, 0], [48, 640, 1], [24, 420, 2], [12, 240, 3], [6, 110, 4], [3, 45, 8]];
const MOIST: readonly Oct[] = [[32, 1000, 5], [16, 500, 6], [8, 220, 7]];

/**
 * Value noise (smoothstep, Q10) summed over octaves at the points
 * (x0 + i*step, y0 + j*step), i < nx, j < ny; coordinates >= 0. Node values
 * are scaled by the octave's amplitude first (pafta.gno blends separably; the
 * result is the same integer).
 */
function noiseGrid(sh: number, octs: readonly Oct[], x0: number, y0: number, step: number, nx: number, ny: number): number[] {
  const out = new Array<number>(nx * ny).fill(0);
  const smooth = (g: number, S: number) => {
    const t = div((g - div(g, S) * S) * 1024, S);
    return div(t * t * (3072 - 2 * t), 1048576);
  };
  for (const [S, amp, o] of octs) {
    const node = (ix: number, iy: number) => fdiv(((hash32(sh, o, ix, iy) % 2001) - 1000) * amp, 1000);
    for (let j = 0; j < ny; j++) {
      const gy = y0 + j * step;
      const iy = div(gy, S);
      const sy = smooth(gy, S);
      for (let i = 0; i < nx; i++) {
        const gx = x0 + i * step;
        const ix = div(gx, S);
        const sx = smooth(gx, S);
        const v00 = node(ix, iy);
        const v01 = node(ix, iy + 1);
        const a0 = v00 * 1024 + (node(ix + 1, iy) - v00) * sx;
        const a1 = v01 * 1024 + (node(ix + 1, iy + 1) - v01) * sx;
        out[j * nx + i]! += fdiv(a0 * 1024 + (a1 - a0) * sy, 1048576);
      }
    }
  }
  return out;
}

/** The landform's large-scale shape at world lattice point (gx, gy). */
function falloff(mi: MapInfo, gx: number, gy: number): number {
  const dx = gx - div(WORLD, 2);
  const dy = gy - div(WORLD, 2);
  const d2 = dx * dx + dy * dy;
  switch (mi.landform) {
    case LF_ISLAND:
      return 700 - div(d2 * 1400, 36864);
    case LF_ARCHIPELAGO:
      return 60 - div(d2 * 700, 36864);
    case LF_COAST: {
      let t = gx;
      let u = gy;
      if (mi.dir === 1) t = WORLD - gx;
      if (mi.dir === 2) {
        t = gy;
        u = gx;
      }
      if (mi.dir === 3) {
        t = WORLD - gy;
        u = gx;
      }
      const du = u - div(WORLD, 2);
      return 1000 - fdiv(t * 2000, WORLD) - div(du * du * 500, 36864);
    }
    default:
      return -850 + div(d2 * 1500, 36864);
  }
}

/** Elevation lattice of sheet (sx, sy): SPAN × SPAN points, i, j in -1 .. G+1. */
function relief(mi: MapInfo, sx: number, sy: number): number[] {
  const gx0 = sx * G - 1;
  const gy0 = sy * G - 1;
  const e = noiseGrid(mi.sh, RELIEF, gx0 + OFF, gy0 + OFF, 1, SPAN, SPAN);
  for (let j = 0; j < SPAN; j++) for (let i = 0; i < SPAN; i++) e[j * SPAN + i]! += falloff(mi, gx0 + i, gy0 + j);
  return e;
}

/** Forest field: >= 0 inside woodland (moist ground between 40 and 1100 m). */
function woodland(mi: MapInfo, sx: number, sy: number, e: readonly number[]): number[] {
  const m = noiseGrid(mi.sh2, MOIST, sx * G - 1 + OFF, sy * G - 1 + OFF, 1, SPAN, SPAN);
  const f: number[] = [];
  for (let k = 0; k < SPAN * SPAN; k++) {
    const v = e[k]!;
    let x = m[k]! - 220;
    if (v - 40 < x) x = v - 40;
    if (1100 - v < x) x = 1100 - v;
    f.push(x);
  }
  return f;
}

/**
 * Hill shading field (light from the north-west): >= 0 on land whose slope
 * turns away from the light. A central difference over the global lattice,
 * so it joins across sheets.
 */
function hillShade(e: readonly number[]): number[] {
  const f = new Array<number>(SPAN * SPAN).fill(-1);
  for (let j = 0; j <= G; j++) {
    for (let i = 0; i <= G; i++) {
      const d = e[at(i - 1, j - 1)]! - e[at(i + 1, j + 1)]! - 70;
      const v = e[at(i, j)]!;
      f[at(i, j)] = d < v ? d : v;
    }
  }
  return f;
}

/** Land (true) or sea at the centre of each of the 256 sheets (the index map), from the three coarsest octaves. */
function landMask(mi: MapInfo): boolean[] {
  const n = noiseGrid(mi.sh, RELIEF.slice(0, 3), G / 2 + OFF, G / 2 + OFF, G, PAFTA_SIDE, PAFTA_SIDE);
  const out: boolean[] = [];
  for (let t = 0; t < PAFTA_SHEETS; t++) {
    out.push(n[t]! + falloff(mi, G / 2 + (t % PAFTA_SIDE) * G, G / 2 + div(t, PAFTA_SIDE) * G) >= 0);
  }
  return out;
}

// --- sheet analysis (traits) ---------------------------------------------------

interface Survey {
  mi: MapInfo;
  tile: number;
  sx: number;
  sy: number;
  e: number[];
  emin: number; // over the sheet's own lattice (0 .. G)
  emax: number;
  terrain: string;
  relief: string;
  peak: number; // lattice index of the highest interior point, -1 when below 300 m
  settle: number; // -1: none
  settleKind: string;
  mark: number; // landmark kind (LM_*)
  markAt: number; // -1: none
  score: number;
  rarity: string;
}

const at = (i: number, j: number) => (j + 1) * SPAN + i + 1;

function coastal(e: readonly number[], i: number, j: number): boolean {
  return e[at(i - 1, j)]! < 0 || e[at(i + 1, j)]! < 0 || e[at(i, j - 1)]! < 0 || e[at(i, j + 1)]! < 0;
}

function survey(seed: string, cfg: PaftaConfig, place: PaftaPlace): Survey {
  const mi = mapInfo(place.mapSeed, cfg);
  const tile = place.tile;
  const sx = tile % PAFTA_SIDE;
  const sy = div(tile, PAFTA_SIDE);
  const e = relief(mi, sx, sy);
  let emin = 1 << 30;
  let emax = -(1 << 30);
  let borderLand = false;
  let borderSea = false;
  for (let j = 0; j <= G; j++) {
    for (let i = 0; i <= G; i++) {
      const v = e[at(i, j)]!;
      if (v < emin) emin = v;
      if (v > emax) emax = v;
      if (i === 0 || j === 0 || i === G || j === G) {
        if (v >= 0) borderLand = true;
        else borderSea = true;
      }
    }
  }
  let terrain = "Coast";
  if (emax < 0) terrain = "Open Sea";
  else if (emin >= 0) terrain = "Inland";
  else if (!borderLand) terrain = "Islet";
  else if (!borderSea) terrain = "Lake";
  let rel = "High Peaks";
  if (emax < -600) rel = "Deep Water";
  else if (emax < -150) rel = "Open Water";
  else if (emax < 0) rel = "Shoals";
  else if (emax < 300) rel = "Lowland";
  else if (emax < 800) rel = "Hills";
  else if (emax < 1200) rel = "Uplands";
  else if (emax < 1800) rel = "Mountains";

  // highest interior point (labels stay inside the sheet)
  let peak = -1;
  let pv = 300;
  for (let j = 2; j <= G - 2; j++) {
    for (let i = 2; i <= G - 2; i++) {
      if (e[at(i, j)]! > pv) {
        pv = e[at(i, j)]!;
        peak = at(i, j);
      }
    }
  }

  const T = new Rng(seed + "|traits");
  // Draw order is part of the contract: every draw is taken, used or not.
  const kind = pick(T, SETTLE_KINDS);
  const sPick = T.next();
  const mark = pick(T, LANDMARKS);
  const mPick = T.next();

  const towns: number[] = [];
  for (let j = 2; j <= G - 2; j++) {
    for (let i = 2; i <= G - 2; i++) {
      const v = e[at(i, j)]!;
      if (v >= 20 && v <= 300) towns.push(at(i, j));
    }
  }
  let settle = -1;
  let settleKind = "None";
  const si = reduce(sPick, towns.length);
  if (si >= 0) {
    settle = towns[si]!;
    const ti = (settle % SPAN) - 1;
    const tj = div(settle, SPAN) - 1;
    settleKind = SETTLE_KINDS[kind]![0];
    if (kind !== S_HAMLET && coastal(e, ti, tj)) settleKind = "Port";
  }

  let markAt = -1;
  let markKind = LM_NONE;
  if (mark !== LM_NONE) {
    const cands: number[] = [];
    for (let j = 2; j <= G - 2; j++) {
      for (let i = 2; i <= G - 2; i++) {
        const k = at(i, j);
        const v = e[k]!;
        if (settle >= 0) {
          const di = i - ((settle % SPAN) - 1);
          const dj = j - (div(settle, SPAN) - 1);
          if (dj >= -2 && dj <= 2 && di >= -8 && di <= 8) continue;
        }
        if (peak >= 0) {
          const di = i - ((peak % SPAN) - 1);
          const dj = j - (div(peak, SPAN) - 1);
          if (dj >= -1 && dj <= 1 && di >= -2 && di <= 4) continue;
        }
        let ok = false;
        if (mark === LM_LIGHTHOUSE) ok = v >= 0 && v <= 150 && coastal(e, i, j);
        else if (mark === LM_WRECK) ok = v < -120;
        else if (mark === LM_CASTLE) ok = v >= 250;
        else if (mark === LM_RUINS) ok = v >= 0 && v <= 800;
        else if (mark === LM_WINDMILL) ok = v >= 30 && v <= 500;
        else ok = v >= 0;
        if (ok) cands.push(k);
      }
    }
    const mi2 = reduce(mPick, cands.length);
    if (mi2 >= 0) {
      markAt = cands[mi2]!;
      markKind = mark;
    }
  }

  let score = 0;
  if (terrain === "Islet" || terrain === "Lake") score += 4;
  else if (terrain === "Open Sea" || terrain === "Coast") score += 1;
  if (rel === "High Peaks") score += 3;
  else if (rel === "Mountains") score += 2;
  else if (rel === "Uplands" || rel === "Deep Water") score += 1;
  if (markKind === LM_TREASURE) score += 5;
  else if (markKind === LM_LIGHTHOUSE || markKind === LM_WRECK || markKind === LM_CASTLE) score += 3;
  else if (markKind !== LM_NONE) score += 2;
  if (settleKind === "Port" || settleKind === "Town") score += 1;
  let rarity = "Common";
  if (score >= 9) rarity = "Mythic";
  else if (score >= 7) rarity = "Legendary";
  else if (score >= 5) rarity = "Rare";
  else if (score >= 3) rarity = "Uncommon";

  return {
    mi, tile, sx, sy, e, emin, emax, terrain, relief: rel, peak, settle, settleKind,
    mark: markKind, markAt, score, rarity,
  };
}

export type PaftaTraits = Record<PaftaTraitType, string>;

function traitsOf(s: Survey): PaftaTraits {
  return {
    Sheet: sheetCode(s.tile),
    Terrain: s.terrain,
    Relief: s.relief,
    Settlement: s.settleKind,
    Landmark: LANDMARKS[s.mark]![0],
    Palette: PALETTES[s.mi.palette]!.name,
    Landform: LANDFORMS[s.mi.landform]![0],
    Rarity: s.rarity,
  };
}

/** Traits of a placed sheet (core's TokenTraits for a Final collection). */
export function paftaSheetTraits(seed: string, params: string, place: PaftaPlace): PaftaTraits {
  return traitsOf(survey(seed, config(params), place));
}

/** Traits without a collection (= core.EngineTraits / TraitsWith). */
export function paftaTraits(seed: string, params = ""): PaftaTraits {
  return paftaSheetTraits(seed, params, paftaStandalonePlace(seed, params));
}

/** "Sheet=…;Terrain=…;…;Rarity=…" in manifest order (the golden-vector form). */
export function paftaTraitString(seed: string, params = "", place?: PaftaPlace): string {
  const t = place ? paftaSheetTraits(seed, params, place) : paftaTraits(seed, params);
  return PAFTA_TRAIT_TYPES.map((k) => `${k}=${t[k]}`).join(";");
}

export interface PaftaTrait {
  trait_type: PaftaTraitType;
  value: string;
}

export function paftaTraitList(seed: string, params = "", place?: PaftaPlace): PaftaTrait[] {
  const t = place ? paftaSheetTraits(seed, params, place) : paftaTraits(seed, params);
  return PAFTA_TRAIT_TYPES.map((k) => ({ trait_type: k, value: t[k] }));
}

// --- marching squares ------------------------------------------------------------

/**
 * edgeCut: offset (1..C-1) of level T's crossing on the edge from value a to value b.
 * It never lands on a corner: a crossing rounded onto a cell corner would put
 * a sliver of one sheet's polygon on the shared edge where its neighbour has
 * none.
 */
function edgeCut(a: number, b: number, T: number): number {
  let num = (T - a) * C;
  let den = b - a;
  if (den < 0) {
    num = -num;
    den = -den;
  }
  const r = div(2 * num + den, 2 * den);
  return r < 1 ? 1 : r > C - 1 ? C - 1 : r;
}

/** Polyline (or, with fill, polygon) in relative form; zero moves dropped. */
function relPath(xs: readonly number[], ys: readonly number[]): string {
  let px = xs[0]!;
  let py = ys[0]!;
  let d = "M" + px + " " + py;
  let first = true;
  for (let k = 1; k < xs.length; k++) {
    const dx = xs[k]! - px;
    const dy = ys[k]! - py;
    if (dx === 0 && dy === 0) continue;
    d += (first ? "l" : " ") + dx + " " + dy;
    first = false;
    px = xs[k]!;
    py = ys[k]!;
  }
  return d;
}

/**
 * The area where e >= T (above) or e < T (below) on the sheet's own cells:
 * row runs of full cells plus one polygon per partial cell, all clockwise, in
 * one path (the fill rule never sees a seam). Crossing points are computed
 * from the edge's canonical end, so neighbouring cells (and neighbouring
 * sheets) put them in the same place.
 */
function region(e: readonly number[], T: number, above: boolean): string {
  const ins = (v: number) => (above ? v >= T : v < T);
  let d = "";
  for (let j = 0; j < G; j++) {
    let run = -1;
    for (let i = 0; i <= G; i++) {
      let full = false;
      let c0 = false, c1 = false, c2 = false, c3 = false;
      if (i < G) {
        c0 = ins(e[at(i, j)]!);
        c1 = ins(e[at(i + 1, j)]!);
        c2 = ins(e[at(i + 1, j + 1)]!);
        c3 = ins(e[at(i, j + 1)]!);
        full = c0 && c1 && c2 && c3;
      }
      if (full && run < 0) run = i;
      if (!full && run >= 0) {
        d += "M" + run * C + " " + j * C + "h" + (i - run) * C + "v" + C + "h" + (run - i) * C;
        run = -1;
      }
      if (i < G && !full && (c0 || c1 || c2 || c3)) d += cellPoly(e, T, above, i, j, c0, c1, c2, c3);
    }
  }
  return d;
}

function cellPoly(e: readonly number[], T: number, above: boolean, i: number, j: number,
  c0: boolean, c1: boolean, c2: boolean, c3: boolean): string {
  const v0 = e[at(i, j)]!;
  const v1 = e[at(i + 1, j)]!;
  const v2 = e[at(i + 1, j + 1)]!;
  const v3 = e[at(i, j + 1)]!;
  const x = i * C;
  const y = j * C;
  // corners P0..P3 (clockwise from top-left) and edge crossings X0..X3
  const px = [x, x + C, x + C, x];
  const py = [y, y, y + C, y + C];
  // a crossing exists only where the inside test changes along the edge
  const qx = [c0 !== c1 ? x + edgeCut(v0, v1, T) : x, x + C, c3 !== c2 ? x + edgeCut(v3, v2, T) : x, x];
  const qy = [y, c1 !== c2 ? y + edgeCut(v1, v2, T) : y, y + C, c0 !== c3 ? y + edgeCut(v0, v3, T) : y];
  const c = [c0, c1, c2, c3];
  const saddleA = c0 && c2 && !c1 && !c3;
  const saddleB = c1 && c3 && !c0 && !c2;
  if (saddleA || saddleB) {
    const sum = v0 + v1 + v2 + v3;
    const centre = above ? sum >= 4 * T : sum < 4 * T;
    if (!centre) {
      if (saddleA) {
        return relPath([px[0]!, qx[0]!, qx[3]!], [py[0]!, qy[0]!, qy[3]!]) +
          relPath([qx[1]!, px[2]!, qx[2]!], [qy[1]!, py[2]!, qy[2]!]);
      }
      return relPath([qx[0]!, px[1]!, qx[1]!], [qy[0]!, py[1]!, qy[1]!]) +
        relPath([qx[2]!, px[3]!, qx[3]!], [qy[2]!, py[3]!, qy[3]!]);
    }
  }
  const xs: number[] = [];
  const ys: number[] = [];
  for (let k = 0; k < 4; k++) {
    if (c[k]) {
      xs.push(px[k]!);
      ys.push(py[k]!);
    }
    if (c[k] !== c[(k + 1) % 4]) {
      xs.push(qx[k]!);
      ys.push(qy[k]!);
    }
  }
  return xs.length >= 3 ? relPath(xs, ys) : "";
}

const HN = (SPAN - 1) * SPAN; // horizontal edges; vertical edges follow

/**
 * Iso-line of level T over the sheet and its one-cell margin (so strokes that
 * cross an edge are drawn identically by both sheets), chained into
 * polylines.
 */
function contour(e: readonly number[], T: number): string {
  const ex: number[] = new Array<number>(2 * HN).fill(0);
  const ey: number[] = new Array<number>(2 * HN).fill(0);
  const segA: number[] = [];
  const segB: number[] = [];
  const crossings: number[] = [0, 0, 0, 0];
  for (let lj = 0; lj < SPAN - 1; lj++) {
    for (let li = 0; li < SPAN - 1; li++) {
      const v0 = e[lj * SPAN + li]!;
      const v1 = e[lj * SPAN + li + 1]!;
      const v2 = e[(lj + 1) * SPAN + li + 1]!;
      const v3 = e[(lj + 1) * SPAN + li]!;
      const c0 = v0 >= T, c1 = v1 >= T, c2 = v2 >= T, c3 = v3 >= T;
      if (c0 === c1 && c1 === c2 && c2 === c3) continue;
      const x = (li - 1) * C;
      const y = (lj - 1) * C;
      const id0 = lj * (SPAN - 1) + li;
      const id1 = HN + lj * SPAN + li + 1;
      const id2 = (lj + 1) * (SPAN - 1) + li;
      const id3 = HN + lj * SPAN + li;
      let n = 0;
      if (c0 !== c1) {
        ex[id0] = x + edgeCut(v0, v1, T);
        ey[id0] = y;
        crossings[n++] = id0;
      }
      if (c1 !== c2) {
        ex[id1] = x + C;
        ey[id1] = y + edgeCut(v1, v2, T);
        crossings[n++] = id1;
      }
      if (c2 !== c3) {
        ex[id2] = x + edgeCut(v3, v2, T);
        ey[id2] = y + C;
        crossings[n++] = id2;
      }
      if (c3 !== c0) {
        ex[id3] = x;
        ey[id3] = y + edgeCut(v0, v3, T);
        crossings[n++] = id3;
      }
      if (n === 2) {
        segA.push(crossings[0]!);
        segB.push(crossings[1]!);
        continue;
      }
      // saddle: the centre decides which corners are joined (as region())
      const centre = v0 + v1 + v2 + v3 >= 4 * T;
      if (c0 === centre) {
        // (c0 inside and centre inside) or (both outside): cut off c1 and c3
        segA.push(id0, id2);
        segB.push(id1, id3);
      } else {
        segA.push(id3, id1);
        segB.push(id0, id2);
      }
    }
  }
  const ns = segA.length;
  if (ns === 0) return "";
  const adj1: number[] = new Array<number>(2 * HN).fill(-1);
  const adj2: number[] = new Array<number>(2 * HN).fill(-1);
  for (let s = 0; s < ns; s++) {
    for (const id of [segA[s]!, segB[s]!]) {
      if (adj1[id] === -1) adj1[id] = s;
      else adj2[id] = s;
    }
  }
  const used: boolean[] = new Array<boolean>(ns).fill(false);
  const nextFrom = (id: number): number => {
    const a = adj1[id]!;
    if (a >= 0 && !used[a]) return a;
    const b = adj2[id]!;
    if (b >= 0 && !used[b]) return b;
    return -1;
  };
  let d = "";
  for (let s = 0; s < ns; s++) {
    if (used[s]) continue;
    used[s] = true;
    const fwd: number[] = [segA[s]!, segB[s]!];
    let cur = segB[s]!;
    for (;;) {
      const t = nextFrom(cur);
      if (t < 0) break;
      used[t] = true;
      cur = segA[t] === cur ? segB[t]! : segA[t]!;
      fwd.push(cur);
    }
    const back: number[] = [];
    cur = segA[s]!;
    for (;;) {
      const t = nextFrom(cur);
      if (t < 0) break;
      used[t] = true;
      cur = segA[t] === cur ? segB[t]! : segA[t]!;
      back.push(cur);
    }
    const xs: number[] = [];
    const ys: number[] = [];
    for (let k = back.length - 1; k >= 0; k--) {
      xs.push(ex[back[k]!]!);
      ys.push(ey[back[k]!]!);
    }
    for (const id of fwd) {
      xs.push(ex[id]!);
      ys.push(ey[id]!);
    }
    d += relPath(xs, ys);
  }
  return d;
}

// --- rendering -------------------------------------------------------------------

function nameOf(a: number, b: number): string {
  return NAME_A[a]![0] + NAME_B[b]![0];
}

/** Grid number of line k (0..4) of sheet column or row c. */
const gridNo = (c: number, k: number) => String(10 + c * 4 + k);

function neighbour(sx: number, sy: number): string {
  if (sx < 0 || sy < 0 || sx >= PAFTA_SIDE || sy >= PAFTA_SIDE) return "—";
  return sheetCode(sy * PAFTA_SIDE + sx);
}

/** The full sheet of a placed token (core's TokenURI for a Final collection). */
export function paftaSheetSvg(seed: string, params: string, place: PaftaPlace): string {
  const s = survey(seed, config(params), place);
  const mi = s.mi;
  const P = PALETTES[mi.palette]!;
  const e = s.e;
  const R = new Rng(seed + "|art"); // separate stream: art draws never shift the traits
  const na = R.intn(NAME_A.length);
  const nb = R.intn(NAME_B.length);

  // --- map layers
  let emin = 1 << 30;
  let emax = -(1 << 30);
  for (const v of e) {
    if (v < emin) emin = v;
    if (v > emax) emax = v;
  }
  const deep = region(e, -300, false);
  const land = region(e, 0, true);
  const t1 = region(e, 500, true);
  const t2 = region(e, 1000, true);
  const t3 = region(e, 1500, true);
  const coast = emin < 0 && emax >= 0 ? contour(e, 0) : "";
  let forest = "";
  if (emax >= 40) forest = region(woodland(mi, s.sx, s.sy, e), 0, true);
  let bathy = "";
  let minor = "";
  let major = "";
  for (let L = -1500; L <= 2900; L += 100) {
    if (L === 0 || L < emin || L > emax) continue;
    if (L < 0 && L % 300 !== 0) continue;
    const d = contour(e, L);
    if (L < 0) bathy += d;
    else if (L % 500 === 0) major += d;
    else minor += d;
  }

  let defs = '<defs><clipPath id="mc"><rect width="480" height="480"/></clipPath>' +
    '<filter id="pg" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="' +
    (s.tile + 1) + '"/><feColorMatrix values="0 0 0 0 .35 0 0 0 0 .28 0 0 0 0 .2 0 0 0 -1.6 .78"/></filter>';
  if (t3) {
    defs += '<pattern id="ph" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M-2 2l4-4M0 8l8-8M6 10l4-4" stroke="' +
      P.hatch + '" stroke-width=".8"/></pattern><path id="hi" d="' + t3 + '"/>';
  }
  if (forest) {
    defs += '<pattern id="pf" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="' +
      P.forest + '"/><path d="M3 2.4a1.8 1.8 0 1 0 .1 0M9 8.4a1.8 1.8 0 1 0 .1 0" fill="' + P.tree + '"/></pattern>';
  }
  if (coast) defs += '<path id="k" d="' + coast + '"/>';
  defs += "</defs>";

  let map = '<rect width="480" height="480" fill="' + P.sea + '"/>';
  if (deep) map += '<path d="' + deep + '" fill="' + P.deep + '"/>';
  if (coast) {
    map += '<use href="#k" fill="none" stroke="' + P.wl + '" stroke-width="13"/>' +
      '<use href="#k" fill="none" stroke="' + P.sea + '" stroke-width="10"/>' +
      '<use href="#k" fill="none" stroke="' + P.wl + '" stroke-width="6"/>';
  }
  if (land) map += '<path d="' + land + '" fill="' + P.t0 + '"/>';
  if (forest) map += '<path d="' + forest + '" fill="url(#pf)"/>';

  if (t1) map += '<path d="' + t1 + '" fill="' + P.t1 + '"/>';
  if (t2) map += '<path d="' + t2 + '" fill="' + P.t2 + '"/>';
  if (t3) map += '<use href="#hi" fill="' + P.t3 + '"/><use href="#hi" fill="url(#ph)"/>';
  if (emax >= 0) {
    const dark = region(hillShade(e), 0, true);
    if (dark) map += '<path d="' + dark + '" fill="' + P.ink + '" fill-opacity=".11"/>';
  }
  if (bathy) map += '<path d="' + bathy + '" fill="none" stroke="' + P.bathy + '" stroke-width=".7"/>';
  if (minor) map += '<path d="' + minor + '" fill="none" stroke="' + P.contour + '" stroke-width=".6"/>';
  if (major) map += '<path d="' + major + '" fill="none" stroke="' + P.index + '" stroke-width="1.3"/>';
  if (coast) map += '<use href="#k" fill="none" stroke="' + P.coast + '" stroke-width="1.6"/>';
  map += '<path d="M120 0V480M240 0V480M360 0V480M0 120H480M0 240H480M0 360H480" stroke="' + P.grid +
    '" stroke-opacity=".22" stroke-width=".7"/>';

  // soundings: a global choice, so they never depend on the token
  let snd = "";
  for (let j = 2; j <= G - 2; j++) {
    for (let i = 2; i <= G - 2; i++) {
      const v = e[at(i, j)]!;
      if (v < -80 && hash32(mi.sh, 9, s.sx * G + i + OFF, s.sy * G + j + OFF) % 29 === 0) {
        snd += '<text x="' + i * C + '" y="' + (j * C + 3) + '">' + -v + "</text>";
      }
    }
  }
  if (snd) {
    map += '<g font-family="Georgia, serif" font-size="8" font-style="italic" text-anchor="middle" fill="' + P.bathy + '">' +
      snd + "</g>";
  }

  // token marks
  let marks = "";
  if (s.peak >= 0) {
    const x = ((s.peak % SPAN) - 1) * C;
    const y = (div(s.peak, SPAN) - 1) * C;
    marks += '<path d="M' + x + " " + (y - 6) + 'l6 10h-12z" fill="' + P.ink + '"/><text x="' + (x + 9) + '" y="' + (y + 4) +
      '" font-size="10">' + e[s.peak] + "</text>";
  }
  let sheetName = "";
  if (s.settle >= 0) {
    const i = (s.settle % SPAN) - 1;
    const j = div(s.settle, SPAN) - 1;
    const x = i * C;
    const y = j * C;
    sheetName = nameOf(na, nb);
    let n = 2;
    if (s.settleKind === "Village") n = 4;
    if (s.settleKind === "Port") n = 5;
    if (s.settleKind === "Town") n = 7;
    let blocks = "";
    for (let k = 0; k < n; k++) {
      const bx = x + R.between(-9, 5);
      const by = y + R.between(-8, 4);
      const w = R.between(3, 6);
      blocks += "M" + bx + " " + by + "h" + w + "v" + w + "h" + -w;
    }
    if (s.settleKind === "Port") {
      // pier towards the first neighbouring sea point (E, S, W, N)
      let dx = 0;
      let dy = -1;
      if (e[at(i + 1, j)]! < 0) {
        dx = 1;
        dy = 0;
      } else if (e[at(i, j + 1)]! < 0) {
        dy = 1;
      } else if (e[at(i - 1, j)]! < 0) {
        dx = -1;
        dy = 0;
      }
      marks += '<path d="M' + x + " " + y + "l" + dx * 16 + " " + dy * 16 + "m" + (dy * 5) + " " + (dx * 5) + "l" + (-dy * 10) + " " +
        (-dx * 10) + '" fill="none" stroke="' + P.ink + '" stroke-width="1.6"/>';
    }
    if (s.settleKind === "Town") {
      marks += '<circle cx="' + x + '" cy="' + y + '" r="15" fill="none" stroke="' + P.red + '" stroke-width=".8" stroke-dasharray="2 2"/>';
    }
    marks += '<path d="' + blocks + '" fill="' + P.red + '"/>';
    const right = x <= 330;
    marks += '<text x="' + (right ? x + 13 : x - 13) + '" y="' + (y + 4) + '" font-size="12" font-style="italic"' +
      (right ? "" : ' text-anchor="end"') + ">" + sheetName + "</text>";
  } else if (s.terrain === "Open Sea") {
    sheetName = NAME_A[na]![0] + " Denizi";
  } else {
    sheetName = nameOf(na, nb) + " Dağları";
  }
  if (s.markAt >= 0) {
    const x = ((s.markAt % SPAN) - 1) * C;
    const y = (div(s.markAt, SPAN) - 1) * C;
    if (s.mark === LM_LIGHTHOUSE) {
      marks += '<path d="M' + x + " " + (y - 15) + "v30M" + (x - 15) + " " + y + "h30M" + (x - 10) + " " + (y - 10) + "l20 20M" + (x + 10) +
        " " + (y - 10) + 'l-20 20" stroke="' + P.red + '" stroke-opacity=".7"/><circle cx="' + x + '" cy="' + y + '" r="4" fill="' +
        P.red + '" stroke="' + P.paper + '"/>';
    } else if (s.mark === LM_WRECK) {
      marks += '<path d="M' + (x - 12) + " " + y + "h24M" + x + " " + (y - 8) + "v16M" + (x - 6) + " " + (y - 5) + "v10M" + (x + 6) + " " +
        (y - 5) + 'v10" stroke="' + P.ink + '" stroke-width="1.6"/>';
    } else if (s.mark === LM_CASTLE) {
      marks += '<path d="M' + (x - 9) + " " + (y + 7) + 'v-12h4v4h3v-4h4v4h3v-4h4v12z" fill="' + P.ink + '"/>';
    } else if (s.mark === LM_RUINS) {
      marks += '<path d="M' + (x - 7) + " " + (y + 6) + "h14M" + (x - 5) + " " + (y + 6) + "v-9M" + x + " " + (y + 6) + "v-12M" + (x + 5) +
        " " + (y + 6) + 'v-6" stroke="' + P.ink + '" stroke-width="1.4" stroke-dasharray="3 1"/>';
    } else if (s.mark === LM_WINDMILL) {
      marks += '<path d="M' + (x - 7) + " " + (y - 7) + "l14 14M" + (x + 7) + " " + (y - 7) + 'l-14 14" stroke="' + P.ink +
        '" stroke-width="1.4"/><circle cx="' + x + '" cy="' + y + '" r="2.6" fill="' + P.paper + '" stroke="' + P.ink + '"/>';
    } else {
      if (s.settle >= 0) {
        marks += '<path d="M' + ((s.settle % SPAN) - 1) * C + " " + (div(s.settle, SPAN) - 1) * C + "L" + x + " " + y +
          '" fill="none" stroke="' + P.red + '" stroke-width="1.2" stroke-dasharray="4 4"/>';
      }
      marks += '<path d="M' + (x - 7) + " " + (y - 7) + "l14 14M" + (x + 7) + " " + (y - 7) + 'l-14 14" stroke="' + P.red +
        '" stroke-width="3" stroke-linecap="round"/>';
    }
  }
  if (s.terrain === "Open Sea" && R.intn(3) === 0) {
    // a compass rose on some of the empty water
    const x = R.between(6, 18) * C;
    const y = R.between(6, 18) * C;
    marks += '<g transform="translate(' + x + " " + y + ')" fill="' + P.ink2 + '" fill-opacity=".45"><circle r="22" fill="none" stroke="' +
      P.ink2 + '" stroke-opacity=".6"/><path d="M0-34l3 27 11-21-7 18 27 10-27 3 21 11-18-7-10 27-3-27-11 21 7-18-27-10 27-3-21-11 18 7z"/></g>';
  }
  if (marks) map += '<g font-family="Georgia, serif" fill="' + P.ink + '">' + marks + "</g>";

  // --- index map: the whole collection, one sample per sheet, this sheet in red
  const mask = landMask(mi);
  let md = "";
  for (let b = 0; b < PAFTA_SIDE; b++) {
    let run = -1;
    for (let a = 0; a <= PAFTA_SIDE; a++) {
      const ld = a < PAFTA_SIDE && mask[b * PAFTA_SIDE + a]!;
      if (ld && run < 0) run = a;
      if (!ld && run >= 0) {
        md += "M" + run * 4 + " " + b * 4 + "h" + (a - run) * 4 + "v4h" + (run - a) * 4;
        run = -1;
      }
    }
  }

  // --- the sheet
  const sx = s.sx;
  const sy = s.sy;
  let gridNos = "";
  for (let k = 0; k <= 4; k++) {
    if (k === 2) continue;
    const p = k * 120;
    gridNos += '<text x="' + (OX + p) + '" y="' + (OY - 10) + '">' + gridNo(sx, k) + "</text>" +
      '<text x="' + (OX + p) + '" y="' + (OY + M + 17) + '">' + gridNo(sx, k) + "</text>" +
      '<text x="' + (OX - 10) + '" y="' + (OY + p + 3) + '" text-anchor="end">' + gridNo(PAFTA_SIDE - 1 - sy, 4 - k) + "</text>" +
      '<text x="' + (OX + M + 10) + '" y="' + (OY + p + 3) + '" text-anchor="start">' + gridNo(PAFTA_SIDE - 1 - sy, 4 - k) + "</text>";
  }

  let out = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 660">' + defs +
    '<rect width="560" height="660" fill="' + P.paper + '"/><rect width="560" height="660" filter="url(#pg)"/>' +
    '<g transform="translate(40 96)" clip-path="url(#mc)">' + map + "</g>";
  // neatline and the alternating kilometre border
  out += '<path d="M40 92.5h120m120 0h120M523.5 96v120m0 120v120M40 579.5h120m120 0h120M36.5 96v120m0 120v120" stroke="' + P.ink +
    '" stroke-width="5"/><rect x="33.5" y="89.5" width="493" height="493" fill="none" stroke="' + P.ink + '" stroke-width=".8"/>' +
    '<rect x="39.5" y="95.5" width="481" height="481" fill="none" stroke="' + P.ink + '" stroke-width=".8"/>';
  out += '<g font-family="Georgia, serif" fill="' + P.ink + '">' +
    '<text x="40" y="42" font-size="19" letter-spacing="3">' + NAME_A[mi.nameA]![1] + NAME_B[mi.nameB]![1] + "</text>" +
    '<text x="40" y="64" font-size="12" fill="' + P.ink2 + '">' + sheetName + " · 1:25.000</text>" +
    '<text x="444" y="66" font-size="28" text-anchor="end">' + sheetCode(s.tile) + "</text>" +
    '<g font-size="10" text-anchor="middle"><text x="280" y="' + (OY - 10) + '">' + neighbour(sx, sy - 1) + "</text>" +
    '<text x="280" y="' + (OY + M + 17) + '">' + neighbour(sx, sy + 1) + "</text>" +
    '<text x="' + (OX - 17) + '" y="' + (OY + 243) + '">' + neighbour(sx - 1, sy) + "</text>" +
    '<text x="' + (OX + M + 17) + '" y="' + (OY + 243) + '">' + neighbour(sx + 1, sy) + "</text></g>" +
    '<g font-size="8" fill="' + P.ink2 + '" text-anchor="middle">' + gridNos + "</g>";
  // legend: hypsometric steps, contour interval, scale and north
  out += '<g transform="translate(40 604)"><rect width="22" height="8" fill="' + P.deep + '"/><rect x="22" width="22" height="8" fill="' +
    P.sea + '"/><rect x="44" width="22" height="8" fill="' + P.t0 + '"/><rect x="66" width="22" height="8" fill="' + P.t1 +
    '"/><rect x="88" width="22" height="8" fill="' + P.t2 + '"/><rect x="110" width="22" height="8" fill="' + P.t3 +
    '"/><rect width="132" height="8" fill="none" stroke="' + P.ink + '" stroke-width=".6"/>' +
    '<g font-size="7" text-anchor="middle" fill="' + P.ink2 + '"><text x="22" y="18">-300</text><text x="44" y="18">0</text>' +
    '<text x="66" y="18">500</text><text x="88" y="18">1000</text><text x="110" y="18">1500 m</text></g>' +
    '<text y="38" font-size="9" fill="' + P.ink2 + '">Eş yükselti aralığı 100 m · kalın eğri 500 m</text></g>' +
    '<g transform="translate(400 604)"><path d="M0 0h30v6h-30zM60 0h30v6h-30z" fill="' + P.ink + '"/><rect width="120" height="6" fill="none" stroke="' +
    P.ink + '" stroke-width=".8"/><g font-size="8" text-anchor="middle"><text y="18">0</text><text x="60" y="18">500</text>' +
    '<text x="120" y="18">1 km</text></g></g>' +
    '<g transform="translate(330 620)"><path d="M0-18l7 20-7-6-7 6z"/><text y="14" font-size="10" text-anchor="middle">K</text></g></g>';
  // index map
  out += '<g transform="translate(456 14)"><rect width="64" height="64" fill="' + P.sea + '"/>' +
    (md ? '<path d="' + md + '" fill="' + P.t1 + '"/>' : "") +
    '<rect x="' + sx * 4 + '" y="' + sy * 4 + '" width="4" height="4" fill="' + P.red + '"/><rect width="64" height="64" fill="none" stroke="' +
    P.ink + '" stroke-width=".8"/></g>';
  return out + "</svg>";
}

/** Render(Input{Seed: seed, Params: params}) without a collection (= core.RenderWith). */
export function paftaSvg(seed: string, params = ""): string {
  return paftaSheetSvg(seed, params, paftaStandalonePlace(seed, params));
}

export function render(seedHex: string, params = ""): { svg: string; traits: PaftaTrait[] } {
  return { svg: paftaSvg(seedHex, params), traits: paftaTraitList(seedHex, params) };
}
