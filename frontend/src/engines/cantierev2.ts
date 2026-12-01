/**
 * LOCAL PREVIEW ONLY — a TypeScript port of the Cantiere v2 "Kasaba Dili"
 * engine (realms/p/<ns>/sinopia/art/cantiere/v2, cantiere.gno).
 *
 * Byte-identical with the Gno engine: the RNG is uint64 (BigInt, FNV-1a +
 * splitmix64 as in Cantiere v1), every other value is a small integer and
 * every division goes through fdiv (floor), which the Gno code mirrors.
 * Golden vectors in cantierev2.test.ts are asserted unchanged by the Gno test
 * (cantiere_test.gno TestGoldenVectors).
 *
 * Like Kilim v2 the art reads Input.TokenID: the drawing's title block says
 * "TAV. <n>" (sheet n). Studio renders use TokenID "0" ("PROVA", a proof).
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

const fdiv = (a: number, b: number) => Math.floor(a / b);

type Option = readonly [name: string, weight: number, score: number];

function pick(r: Rng, table: readonly Option[]): number {
  let x = r.intn(table.reduce((s, o) => s + o[1], 0));
  for (let i = 0; i < table.length; i++) {
    x -= table[i]![1];
    if (x < 0) return i;
  }
  return table.length - 1;
}

// --- trait tables ---------------------------------------------------------------

const PLANS: readonly Option[] = [["Hill Town", 28, 0], ["Terraces", 22, 0], ["Courtyard", 18, 0], ["Coast", 16, 1], ["Citadel", 9, 3], ["Ruin", 7, 3]];
const P_HILL = 0, P_TERRACES = 1, P_COURTYARD = 2, P_COAST = 3, P_CITADEL = 4, P_RUIN = 5;
const MATERIALS: readonly Option[] = [["Tufa", 22, 0], ["Brick", 20, 0], ["Travertine", 16, 0], ["Painted Plaster", 20, 0], ["Whitewash", 14, 0], ["Basalt", 8, 2]];
const M_PLASTER = 3, M_WHITEWASH = 4, M_BASALT = 5;
const LIGHTS: readonly Option[] = [["Morning", 28, 0], ["Noon", 24, 0], ["Evening", 30, 0], ["Night", 18, 2]];
const L_MORNING = 0, L_NOON = 1, L_EVENING = 2, L_NIGHT = 3;
const SCAFFOLDS: readonly Option[] = [["None", 24, 0], ["Some", 46, 0], ["Heavy", 30, 1]];
const S_SOME = 1, S_HEAVY = 2;
const LANDMARKS: readonly Option[] = [["Bell Tower", 32, 0], ["Dome", 30, 0], ["Tower", 22, 0], ["Dome and Bell Tower", 10, 1], ["Twin Towers", 6, 2]];
const EVENTS: readonly Option[] = [["None", 58, 0], ["Festival", 12, 2], ["Fog", 12, 2], ["Birds", 12, 2], ["Crane", 6, 3]];
const E_FESTIVAL = 1, E_FOG = 2, E_BIRDS = 3, E_CRANE = 4;
const TIERS: readonly [number, string][] = [[8, "Mythic"], [6, "Legendary"], [4, "Rare"], [2, "Uncommon"]];

export const CANTIEREV2_TRAIT_TYPES = ["Plan", "Material", "Light", "Scaffolding", "Landmark", "Event", "Tallest", "Rarity"] as const;
export type CantiereV2TraitType = (typeof CANTIEREV2_TRAIT_TYPES)[number];
export const CANTIEREV2_RARITY_TIERS = ["Common", "Uncommon", "Rare", "Legendary", "Mythic"] as const;
export const CANTIEREV2_MAX_SVG_BYTES = 28672;

/** cantiere.gno ParamsSchema, byte for byte. */
export const CANTIEREV2_PARAMS_SCHEMA =
  `{"type":"object","properties":{` +
  `"plan":{"type":"string","title":"Plan","enum":["Seeded","Hill Town","Terraces","Courtyard","Coast","Citadel","Ruin"],"default":"Seeded"},` +
  `"material":{"type":"string","title":"Material","enum":["Seeded","Tufa","Brick","Travertine","Painted Plaster","Whitewash","Basalt"],"default":"Seeded"},` +
  `"light":{"type":"string","title":"Light","enum":["Seeded","Morning","Noon","Evening","Night"],"default":"Seeded"}}}`;

/** Canonical form of the defaults; renders exactly like "". */
export const CANTIEREV2_DEFAULT_PARAMS = `{"plan":"Seeded","material":"Seeded","light":"Seeded"}`;

export interface CantiereV2Config {
  plan: number; // -1: seeded
  material: number; // -1: seeded
  light: number; // -1: seeded
}

const enumIndex = (v: string, table: readonly Option[]): number | null =>
  v === "Seeded" ? -1 : ((i) => (i < 0 ? null : i))(table.findIndex((o) => o[0] === v));

/** cantiere.gno ParseParams: "" or the canonical JSON Studio sends, nothing else. */
export function parseCantiereV2Params(params: string): CantiereV2Config | null {
  if (params === "") return { plan: -1, material: -1, light: -1 };
  const m = /^\{"plan":"([^"]*)","material":"([^"]*)","light":"([^"]*)"\}$/.exec(params);
  if (!m) return null;
  const plan = enumIndex(m[1]!, PLANS);
  const material = enumIndex(m[2]!, MATERIALS);
  const light = enumIndex(m[3]!, LIGHTS);
  if (plan === null || material === null || light === null) return null;
  return { plan, material, light };
}

export function validateCantiereV2Params(params: string): boolean {
  return parseCantiereV2Params(params) !== null;
}

function config(params: string): CantiereV2Config {
  const cfg = parseCantiereV2Params(params);
  if (!cfg) throw new Error(`cantierev2: params must be "" or the canonical JSON`);
  return cfg;
}

// --- the town plan (stream seed+"|town"; Traits reads it, never renders) ----------

const N = 6;
const K_HOUSE = 0, K_TOWER = 1, K_DOME = 2, K_BELL = 3, K_ARCADE = 4, K_GARDEN = 5, K_SQUARE = 6, K_SITE = 7, K_WALL = 8, K_WATER = 9;
/** Weighted kinds of the free parcels: house, tower, arcade, garden, square; then site (from the Scaffolding trait). */
const FREE_KINDS = [K_HOUSE, K_TOWER, K_ARCADE, K_GARDEN, K_SQUARE];
const FREE_WEIGHTS = [50, 5, 9, 15, 6];
const SITE_WEIGHT = [0, 9, 20];
/** The landmark kinds, by Landmark trait. */
const LANDMARK_KINDS = [[K_BELL], [K_DOME], [K_TOWER], [K_DOME, K_BELL], [K_TOWER, K_TOWER]];

interface Draw {
  plan: number;
  material: number;
  light: number;
  scaffold: number;
  landmark: number;
  event: number;
  score: number;
}

/** Draw order is part of the contract: changing it changes every token. */
function deriveDraw(seed: string, cfg: CantiereV2Config): Draw {
  const r = new Rng(seed + "|traits");
  let plan = pick(r, PLANS);
  let material = pick(r, MATERIALS);
  let light = pick(r, LIGHTS);
  const scaffold = pick(r, SCAFFOLDS);
  const landmark = pick(r, LANDMARKS);
  const event = pick(r, EVENTS);
  // params override after the draws, so the stream never shifts; a pinned trait scores 0
  let score = SCAFFOLDS[scaffold]![2] + LANDMARKS[landmark]![2] + EVENTS[event]![2];
  if (cfg.plan >= 0) plan = cfg.plan;
  else score += PLANS[plan]![2];
  if (cfg.material >= 0) material = cfg.material;
  else score += MATERIALS[material]![2];
  if (cfg.light >= 0) light = cfg.light;
  else score += LIGHTS[light]![2];
  return { plan, material, light, scaffold, landmark, event, score };
}

interface Town {
  t: number[]; // terrain steps per cell (i*N+j), 0..3
  kind: number[];
  st: number[]; // storeys
  tallest: number;
}

function terrain(plan: number, i: number, j: number): number {
  const d = Math.abs(2 * i - 5) + Math.abs(2 * j - 5);
  const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
  switch (plan) {
    case P_HILL:
    case P_RUIN:
      return clamp(fdiv(2 * (10 - d), 5), 0, 3);
    case P_TERRACES:
      return clamp(fdiv(10 - i - j, 3), 0, 3);
    case P_COAST:
      return i + j >= 8 ? 0 : clamp(fdiv(9 - i - j, 3), 1, 3);
    case P_CITADEL:
      return d <= 4 ? 2 : 1;
    default:
      return 1;
  }
}

function storeys(r: Rng, k: number): number {
  switch (k) {
    case K_HOUSE: return r.between(1, 4);
    case K_TOWER: return r.between(4, 7);
    case K_DOME: return r.between(2, 3);
    case K_BELL: return r.between(5, 7);
    case K_ARCADE: return r.between(2, 3);
    case K_SITE: return r.between(1, 2);
    default: return 0;
  }
}

/** One of the free cells (kind -1) on the highest ground, drawn from r. */
function highest(r: Rng, t: readonly number[], kind: readonly number[], among: readonly number[]): number {
  let best = -1;
  const list: number[] = [];
  for (const c of among) {
    if (kind[c] !== -1) continue;
    if (t[c]! > best) {
      best = t[c]!;
      list.length = 0;
    }
    if (t[c] === best) list.push(c);
  }
  return list.length === 0 ? -1 : list[r.intn(list.length)]!;
}

function buildTown(seed: string, d: Draw): Town {
  const r = new Rng(seed + "|town");
  const t: number[] = [], kind: number[] = [], st: number[] = [], all: number[] = [];
  // fixed parcels: the sea, the courtyard, the citadel's walls and corner towers
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      t.push(terrain(d.plan, i, j));
      all.push(i * N + j);
      const edgeI = i === 0 || i === N - 1, edgeJ = j === 0 || j === N - 1;
      let k = -1, s = 0;
      if (d.plan === P_COAST && i + j >= 8) k = K_WATER;
      else if (d.plan === P_COURTYARD && i >= 2 && i <= 3 && j >= 2 && j <= 3) k = i === j ? K_SQUARE : K_GARDEN;
      else if (d.plan === P_CITADEL && (edgeI || edgeJ)) {
        k = edgeI && edgeJ ? K_TOWER : K_WALL;
        s = edgeI && edgeJ ? 4 : 2;
      }
      kind.push(k);
      st.push(s);
    }
  }
  // the landmark on the highest free ground; a second one beside it
  const lk = LANDMARK_KINDS[d.landmark]!;
  const first = highest(r, t, kind, all);
  kind[first] = lk[0]!;
  st[first] = storeys(r, lk[0]!);
  if (lk.length > 1) {
    const i = fdiv(first, N), j = first % N;
    const nb: number[] = [];
    if (i > 0) nb.push(first - N);
    if (j > 0) nb.push(first - 1);
    if (i < N - 1) nb.push(first + N);
    if (j < N - 1) nb.push(first + 1);
    let second = highest(r, t, kind, nb);
    if (second < 0) second = highest(r, t, kind, all);
    kind[second] = lk[1]!;
    st[second] = lk[1] === K_TOWER ? st[first]! : storeys(r, lk[1]!); // twin towers match
  }
  // the free parcels
  const sw = SITE_WEIGHT[d.scaffold]!;
  let towers = 0, sites = 0;
  for (let c = 0; c < N * N; c++) {
    if (kind[c] !== -1) continue;
    let x = r.intn(85 + sw);
    let k = K_SITE;
    for (let q = 0; q < FREE_KINDS.length; q++) {
      x -= FREE_WEIGHTS[q]!;
      if (x < 0) {
        k = FREE_KINDS[q]!;
        break;
      }
    }
    if (k === K_TOWER && towers++ >= 2) k = K_HOUSE;
    if (k === K_SITE) sites++;
    kind[c] = k;
    st[c] = storeys(r, k);
  }
  // the Scaffolding trait is always visible: Some has a site, Heavy three
  // (front-most houses become sites first)
  const need = d.scaffold === S_HEAVY ? 3 : d.scaffold === S_SOME ? 1 : 0;
  for (let s = 2 * N - 2; s >= 0 && sites < need; s--) {
    for (let i = Math.min(s, N - 1); i >= 0 && s - i < N && sites < need; i--) {
      const c = i * N + s - i;
      if (kind[c] === K_HOUSE) {
        kind[c] = K_SITE;
        st[c] = r.between(1, 2);
        sites++;
      }
    }
  }
  // a ruin keeps a part of its storeys
  let tallest = 0;
  for (let c = 0; c < N * N; c++) {
    if (d.plan === P_RUIN && st[c]! > 1) st[c] = r.between(1, st[c]!);
    if (st[c]! > tallest) tallest = st[c]!;
  }
  return { t, kind, st, tallest };
}

export type CantiereV2Traits = Record<CantiereV2TraitType, string> & { Score: number };

function traitsOf(d: Draw, town: Town): CantiereV2Traits {
  let rarity = "Common";
  for (const [cut, name] of TIERS) {
    if (d.score >= cut) {
      rarity = name;
      break;
    }
  }
  return {
    Plan: PLANS[d.plan]![0],
    Material: MATERIALS[d.material]![0],
    Light: LIGHTS[d.light]![0],
    Scaffolding: SCAFFOLDS[d.scaffold]![0],
    Landmark: LANDMARKS[d.landmark]![0],
    Event: EVENTS[d.event]![0],
    Tallest: town.tallest === 1 ? "1 storey" : `${town.tallest} storeys`,
    Rarity: rarity,
    Score: d.score,
  };
}

export function cantiereV2Traits(seed: string, params = ""): CantiereV2Traits {
  const d = deriveDraw(seed, config(params));
  return traitsOf(d, buildTown(seed, d));
}

/** "Plan=…;Material=…;…;Rarity=…" in manifest order (the golden-vector form). */
export function cantiereV2TraitString(seed: string, params = ""): string {
  const t = cantiereV2Traits(seed, params);
  return CANTIEREV2_TRAIT_TYPES.map((k) => `${k}=${t[k]}`).join(";");
}

export interface CantiereV2Trait {
  trait_type: CantiereV2TraitType;
  value: string;
}

export function cantiereV2TraitList(seed: string, params = ""): CantiereV2Trait[] {
  const t = cantiereV2Traits(seed, params);
  return CANTIEREV2_TRAIT_TYPES.map((k) => ({ trait_type: k, value: t[k] }));
}

/**
 * The sheet number in the title block: Input.TokenID read as a decimal,
 * modulo 100,000 (core's supply cap is 10,000). Anything but ASCII digits is 0.
 */
export function tavNumber(tokenId: string): number {
  let v = 0;
  for (let i = 0; i < tokenId.length; i++) {
    const c = tokenId.charCodeAt(i);
    if (c < 48 || c > 57) return 0;
    v = (v * 10 + (c - 48)) % 100000;
  }
  return v;
}

// --- colour ---------------------------------------------------------------------

const HEX = "0123456789abcdef";
const hx = (c: string, k: number) => HEX.indexOf(c[k]!) * 16 + HEX.indexOf(c[k + 1]!);
const hex2 = (v: number) => HEX[v >> 4]! + HEX[v & 15]!;

/** Each channel scaled by f/100, rounded, capped at 255. */
function shade(c: string, f: number): string {
  let s = "#";
  for (let k = 1; k < 7; k += 2) s += hex2(Math.min(255, fdiv(hx(c, k) * f + 50, 100)));
  return s;
}

/** t % of the way from a to b, rounded. */
function mix(a: string, b: string, t: number): string {
  let s = "#";
  for (let k = 1; k < 7; k += 2) s += hex2(fdiv(hx(a, k) * (100 - t) + hx(b, k) * t + 50, 100));
  return s;
}

/** Light: left / right / top face factors and the tint. */
const LIGHT_FACTORS = [[100, 70, 114], [92, 80, 120], [72, 100, 108], [46, 36, 58]];
const SKY = ["#f6e3c8", "#e7eef0", "#f2c49a", "#141a28"];
const PASTELS = ["#e8b48a", "#e6cf8f", "#d98b74", "#c9d1b0", "#efd9b8", "#d4a5a0", "#bfc9cf"];
const WALLS = ["#cdbf9a", "#b5623f", "#e6dcc4", "", "#f2efe8", "#6e6b66"];
const ROOFS = ["#b5523a", "#a9492f", "#c0603f"];
const LANTERNS = ["#e8473a", "#f2c14e", "#3c8dbc", "#7bc043"];

class Palette {
  private memo = new Map<string, string>();
  private light: number;
  constructor(light: number) {
    this.light = light;
  }
  tint(c: string): string {
    if (this.light === L_EVENING) return mix(c, "#e88a4a", 14);
    if (this.light === L_NIGHT) return mix(c, "#1e2a48", 35);
    return c;
  }
  /** face: 0 left, 1 right, 2 top. */
  face(c: string, face: number): string {
    const key = c + face;
    let v = this.memo.get(key);
    if (v === undefined) {
      v = this.tint(shade(c, LIGHT_FACTORS[this.light]![face]!));
      this.memo.set(key, v);
    }
    return v;
  }
}

// --- geometry ---------------------------------------------------------------------
// Isometric cells of 52 x 26 px, storeys of 26 px; positions in 1/20 cell.

const W = 704, OX = 364, OY = 338, ST = 26, U = 20;
const X = (u: number, v: number) => OX + fdiv((u - v) * 13, 5);
const Y = (u: number, v: number, z: number) => OY + fdiv((u + v) * 13, 10) - z;
const sp = (n: number) => (n < 0 ? String(n) : " " + n);

/** "Mx y" then relative "l" moves over the flat point list; zero moves are dropped. */
function poly(p: readonly number[], close = true): string {
  let px = p[0]!, py = p[1]!;
  let s = "M" + px + sp(py);
  let first = true;
  for (let k = 2; k < p.length; k += 2) {
    const dx = p[k]! - px, dy = p[k + 1]! - py;
    if (dx === 0 && dy === 0) continue;
    s += first ? "l" + dx + sp(dy) : sp(dx) + sp(dy);
    first = false;
    px = p[k]!;
    py = p[k + 1]!;
  }
  return close ? s + "z" : s;
}

/** Flat point list of (u, v, z) triples. */
function pts(...uvz: number[]): number[] {
  const out: number[] = [];
  for (let k = 0; k < uvz.length; k += 3) out.push(X(uvz[k]!, uvz[k + 1]!), Y(uvz[k]!, uvz[k + 1]!, uvz[k + 2]!));
  return out;
}

// Layers of one diagonal. Cells on a diagonal never overlap, so each layer
// merges the paths of all its cells by attributes; a cell's own elements keep
// their order through the layer numbers.
const LY_TL = 0, LY_TR = 1, LY_TT = 2, LY_GROUND = 3, LY_WL = 4, LY_WR = 5, LY_ARC = 6, LY_UL = 7, LY_UR = 8,
  LY_TOP = 9, LY_DETAIL = 10, LY_R1 = 11, LY_R2 = 12, LY_R3 = 13, LY_EDGE = 14, LY_AIR = 15, NLAYERS = 16;

class Diagonal {
  private keys: string[][] = [];
  private vals: string[][] = [];
  private raw: boolean[][] = [];
  constructor() {
    for (let l = 0; l < NLAYERS; l++) {
      this.keys.push([]);
      this.vals.push([]);
      this.raw.push([]);
    }
  }
  path(l: number, attrs: string, d: string): void {
    const ks = this.keys[l]!;
    for (let k = 0; k < ks.length; k++) {
      if (!this.raw[l]![k] && ks[k] === attrs) {
        this.vals[l]![k] += d;
        return;
      }
    }
    ks.push(attrs);
    this.vals[l]!.push(d);
    this.raw[l]!.push(false);
  }
  element(l: number, s: string): void {
    this.keys[l]!.push("");
    this.vals[l]!.push(s);
    this.raw[l]!.push(true);
  }
  flush(out: string[]): void {
    for (let l = 0; l < NLAYERS; l++) {
      const ks = this.keys[l]!;
      for (let k = 0; k < ks.length; k++) {
        if (this.raw[l]![k]) out.push(this.vals[l]![k]!);
        else out.push(`<path d="${this.vals[l]![k]}" ${ks[k]}/>`);
      }
    }
  }
}

const fill = (c: string) => `fill="${c}"`;

// --- render -------------------------------------------------------------------------

/** Render(Input{Seed, Params, TokenID}). */
export function cantiereV2Svg(seed: string, params = "", tokenId = "0"): string {
  const d = deriveDraw(seed, config(params));
  const town = buildTown(seed, d);
  const tr = traitsOf(d, town);
  const r = new Rng(seed + "|art"); // separate stream: trait draws never shift the art
  const pal = new Palette(d.light);
  const night = d.light === L_NIGHT;
  const ruin = d.plan === P_RUIN;
  const plaster = d.material === M_PLASTER;
  const stone = d.material === M_BASALT ? "#7a756c" : "#b9ab8e";
  // wall colours: the material's, or under painted plaster the seven pastels and tufa for civic buildings
  const walls = plaster ? [...PASTELS, WALLS[0]!] : [WALLS[d.material]!];
  const arched = d.material <= 2; // tufa, brick, travertine: arched windows
  const tid = tavNumber(tokenId);

  // night: which of the 16 windows of a 2 x 4 bay tile are lit (a ruin stays dark)
  const lit: boolean[] = [];
  let nlit = 0;
  if (night && !ruin) {
    for (let k = 0; k < 16; k++) {
      lit.push(r.intn(100) < 40);
      if (lit[k]) nlit++;
    }
    for (let k = 1; nlit < 3; k += 5) {
      if (!lit[k]) {
        lit[k] = true;
        nlit++;
      }
    }
  }
  let stars = "";
  if (night) for (let k = 0; k < 28; k++) stars += `M${r.between(16, 688)} ${r.between(12, 300)}h0`;
  // the crane stands at the front corner of a site, else a garden or square
  let crane = -1;
  if (d.event === E_CRANE) {
    for (let pass = 0; pass < 3 && crane < 0; pass++) {
      for (let c = N * N - 1; c >= 0; c--) {
        const k = town.kind[c]!;
        if ((pass === 0 && k === K_SITE) || (pass === 1 && (k === K_GARDEN || k === K_SQUARE)) || (pass === 2 && k !== K_WATER)) {
          crane = c;
          break;
        }
      }
    }
  }

  const usedWin = new Array<boolean>(walls.length).fill(false);
  let usedArc = false;
  const win = (ci: number, side: number) => {
    usedWin[ci] = true;
    return `fill="url(#w${ci}${side === 0 ? "l" : "r"})"`;
  };
  const tops: number[] = []; // x, y of roof tops in drawing order (festival)
  const body: string[] = [];
  const H = ST;

  // box faces: left (front-left, v = v1), right (front-right, u = u1), top
  const box = (dg: Diagonal, ll: number, lr: number, u0: number, v0: number, u1: number, v1: number, z1: number,
    zl: number, zr: number, fl: string, fr: string) => {
    if (z1 > zl) dg.path(ll, fl, poly(pts(u0, v1, z1, u1, v1, z1, u1, v1, zl, u0, v1, zl)));
    if (z1 > zr) dg.path(lr, fr, poly(pts(u1, v0, z1, u1, v1, z1, u1, v1, zr, u1, v0, zr)));
  };
  const top = (dg: Diagonal, l: number, u0: number, v0: number, u1: number, v1: number, z: number, f: string) =>
    dg.path(l, f, poly(pts(u0, v0, z, u1, v0, z, u1, v1, z, u0, v1, z)));
  /** an arched opening on the left (side 0) or right face, from (a..b) along the face, height h above z */
  const opening = (side: number, u0: number, v1: number, a: number, b: number, z: number, h: number): string => {
    const p = side === 0 ? pts(u0 + a, v1, z, u0 + b, v1, z) : pts(u0, v1 - a, z, u0, v1 - b, z);
    const w = Math.abs(p[2]! - p[0]!);
    const half = fdiv(w, 2);
    return `M${p[0]}${sp(p[1]!)}v${-h}a${half} ${half} 0 0 1 ${p[2]! - p[0]!}${sp(p[3]! - p[1]!)}v${h}z`;
  };

  for (let s = 0; s <= 2 * N - 2; s++) {
    const dg = new Diagonal();
    for (let i = Math.max(0, s - N + 1); i <= Math.min(s, N - 1); i++) {
      const j = s - i, c = i * N + j;
      const k = town.kind[c]!;
      const u0 = i * U, v0 = j * U, u1 = u0 + U, v1 = v0 + U;
      const zt = town.t[c]! * H;
      const nl = j + 1 < N ? town.t[c + 1]! * H : 0, nr = i + 1 < N ? town.t[c + N]! * H : 0;
      const cu = u0 + 10, cv = v0 + 10;
      if (k === K_WATER) {
        top(dg, LY_TT, u0, v0, u1, v1, 0, fill(pal.tint(night ? "#1d3550" : "#6fa2bf")));
        const x = X(cu, cv), y = Y(cu, cv, 0);
        dg.path(LY_GROUND, `fill="none" stroke="#fff" stroke-opacity=".5"`, `M${x - 16} ${y - 3}q4-3 8 0t8 0M${x - 4} ${y + 5}q4-3 8 0t8 0`);
        if (r.intn(100) < 30) dg.path(LY_DETAIL, fill(pal.tint("#7a4a2a")), `M${x - 10} ${y - 2}h20l-4 5h-12zM${x} ${y - 3}v-16l9 14z`);
        continue;
      }
      const topc = k === K_GARDEN ? pal.tint(night ? "#3c4a32" : "#8aa05a") : k === K_SQUARE ? pal.face("#d9cfba", 2) : pal.face(stone, 2);
      box(dg, LY_TL, LY_TR, u0, v0, u1, v1, zt, nl, nr, fill(pal.face(stone, 0)), fill(pal.face(stone, 1)));
      top(dg, LY_TT, u0, v0, u1, v1, zt, fill(topc));
      if (crane === c) {
        const q = pts(u1 - 3, v1 - 3, zt);
        const cx = q[0]!, cy = q[1]!;
        const tp = Math.max(40, cy - 260);
        const dir = cx > 500 ? -1 : 1;
        let p = `M${cx - 4} ${cy}V${tp}M${cx + 4} ${cy}V${tp}`;
        for (let y = cy; y > tp + 12; y -= 12) p += `M${cx - 4} ${y}l8-12`;
        p += `M${cx - 40 * dir} ${tp}h${170 * dir}M${cx} ${tp - 18}L${cx - 40 * dir} ${tp}M${cx} ${tp - 18}L${cx + 130 * dir} ${tp}M${cx + 110 * dir} ${tp}v60`;
        dg.element(LY_AIR, `<path d="${p}" fill="none" stroke="${pal.tint("#b8402a")}" stroke-width="2.5"/>` +
          `<path d="M${cx + 110 * dir - 6} ${tp + 60}h12v8h-12zM${cx - 40 * dir - 6 * dir} ${tp}h${12 * dir}v10h${-12 * dir}z" ${fill(pal.tint("#5a4a3a"))}/>`);
      }

      if (k === K_GARDEN) {
        const n = r.between(1, 3);
        const tree: number[] = [];
        for (let q = 0; q < n; q++) tree.push(u0 + 4 + r.intn(12), v0 + 4 + r.intn(12), r.intn(100) < 60 ? 1 : 0);
        // back to front
        for (let a = 0; a < n; a++) {
          for (let b = a + 1; b < n; b++) {
            if (tree[3 * b]! + tree[3 * b + 1]! < tree[3 * a]! + tree[3 * a + 1]!) {
              for (let q = 0; q < 3; q++) {
                const tmp = tree[3 * a + q]!;
                tree[3 * a + q] = tree[3 * b + q]!;
                tree[3 * b + q] = tmp;
              }
            }
          }
        }
        for (let q = 0; q < n; q++) {
          const x = X(tree[3 * q]!, tree[3 * q + 1]!), y = Y(tree[3 * q]!, tree[3 * q + 1]!, zt);
          if (tree[3 * q + 2]) {
            dg.element(LY_GROUND, `<path d="M${x} ${y - 34}c4 6 7 18 5 31q-5 4-10 0c-2-13 1-25 5-31z" ${fill(pal.tint("#3b5234"))}/>` +
              `<path d="M${x} ${y - 34}c4 6 7 18 5 31q-2 2-5 2z" ${fill(pal.tint("#28391f"))}/>`);
          } else {
            dg.element(LY_GROUND, `<path d="M${x} ${y}v-8" stroke="${pal.tint("#5a3e28")}" stroke-width="2"/>` +
              `<path d="M${x - 9} ${y - 13}a9 9 0 1 0 18 0a9 9 0 1 0-18 0z" ${fill(pal.tint("#5d7a3c"))}/>`);
          }
        }
        continue;
      }
      if (k === K_SQUARE) {
        const x = X(cu, cv), y = Y(cu, cv, zt);
        dg.element(LY_GROUND, `<ellipse cx="${x}" cy="${y}" rx="17" ry="8" ${fill(pal.face("#b7ab94", 2))}/>` +
          `<ellipse cx="${x}" cy="${y - 1}" rx="13" ry="6" ${fill(pal.tint("#6fa2bf"))}/>` +
          `<path d="M${x} ${y - 2}v-12" stroke="${pal.tint("#cfe3ee")}" stroke-width="2"/>`);
        continue;
      }

      // painted plaster: each house its own colour; towers and walls stay in tufa
      const civic = k === K_TOWER || k === K_WALL || k === K_BELL;
      const ci = !plaster ? 0 : civic ? PASTELS.length : r.intn(PASTELS.length);
      const col = walls[ci]!;
      const fl = fill(pal.face(col, 0)), fr = fill(pal.face(col, 1)), ft = fill(pal.face(col, 2));
      const z1 = zt + town.st[c]! * H;

      if (k === K_BELL) {
        box(dg, LY_WL, LY_WR, u0 + 4, v0 + 4, u1 - 4, v1 - 4, z1, zt, zt, fl, fr);
        top(dg, LY_TOP, u0 + 4, v0 + 4, u1 - 4, v1 - 4, z1, ft);
        const a = pts(u0 + 7, v1 - 4, z1 - 6), b = pts(u1 - 4, v1 - 7, z1 - 6);
        dg.path(LY_DETAIL, fill(pal.tint("#2c2620")), `M${a[0]} ${a[1]}v-10l6 3v10zM${b[0]} ${b[1]}v-10l-6 3v10z`);
        const x = X(cu, cv), y = Y(cu, cv, z1) - 34;
        const rc = d.material === M_BASALT ? "#5a5650" : "#b5523a";
        dg.path(LY_R1, fill(pal.face(rc, 0)), poly([...pts(u0 + 4, v1 - 4, z1, u1 - 4, v1 - 4, z1), x, y]));
        dg.path(LY_R2, fill(pal.face(rc, 1)), poly([...pts(u1 - 4, v1 - 4, z1, u1 - 4, v0 + 4, z1), x, y]));
        dg.path(LY_AIR, `stroke="${pal.tint("#3a332c")}" stroke-width="1.5"`, `M${x} ${y}v-9M${x - 3} ${y - 6}h6`);
        tops.push(x, y);
        continue;
      }
      if (k === K_SITE) {
        box(dg, LY_WL, LY_WR, u0, v0, u1, v1, z1, zt, zt, win(ci, 0), win(ci, 1));
        top(dg, LY_TOP, u0, v0, u1, v1, z1, fill(pal.face("#c9bfae", 2)));
        const sh = r.between(2, 4) * H;
        let p = "";
        for (const [uu, vv] of [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]) {
          const q = pts(uu!, vv!, z1);
          p += `M${q[0]} ${q[1]}v${-sh}`;
        }
        for (let z = z1 + H; z <= z1 + sh; z += H) p += poly(pts(u0, v1, z, u1, v1, z, u1, v0, z, u0, v0, z));
        p += poly(pts(u0, v1, z1, u1, v1, z1 + sh), false) + poly(pts(u1, v0, z1, u1, v1, z1 + sh), false);
        dg.path(LY_AIR, `fill="none" stroke="${pal.tint("#b5452f")}" stroke-width="1.3"`, p);
        // a plank on the first lift
        const pl = pts(u0 + 2, v1, z1 + H, u1, v1, z1 + H);
        dg.path(LY_AIR, `stroke="${pal.tint("#8a6a3a")}" stroke-width="3"`, poly(pl, false));
        tops.push(X(cu, cv), Y(cu, cv, z1 + sh));
        continue;
      }
      if (k === K_ARCADE) {
        box(dg, LY_WL, LY_WR, u0, v0, u1, v1, zt + H, zt, zt, fl, fr);
        dg.path(LY_ARC, `fill="url(#al)"`, poly(pts(u0, v1, zt + H, u1, v1, zt + H, u1, v1, zt, u0, v1, zt)));
        dg.path(LY_ARC, `fill="url(#ar)"`, poly(pts(u1, v0, zt + H, u1, v1, zt + H, u1, v1, zt, u1, v0, zt)));
        usedArc = true;
        box(dg, LY_UL, LY_UR, u0, v0, u1, v1, z1, zt + H, zt + H, win(ci, 0), win(ci, 1));
        top(dg, LY_TOP, u0, v0, u1, v1, z1, ft);
        dg.path(LY_EDGE, `fill="none" stroke="${shade(pal.face(col, 2), 60)}" stroke-width="1.2"`, poly(pts(u0, v1, z1 + 5, u1, v1, z1 + 5, u1, v0, z1 + 5), false));
        tops.push(X(cu, cv), Y(cu, cv, z1));
        continue;
      }
      if (k === K_HOUSE && ruin) {
        // a roofless shell: broken wall tops, the floor inside in shadow
        const h1 = z1 - fdiv(r.intn(3) * H, 2), h2 = z1 - fdiv(r.intn(3) * H, 2);
        const lo = Math.max(zt + fdiv(H, 2), Math.min(h1, h2) - fdiv(H, 2));
        top(dg, LY_GROUND, u0, v0, u1, v1, lo, fill(pal.face("#5b4c3e", 2)));
        const wl = Math.max(zt + 6, h1), wr = Math.max(zt + 6, h2);
        dg.path(LY_WL, win(ci, 0), poly(pts(u0, v1, zt, u0, v1, wl, u0 + 7, v1, wl, u0 + 7, v1, z1, u0 + 13, v1, z1, u0 + 13, v1, wr, u1, v1, wr, u1, v1, zt)));
        dg.path(LY_WR, win(ci, 1), poly(pts(u1, v1, zt, u1, v1, wr, u1, v1 - 8, wr, u1, v1 - 8, wl, u1, v0, wl, u1, v0, zt)));
      } else {
        const windows = k !== K_WALL;
        box(dg, LY_WL, LY_WR, u0, v0, u1, v1, z1, zt, zt, windows ? win(ci, 0) : fl, windows ? win(ci, 1) : fr);
        if (k !== K_HOUSE) top(dg, LY_TOP, u0, v0, u1, v1, z1, ft);
      }
      if (k === K_HOUSE) {
        // a door on the front face that is not hidden by higher ground
        const side = r.intn(2);
        if (side === 0 ? zt >= nl : zt >= nr) dg.path(LY_DETAIL, fill(pal.tint("#4a3426")), opening(side, side === 0 ? u0 : u1, v1, 8, 12, zt, 9));
        if (!ruin) {
          const rc = d.material === M_BASALT ? "#5a5650" : ROOFS[r.intn(3)]!;
          const zr = z1 + 19;
          if (r.intn(2) === 0) {
            const ridge = pts(u0, cv, zr, u1, cv, zr);
            dg.path(LY_R1, fill(pal.face(rc, 2)), poly([...pts(u0, v0, z1, u1, v0, z1), ridge[2]!, ridge[3]!, ridge[0]!, ridge[1]!]));
            dg.path(LY_R2, fr, poly([...pts(u1, v0, z1, u1, v1, z1), ridge[2]!, ridge[3]!]));
            dg.path(LY_R3, fill(pal.face(rc, 0)), poly([...pts(u0, v1, z1, u1, v1, z1), ridge[2]!, ridge[3]!, ridge[0]!, ridge[1]!]));
          } else {
            const ridge = pts(cu, v0, zr, cu, v1, zr);
            dg.path(LY_R1, fill(pal.face(rc, 2)), poly([...pts(u0, v0, z1, u0, v1, z1), ridge[2]!, ridge[3]!, ridge[0]!, ridge[1]!]));
            dg.path(LY_R2, fl, poly([...pts(u0, v1, z1, u1, v1, z1), ridge[2]!, ridge[3]!]));
            dg.path(LY_R3, fill(pal.face(rc, 1)), poly([...pts(u1, v0, z1, u1, v1, z1), ridge[2]!, ridge[3]!, ridge[0]!, ridge[1]!]));
          }
          tops.push(X(cu, cv), Y(cu, cv, zr));
        } else {
          tops.push(X(cu, cv), Y(cu, cv, z1));
        }
      } else if (k === K_TOWER || k === K_WALL) {
        const zc = z1 + 4;
        const cren = (c2: string) => `fill="none" stroke="${c2}" stroke-width="8" stroke-dasharray="6 5"`;
        dg.path(LY_DETAIL, cren(pal.face(col, 0)), poly(pts(u0, v0, zc, u1, v0, zc), false));
        dg.path(LY_DETAIL, cren(pal.face(col, 1)), poly(pts(u0, v0, zc, u0, v1, zc), false));
        dg.path(LY_EDGE, cren(pal.face(col, 0)), poly(pts(u0, v1, zc, u1, v1, zc), false));
        dg.path(LY_EDGE, cren(pal.face(col, 1)), poly(pts(u1, v1, zc, u1, v0, zc), false));
        // the citadel gate, in the middle of the two front walls
        if (k === K_WALL && i === N - 1 && j === 2) dg.path(LY_DETAIL, fill(pal.tint("#2c2620")), opening(1, u1, v1, 2, 18, zt, 22));
        if (k === K_WALL && j === N - 1 && i === 2) dg.path(LY_DETAIL, fill(pal.tint("#2c2620")), opening(0, u0, v1, 2, 18, zt, 22));
        tops.push(X(cu, cv), Y(cu, cv, z1));
      } else if (k === K_DOME) {
        const x = X(cu, cv), y = Y(cu, cv, z1);
        const g = r.intn(8);
        const dc = g < 4 ? "#8d9aa0" : g < 7 ? "#6f9c8a" : "#c8a04a";
        const dome = `M${x - 34} ${y}a34 34 0 0 1 68 0a34 15 0 0 1-68 0z`;
        dg.path(LY_R1, fill(pal.face(dc, 2)), dome);
        dg.path(LY_R2, `fill="url(#dm)"`, dome);
        dg.path(LY_R3, `${fill(pal.face(col, 0))} stroke="${pal.face(dc, 0)}"`, `M${x - 3} ${y - 30}h6v-8h-6zM${x} ${y - 46}v8`);
        tops.push(x, y - 30);
      }
    }
    dg.flush(body);
  }

  // --- assemble ---
  const winD = night ? "#2a2c38" : d.material === M_WHITEWASH ? "#3c6fa8" : "#3a332c";
  let wd = "", wlit = "", sills = "";
  for (let k = 0; k < 16; k++) {
    const x = 8 + 26 * (k % 4), y = 8 + 26 * (k >> 2);
    const w = arched ? `M${x} ${y + 12}v-7a4.5 4.5 0 0 1 9 0v7z` : `M${x} ${y}h9v12h-9z`;
    if (lit.length > 0 && lit[k]) wlit += w;
    else wd += w;
    sills += `M${x - 1} ${y + 13}h11`;
  }
  const o: string[] = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${W}" width="${W}" height="${W}">`);
  o.push(`<title>Cantiere · Kasaba Dili</title><desc>${tr.Plan} in ${tr.Material.toLowerCase()}, ${tr.Light.toLowerCase()} light. ` +
    `Landmark: ${tr.Landmark.toLowerCase()}. Event: ${tr.Event.toLowerCase()}. ${tid > 0 ? "Tav. " + tid : "Prova"}.</desc>`);
  o.push(`<defs><pattern id="gr" width="52" height="26" patternUnits="userSpaceOnUse"><path d="M0 0l52 26M0 26l52-26" stroke="${night ? "#3b4766" : "#d9cfbb"}" stroke-width=".7"/></pattern>`);
  o.push(`<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${SKY[d.light]}"/><stop offset="1" stop-color="${night ? "#1f2738" : "#f1ead9"}" stop-opacity="0"/></linearGradient>`);
  o.push(`<radialGradient id="dm" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></radialGradient>`);
  o.push(`<filter id="sh" x="-.2" y="-.3" width="1.4" height="1.6"><feGaussianBlur stdDeviation="9"/></filter>`);
  o.push(`<path id="wd" d="${wd}" fill="${winD}"/>`);
  if (wlit !== "") o.push(`<path id="wl" d="${wlit}" fill="#ffd36a"/>`);
  else if (!night) o.push(`<path id="wl" d="${sills}" stroke="#fff" stroke-opacity=".45"/>`);
  const mtx = ["1 .5", "1 -.5"];
  for (let ci = 0; ci < walls.length; ci++) {
    if (!usedWin[ci]) continue;
    for (let side = 0; side < 2; side++) {
      o.push(`<pattern id="w${ci}${side === 0 ? "l" : "r"}" width="104" height="104" patternUnits="userSpaceOnUse" patternTransform="matrix(${mtx[side]} 0 1 0 0)">` +
        `<rect width="104" height="104" fill="${pal.face(walls[ci]!, side)}"/><use href="#wd"/>${night && wlit === "" ? "" : `<use href="#wl"/>`}</pattern>`);
    }
  }
  if (usedArc) {
    for (let side = 0; side < 2; side++) {
      o.push(`<pattern id="a${side === 0 ? "l" : "r"}" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="matrix(${mtx[side]} 0 1 0 0)">` +
        `<path d="M6 26v-11a7 7 0 0 1 14 0v11z" fill="#2c2620" fill-opacity=".75"/></pattern>`);
    }
  }
  if (d.event === E_FOG) {
    o.push(`<linearGradient id="fg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/>` +
      `<stop offset=".7" stop-color="${night ? "#aab4ca" : "#fff"}" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity=".2"/></linearGradient>`);
  }
  o.push(`</defs><rect width="${W}" height="${W}" fill="${night ? "#1b2232" : "#f1ead9"}"/><rect width="${W}" height="${W}" fill="url(#gr)"/><rect width="${W}" height="360" fill="url(#sky)"/>`);
  if (night) {
    o.push(`<path d="${stars}" stroke="#e9e4cf" stroke-width="2" stroke-linecap="round" opacity=".7"/><path d="M588 74a22 22 0 1 0 20 34a20 20 0 0 1-20-34z" fill="#e9e4cf"/>`);
  } else {
    const sx = d.light === L_EVENING ? 600 : 110, sy = d.light === L_NOON ? 70 : 120;
    const sc = d.light === L_EVENING ? "#ef9a52" : "#f0c35a";
    o.push(`<circle cx="${sx}" cy="${sy}" r="54" fill="${sc}" opacity=".18"/><circle cx="${sx}" cy="${sy}" r="34" fill="${sc}" opacity=".85"/>`);
  }
  // the maquette's shadow on the sheet, away from the sun
  const sdx = d.light === L_MORNING ? 26 : d.light === L_EVENING ? -26 : 0;
  o.push(`<path d="${poly([X(0, 0) + sdx, Y(0, 0, -18) + 14, X(N * U, 0) + sdx, Y(N * U, 0, -18) + 14, X(N * U, N * U) + sdx, Y(N * U, N * U, -18) + 14, X(0, N * U) + sdx, Y(0, N * U, -18) + 14])}" fill="#2a2018" opacity="${night ? ".45" : ".3"}" filter="url(#sh)"/>`);
  o.push(`<g stroke="#2a2420" stroke-opacity=".25" stroke-width=".6" stroke-linejoin="round">`);
  const base = "#a58a64";
  o.push(`<path d="${poly(pts(0, N * U, 0, N * U, N * U, 0, N * U, N * U, -18, 0, N * U, -18))}" ${fill(pal.face(base, 0))}/>`);
  o.push(`<path d="${poly(pts(N * U, 0, 0, N * U, N * U, 0, N * U, N * U, -18, N * U, 0, -18))}" ${fill(pal.face(base, 1))}/>`);
  for (const b of body) o.push(b);
  o.push(`</g>`);

  // --- events ---
  if (d.event === E_FESTIVAL) {
    // a string of lanterns from the highest top to the top that spans furthest across
    if (tops.length < 4) tops.push(200, 220, 504, 220);
    let a = 0;
    for (let q = 2; q < tops.length; q += 2) if (tops[q + 1]! < tops[a + 1]!) a = q;
    let b = -1, best = 0;
    for (let q = 0; q < tops.length; q += 2) {
      if (q === a) continue;
      const v = 2 * Math.abs(tops[q]! - tops[a]!) - (tops[q + 1]! - tops[a + 1]!);
      if (b < 0 || v > best) {
        b = q;
        best = v;
      }
    }
    const ax = tops[a]!, ay = tops[a + 1]!, bx = tops[b]!, by = tops[b + 1]!;
    const my = Math.max(ay, by) + 40;
    const lx: number[] = [];
    for (let q = 1; q < 12; q++) {
      const x = fdiv((12 - q) * (12 - q) * 2 * ax + 2 * q * (12 - q) * (ax + bx) + q * q * 2 * bx, 288);
      const y = fdiv((12 - q) * (12 - q) * ay + 2 * q * (12 - q) * my + q * q * by, 144);
      lx.push(x, y + 3);
    }
    const lp = `M${ax} ${ay}Q${fdiv(ax + bx, 2)} ${my} ${bx} ${by}`;
    o.push(`<path d="${lp}" fill="none" stroke="#2a2420" stroke-width=".8"/>`);
    for (let col = 0; col < 4; col++) {
      let p = "";
      for (let q = 1; q < 12; q++) if (q % 4 === col) p += `M${lx[2 * q - 2]! - 4} ${lx[2 * q - 1]}a4 4 0 1 0 8 0a4 4 0 1 0-8 0z`;
      o.push(`<path d="${p}" fill="${LANTERNS[col]}"/>`);
    }
  } else if (d.event === E_FOG) {
    o.push(`<rect y="380" width="${W}" height="260" fill="url(#fg)"/>`);
  } else if (d.event === E_BIRDS) {
    let p = "";
    for (let q = 0; q < 7; q++) {
      const x = r.between(120, 600), y = r.between(40, 160), s = 2 * r.between(2, 4), h = s / 2;
      p += `M${x - s} ${y - h}q${h} 0 ${s} ${h}q${h}-${h} ${s}-${h}`;
    }
    o.push(`<path d="${p}" fill="none" stroke="${night ? "#cfd6e6" : "#3a332c"}" stroke-width="1.4"/>`);
  }

  // --- title block, north arrow and scale bar ---
  const ink = night ? "#c9d2e6" : "#3a332c";
  o.push(`<g font-family="Georgia, serif" fill="${ink}"><rect x="520" y="626" width="164" height="54" fill="none" stroke="${ink}"/>` +
    `<path d="M520 646h164M610 646v34" stroke="${ink}" stroke-width=".7"/>` +
    `<text x="528" y="641" font-size="11" letter-spacing="1">CANTIERE · ${tid > 0 ? "TAV. " + tid : "PROVA"}</text>` +
    `<text x="528" y="662" font-size="9">${tr.Plan}</text><text x="528" y="674" font-size="9">${tr.Material}</text>` +
    `<text x="618" y="662" font-size="9">1:500</text><text x="618" y="674" font-size="9">${tr.Light}</text></g>`);
  o.push(`<g stroke="${ink}" fill="none"><circle cx="46" cy="650" r="16"/><path d="M46 628v44M42 640l4-12 4 12z" fill="${ink}"/>` +
    `<path d="M80 670h60M80 666v8M110 667v6M140 666v8" stroke-width="1.2"/><path d="M80 668h30v4h-30z" fill="${ink}"/></g>`);
  o.push(`</svg>`);
  return o.join("");
}

/** The art and the traits in manifest order. */
export function render(seedHex: string, params = "", tokenId = "0"): { svg: string; traits: CantiereV2Trait[] } {
  return { svg: cantiereV2Svg(seedHex, params, tokenId), traits: cantiereV2TraitList(seedHex, params) };
}
