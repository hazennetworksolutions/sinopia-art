/**
 * LOCAL PREVIEW ONLY — a TypeScript port of the Kilim v2 "Niyet" engine
 * (realms/p/<ns>/sinopia/art/kilim/v2, kilim.gno).
 *
 * Byte-identical with the Gno engine: the RNG is uint64 (BigInt, FNV-1a +
 * splitmix64 as in Kilim v1), every other value is a small integer. Go's `/`
 * and `%` truncate; every division and remainder here has non-negative
 * operands except the lattice, which uses floorMod in both ports. Golden
 * vectors in kilimv2.test.ts are asserted unchanged by the Gno test
 * (kilim_test.gno TestGoldenVectors).
 *
 * Unlike the v1 engines the art depends on Input.TokenID: the token number is
 * woven into the bottom frame as a 14-bit band (the "künye"). Studio renders
 * use TokenID "0".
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

type Option = readonly [name: string, weight: number, score: number];

function pick(r: Rng, table: readonly Option[]): number {
  let x = r.intn(table.reduce((s, o) => s + o[1], 0));
  for (let i = 0; i < table.length; i++) {
    x -= table[i]![1];
    if (x < 0) return i;
  }
  return table.length - 1;
}

// --- motifs -------------------------------------------------------------------
// Bitmaps: '.' empty, '#' outline (dark), '+' light, 'o' accent. Drawn for
// this engine on the loom grid (odd widths, stepped diagonals).

interface Motif {
  readonly name: string;
  readonly gloss: string; // one word, in Companions
  readonly meaning: string; // in Main Motif and the SVG <desc>
  readonly bm: readonly string[];
}

export const KILIMV2_MOTIFS: readonly Motif[] = [
  { name: "Elibelinde", gloss: "motherhood", meaning: "motherhood and fertility", bm: [
    "....#o#....", "....###....", ".....#.....", ".#########.", "#.#.#+#.#.#", "#..##o##..#",
    ".#..#+#..#.", "..#######..", "...#+o+#...", "..#+++++#..", ".#+++o+++#.", "###########"] },
  { name: "Koçboynuzu", gloss: "strength", meaning: "strength, heroism and male fertility", bm: [
    ".###...###.", "#...#.#...#", "#.#.#.#.#.#", "#.###.###.#", "##...#...##", ".#...#...#.",
    ".....#.....", "....#+#....", "...#+o+#...", "....#+#....", ".....#....."] },
  { name: "Bereket", gloss: "plenty", meaning: "plenty and a fruitful home", bm: [
    "#....#....#", ".#..###..#.", "..#######..", ".##+#+#+##.", "###+o+o+###", ".##+#+#+##.",
    "..#######..", ".#..###..#.", "#....#....#"] },
  { name: "Nazarlık", gloss: "warding", meaning: "protection from the evil eye", bm: [
    ".....#.....", "....#+#....", "...#+++#...", "..#++o++#..", ".#++ooo++#.", "#++oo#oo++#",
    ".#++ooo++#.", "..#++o++#..", "...#+++#...", "....#+#....", ".....#....."] },
  { name: "Yıldız", gloss: "luck", meaning: "happiness, luck and guidance", bm: [
    ".....#.....", ".#...#...#.", "..#.###.#..", "...#####...", "..##+++##..", "####+o+####",
    "..##+++##..", "...#####...", "..#.###.#..", ".#...#...#.", ".....#....."] },
  { name: "Hayat Ağacı", gloss: "eternity", meaning: "immortality and the line that goes on", bm: [
    ".....o.....", "....###....", "..#..#..#..", ".###.#.###.", "..#.#+#.#..", ".....#.....",
    ".#..###..#.", "###.#+#.###", ".#..#+#..#.", ".....#.....", "..#..#..#..", ".###+#+###.", "...#####..."] },
  { name: "Pıtrak", gloss: "defence", meaning: "a thorn that wards off evil", bm: [
    "..#..#..#..", "...#.#.#...", "#...###...#", ".#.##+##.#.", "..##+o+##..", "####ooo####",
    "..##+o+##..", ".#.##+##.#.", "#...###...#", "...#.#.#...", "..#..#..#.."] },
  { name: "Akrep", gloss: "safety", meaning: "safety from scorpions and all harm", bm: [
    "..#.....#..", ".#.#...#.#.", "..#.###.#..", "...##+##...", "....#+#....", "..#######..",
    ".#..#o#..#.", "#...#+#...#", "....###....", ".....#.....", "....#.#...."] },
  { name: "Kurt İzi", gloss: "valour", meaning: "guarding the flock; courage", bm: [
    "...#...#...", "..###.###..", "...#...#...", ".#.......#.", "###.....###", ".#..###..#.",
    "...#####...", "..###o###..", "...#####...", "....###...."] },
  { name: "Saç Bağı", gloss: "marriage", meaning: "the wish to marry", bm: [
    "#.........#", "##.......##", "#+#.....#+#", "#++#...#++#", "#+++#.#+++#", ".####o####.",
    "#+++#.#+++#", "#++#...#++#", "#+#.....#+#", "##.......##", "#.........#"] },
  { name: "Bukağı", gloss: "unity", meaning: "unity; a family never parted", bm: [
    ".###...###.", "#...#.#...#", "#.#.###.#.#", "#.#..#..#.#", ".#..#+#..#.", "...#+o+#...",
    ".#..#+#..#.", "#.#..#..#.#", "#.#.###.#.#", "#...#.#...#", ".###...###."] },
  { name: "Muska", gloss: "talisman", meaning: "an amulet for luck and safety", bm: [
    ".....#.....", "....#+#....", "...#+o+#...", "..#+++++#..", ".#+o+o+o+#.", "###########",
    "....#.#....", "....#.#....", "...#...#..."] },
  { name: "Turna", gloss: "longing", meaning: "love, longing and news from afar", bm: [
    ".....#.....", "....###....", "#....#....#", "##..###..##", ".##.###.##.", "..#######..",
    "...#####...", "....###....", "...#.#.#...", "..#..#..#.."] },
  { name: "Sandık", gloss: "hope", meaning: "the dowry chest: hope and a new home", bm: [
    "###########", "#+++++++++#", "#+#######+#", "#+#ooooo#+#", "#+#######+#", "#+++++++++#",
    "###########", ".#.......#."] },
];

const ELIBELINDE = 0, KOCBOYNUZU = 1, BEREKET = 2, NAZARLIK = 3, YILDIZ = 4, HAYAT = 5, PITRAK = 6,
  AKREP = 7, KURTIZI = 8, SACBAGI = 9, BUKAGI = 10, MUSKA = 11, TURNA = 12, SANDIK = 13;

const TOHUM = [".#.", "#o#", ".#."];
const KGOZ = ["..#..", ".#o#.", "#ooo#", ".#o#.", "..#.."];
const KYILDIZ = ["#...#", ".#.#.", "..o..", ".#.#.", "#...#"];

// --- trait tables ---------------------------------------------------------------

const INTENTS: readonly Option[] = [["Protection", 30, 0], ["Abundance", 28, 0], ["Wish", 26, 0], ["Strength", 16, 0]];
/** Motif family of each intent (indices into KILIMV2_MOTIFS). */
const FAMILIES: readonly (readonly number[])[] = [
  [NAZARLIK, PITRAK, AKREP, MUSKA, KURTIZI],
  [ELIBELINDE, BEREKET, HAYAT, KOCBOYNUZU],
  [SACBAGI, BUKAGI, SANDIK, TURNA, YILDIZ],
  [KOCBOYNUZU, KURTIZI, AKREP, YILDIZ],
];
const L_THREE = 0, L_GREAT = 1, L_LATTICE = 2, L_BANDS = 3; // 4: Mihrab (the default branch)
const LAYOUTS: readonly Option[] = [["Three Göls", 30, 0], ["Great Göl", 22, 1], ["Lattice", 18, 0], ["Bands", 18, 0], ["Mihrab", 12, 2]];
const B_WOLF = 0, B_WATER = 1, B_EYES = 2, B_AMULETS = 3;
const BORDERS: readonly Option[] = [["Kurt Ağzı", 26, 0], ["Su Yolu", 22, 0], ["Göz Dizisi", 20, 0], ["Muska Dizisi", 18, 0], ["Yıldız Dizisi", 14, 0]];
const BORDER_MEANINGS = [
  "teeth that guard the flock and the home",
  "the flow of life, never broken",
  "a row of eyes that seals the edge from harm",
  "a belt of triangle amulets",
  "guiding stars all around",
];
const DYES: readonly Option[] = [
  ["Madder & Indigo", 22, 0], ["Buckthorn Gold", 14, 0], ["Walnut & Fleece", 12, 0], ["Pomegranate", 14, 0],
  ["Night Indigo", 12, 0], ["Highland Green", 10, 2], ["Sinopia Earth", 8, 2], ["Saffron & Plum", 8, 2],
];
/** Per dye: ground, dark, madder (m), saffron (s), light, accent, abrash ground. */
const PALETTES: readonly (readonly string[])[] = [
  ["#a6342b", "#1e2542", "#2e5578", "#d8a23b", "#ecdfc4", "#4b6e44", "#8f2c26"],
  ["#d4a03c", "#3a2418", "#a33a28", "#2f4f6e", "#f1e4c6", "#6b7a3a", "#c2903a"],
  ["#e6d9bf", "#3b2b20", "#7a5236", "#a8865c", "#f8f1e2", "#5a4433", "#d8caae"],
  ["#6e1f28", "#1a1320", "#c0502e", "#e2b257", "#efe0c8", "#2f6a6a", "#5f1b24"],
  ["#1f2b4a", "#0e1322", "#a9362d", "#d9b46a", "#e7dcc6", "#5b8a8c", "#28365a"],
  ["#4e6a3f", "#22281c", "#b03a2c", "#e0b04a", "#eee2c8", "#2e4f74", "#435c36"],
  ["#b4583c", "#2a1a14", "#e9d8ba", "#6d2a1e", "#f3e7d0", "#c9963c", "#a24e35"],
  ["#5a2e55", "#1c1020", "#e0a630", "#c24a3a", "#f1e3c4", "#3f7a6a", "#4c2648"],
];
const A_NONE = 0, A_FAINT = 1;
const ABRASH: readonly Option[] = [["None", 30, 0], ["Faint", 50, 0], ["Strong", 20, 0]];
const FR_KNOTTED = 1, FR_BRAIDED = 2;
const FRINGES: readonly Option[] = [["Loose", 50, 0], ["Knotted", 35, 0], ["Braided", 15, 0]];
const MARKS = ["None", "Nazar Bead", "On the Loom", "Nazar Bead + On the Loom"];

/** Rarity: sum of the drawn traits' scores (a trait pinned by params scores 0). */
const SCORE_NAZAR = 3, SCORE_LOOM = 4, SCORE_MAIN_RARE = 1;
const TIERS: readonly [number, string][] = [[7, "Mythic"], [5, "Legendary"], [3, "Rare"], [1, "Uncommon"]];

export const KILIMV2_TRAIT_TYPES = ["Intent", "Main Motif", "Companions", "Layout", "Border", "Dyes", "Weaver's Mark", "Rarity"] as const;
export type KilimV2TraitType = (typeof KILIMV2_TRAIT_TYPES)[number];
export const KILIMV2_RARITY_TIERS = ["Common", "Uncommon", "Rare", "Legendary", "Mythic"] as const;
export const KILIMV2_MAX_SVG_BYTES = 28672;

/** kilim.gno ParamsSchema, byte for byte. */
export const KILIMV2_PARAMS_SCHEMA =
  `{"type":"object","properties":{` +
  `"intent":{"type":"string","title":"Intent","enum":["Seeded","Protection","Abundance","Wish","Strength"],"default":"Seeded"},` +
  `"layout":{"type":"string","title":"Layout","enum":["Seeded","Three Göls","Great Göl","Lattice","Bands","Mihrab"],"default":"Seeded"},` +
  `"dyes":{"type":"string","title":"Dyes","enum":["Seeded","Madder & Indigo","Buckthorn Gold","Walnut & Fleece",` +
  `"Pomegranate","Night Indigo","Highland Green","Sinopia Earth","Saffron & Plum"],"default":"Seeded"}}}`;

/** Canonical form of the defaults; renders exactly like "". */
export const KILIMV2_DEFAULT_PARAMS = `{"intent":"Seeded","layout":"Seeded","dyes":"Seeded"}`;

export interface KilimV2Config {
  intent: number; // -1: seeded
  layout: number; // -1: seeded
  dyes: number; // -1: seeded
}

const enumIndex = (v: string, table: readonly Option[]): number | null =>
  v === "Seeded" ? -1 : ((i) => (i < 0 ? null : i))(table.findIndex((o) => o[0] === v));

/** kilim.gno ParseParams: "" or the canonical JSON Studio sends, nothing else. */
export function parseKilimV2Params(params: string): KilimV2Config | null {
  if (params === "") return { intent: -1, layout: -1, dyes: -1 };
  const m = /^\{"intent":"([^"]*)","layout":"([^"]*)","dyes":"([^"]*)"\}$/.exec(params);
  if (!m) return null;
  const intent = enumIndex(m[1]!, INTENTS);
  const layout = enumIndex(m[2]!, LAYOUTS);
  const dyes = enumIndex(m[3]!, DYES);
  if (intent === null || layout === null || dyes === null) return null;
  return { intent, layout, dyes };
}

export function validateKilimV2Params(params: string): boolean {
  return parseKilimV2Params(params) !== null;
}

function config(params: string): KilimV2Config {
  const cfg = parseKilimV2Params(params);
  if (!cfg) throw new Error(`kilimv2: params must be "" or the canonical JSON`);
  return cfg;
}

interface Draw {
  intent: number;
  motifs: [number, number, number]; // main, second, third
  layout: number;
  border: number;
  dyes: number;
  abrash: number;
  fringe: number;
  nazar: boolean;
  loom: boolean;
  score: number;
  rarity: string;
}

/** Draw order is part of the contract: changing it changes every token. */
function derive(seed: string, cfg: KilimV2Config): Draw {
  const r = new Rng(seed + "|traits");
  let intent = pick(r, INTENTS);
  const r0 = r.intn(60), r1 = r.intn(60), r2 = r.intn(100), r3 = r.intn(60);
  let layout = pick(r, LAYOUTS);
  const border = pick(r, BORDERS);
  let dyes = pick(r, DYES);
  const abrash = pick(r, ABRASH);
  const fringe = pick(r, FRINGES);
  const nazar = r.intn(100) < 9;
  const loom = r.intn(100) < 5;
  // params override after the draws, so the stream never shifts
  let score = 0;
  if (cfg.intent >= 0) intent = cfg.intent;
  else score += INTENTS[intent]![2];
  if (cfg.layout >= 0) layout = cfg.layout;
  else score += LAYOUTS[layout]![2];
  if (cfg.dyes >= 0) dyes = cfg.dyes;
  else score += DYES[dyes]![2];
  const fam = FAMILIES[intent]!;
  const n = fam.length;
  const main = fam[r0 % n]!;
  const rest: number[] = [];
  for (const k of fam) if (k !== main) rest.push(k);
  const second = rest[r1 % (n - 1)]!;
  let third: number;
  if (r2 < 55) {
    const others: number[] = [];
    for (let k = 0; k < KILIMV2_MOTIFS.length; k++) if (k !== main && k !== second) others.push(k);
    third = others[r3 % others.length]!;
  } else {
    const rest2: number[] = [];
    for (const k of rest) if (k !== second) rest2.push(k);
    third = rest2[r3 % rest2.length]!;
  }
  if (main === HAYAT || main === SANDIK) score += SCORE_MAIN_RARE;
  if (nazar) score += SCORE_NAZAR;
  if (loom) score += SCORE_LOOM;
  let rarity = "Common";
  for (const [cut, name] of TIERS) {
    if (score >= cut) {
      rarity = name;
      break;
    }
  }
  return { intent, motifs: [main, second, third], layout, border, dyes, abrash, fringe, nazar, loom, score, rarity };
}

export type KilimV2Traits = Record<KilimV2TraitType, string> & { Score: number };

function traitsOf(d: Draw): KilimV2Traits {
  const [m0, m1, m2] = d.motifs.map((k) => KILIMV2_MOTIFS[k]!);
  return {
    Intent: INTENTS[d.intent]![0],
    "Main Motif": `${m0!.name}: ${m0!.meaning}`,
    Companions: `${m1!.name} (${m1!.gloss}) + ${m2!.name} (${m2!.gloss})`,
    Layout: LAYOUTS[d.layout]![0],
    Border: `${BORDERS[d.border]![0]}: ${BORDER_MEANINGS[d.border]}`,
    Dyes: DYES[d.dyes]![0],
    "Weaver's Mark": MARKS[(d.nazar ? 1 : 0) + (d.loom ? 2 : 0)]!,
    Rarity: d.rarity,
    Score: d.score,
  };
}

export function kilimV2Traits(seed: string, params = ""): KilimV2Traits {
  return traitsOf(derive(seed, config(params)));
}

/** "Intent=…;Main Motif=…;…;Rarity=…" in manifest order (the golden-vector form). */
export function kilimV2TraitString(seed: string, params = ""): string {
  const t = kilimV2Traits(seed, params);
  return KILIMV2_TRAIT_TYPES.map((k) => `${k}=${t[k]}`).join(";");
}

export interface KilimV2Trait {
  trait_type: KilimV2TraitType;
  value: string;
}

export function kilimV2TraitList(seed: string, params = ""): KilimV2Trait[] {
  const t = kilimV2Traits(seed, params);
  return KILIMV2_TRAIT_TYPES.map((k) => ({ trait_type: k, value: t[k] }));
}

/**
 * The künye number: Input.TokenID read as a decimal, modulo 2^14 (the band
 * has 14 bits; core's supply cap is 10,000). Anything but ASCII digits is 0.
 */
export function kunyeNumber(tokenId: string): number {
  let v = 0;
  for (let i = 0; i < tokenId.length; i++) {
    const c = tokenId.charCodeAt(i);
    if (c < 48 || c > 57) return 0;
    v = (v * 10 + (c - 48)) % 16384;
  }
  return v;
}

// --- the loom -------------------------------------------------------------------

const W = 49, H = 75; // cells
const FX0 = 8, FY0 = 8, FX1 = W - 9, FY1 = H - 9, CX = 24, CY = 37;
const G = 0, D = 1, M = 2, S = 3, L = 4, A = 5, AB = 6, NZ = 7, NW = 8;
const NCOL = 9;
const CELL = 11, OX = 24, OY = 36;
const PW = W * CELL + 2 * OX, PH = H * CELL + 2 * OY;

const div = (a: number, b: number) => Math.trunc(a / b);
const floorMod = (a: number, b: number) => ((a % b) + b) % b;
const iabs = (a: number) => (a < 0 ? -a : a);

class Loom {
  g = new Uint8Array(W * H);
  set(x: number, y: number, c: number) {
    if (x >= 0 && y >= 0 && x < W && y < H) this.g[y * W + x] = c;
  }
  /** Paints a bitmap centred on (mx, my), clipped to the field. cmap: [#, +, o]. */
  stamp(bm: readonly string[], mx: number, my: number, sc: number, cmap: readonly number[], mirror: boolean) {
    const h = bm.length, w = bm[0]!.length;
    const ox = mx - div(w * sc, 2), oy = my - div(h * sc, 2);
    for (let j = 0; j < h; j++) {
      const row = bm[j]!;
      for (let i = 0; i < w; i++) {
        const ch = row.charCodeAt(mirror ? w - 1 - i : i);
        if (ch === 46) continue; // '.'
        const c = ch === 35 ? cmap[0]! : ch === 43 ? cmap[1]! : cmap[2]!;
        for (let a = 0; a < sc; a++) {
          const X = ox + i * sc + a;
          if (X < FX0 || X > FX1) continue;
          for (let b = 0; b < sc; b++) {
            const Y = oy + j * sc + b;
            if (Y >= FY0 && Y <= FY1) this.g[Y * W + X] = c;
          }
        }
      }
    }
  }
  /** The box around a w x h motif plus one cell is inside the field and all ground. */
  free(mx: number, my: number, w: number, h: number): boolean {
    const y0 = my - (h >> 1) - 1, y1 = my + (h >> 1) + 1, x0 = mx - (w >> 1) - 1, x1 = mx + (w >> 1) + 1;
    if (x0 < FX0 || x1 > FX1 || y0 < FY0 || y1 > FY1) return false;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (this.g[y * W + x] !== G) return false;
    return true;
  }
  /** A stepped hexagonal göl: outline, a ring, the fill, and hooks on its slopes. */
  hexgol(gx: number, gy: number, a: number, b: number, c: number, fill: number, ring: number) {
    for (let y = gy - b - 2; y <= gy + b + 2; y++) {
      if (y < FY0 || y > FY1) continue;
      for (let x = gx - a - 2; x <= gx + a + 2; x++) {
        if (x < FX0 || x > FX1) continue;
        const dx = x - gx, dy = y - gy;
        const ax = iabs(dx), ay = iabs(dy);
        if (ax <= a && ay <= b && ax + ay <= c) {
          let col = fill;
          if (ax + 1 > a || ay + 1 > b || ax + ay + 1 > c) col = D;
          else if (ax + 2 > a || ay + 2 > b || ax + ay + 2 > c) col = ring;
          this.g[y * W + x] = col;
        } else {
          const s = ax + ay;
          if (s === c + 1 && ay < b && ax < a && ((dx + dy) & 3) === 0) this.g[y * W + x] = D;
          if (s === c + 2 && ay < b - 1 && ax < a - 1 && ((dx + dy) & 3) === 1) this.g[y * W + x] = D;
        }
      }
    }
  }
}

/** Motif colours on bare ground: a dark outline, or a light one on the three dark grounds. */
const ON_GROUND = [D, L, S], ON_DARK_GROUND = [L, S, M];
const DARK_GROUND = [false, false, false, true, true, false, false, true];
const onFill = (f: number) => [D, f === L ? S : L, f === S ? M : S];

function border(lm: Loom, kind: number, bBg: number) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (x >= FX0 && x <= FX1 && y >= FY0 && y <= FY1) continue;
      let e = x;
      if (y < e) e = y;
      if (W - 1 - x < e) e = W - 1 - x;
      if (H - 1 - y < e) e = H - 1 - y;
      if (e === 0 || e === 7) {
        lm.g[y * W + x] = D;
        continue;
      }
      let c = bBg;
      if ((x < 7 || x > W - 8) && (y < 7 || y > H - 8)) {
        // corner rosette (centre at 3.5 cells from the edge: doubled coordinates)
        const vx = x < 7 ? iabs(2 * x - 7) : iabs(2 * x - (2 * W - 9));
        const vy = y < 7 ? iabs(2 * y - 7) : iabs(2 * y - (2 * H - 9));
        const v = vx + vy;
        c = v <= 2 ? S : v <= 4 ? D : v <= 6 ? A : bBg;
      } else {
        let t: number, dd: number;
        if (e === y) { t = x; dd = y - 1; }
        else if (e === H - 1 - y) { t = x; dd = H - 2 - y; }
        else if (e === x) { t = y; dd = x - 1; }
        else { t = y; dd = W - 2 - x; }
        if (kind === B_WOLF) {
          const k = (t - 1) % 6;
          const up = [0, 1, 2, 3, 2, 1][k]!, dn = [3, 2, 1, 0, 1, 2][k]!;
          if (dd < up) c = D;
          else if (5 - dd < dn) c = S;
        } else if (kind === B_WATER) {
          const k = t % 8;
          const z = [1, 2, 3, 4, 4, 3, 2, 1][k]!, zp = [1, 1, 2, 3, 4, 4, 3, 2][k]!;
          if (dd === z || dd === zp) c = D;
          else if ((k === 0 || k === 1) && dd === 4) c = A;
          else if ((k === 4 || k === 5) && dd === 1) c = S;
        } else if (kind === B_EYES) {
          const k = (t - 1) % 7;
          const v = iabs(2 * k - 6) + iabs(2 * dd - 5);
          if (v <= 1) c = L;
          else if (v <= 3) c = A;
          else if (v <= 5) c = D;
        } else if (kind === B_AMULETS) {
          const k = (t - 1) % 12, kk = k % 6;
          if (iabs(2 * kk - 5) <= 2 * (k < 6 ? 5 - dd : dd) - 4) c = k < 6 ? D : S;
        } else {
          const sx = (t - 1) % 7 - 1;
          if (sx >= 0 && sx < 5 && dd < 5) {
            const ch = KYILDIZ[dd]!.charCodeAt(sx);
            if (ch !== 46) c = ch === 111 ? S : D;
          }
        }
      }
      lm.g[y * W + x] = c;
    }
  }
}

function field(lm: Loom, layout: number, mo: readonly number[], og: readonly number[]) {
  const bm = (k: number) => KILIMV2_MOTIFS[k]!.bm;
  const [main, second, third] = [mo[0]!, mo[1]!, mo[2]!];
  if (layout === L_THREE) {
    // top to bottom the göls read as a sentence: second, main, third
    const fills = [M, A, M], ks = [second, main, third], ys = [CY - 19, CY, CY + 19];
    for (let i = 0; i < 3; i++) {
      lm.hexgol(CX, ys[i]!, 13, 8, 17, fills[i]!, L);
      lm.stamp(bm(ks[i]!), CX, ys[i]!, 1, onFill(fills[i]!), false);
      lm.stamp(TOHUM, CX - 9, ys[i]!, 1, onFill(fills[i]!), false);
      lm.stamp(TOHUM, CX + 9, ys[i]!, 1, onFill(fills[i]!), false);
    }
    for (const yy of [CY - 28, CY - 10, CY + 10, CY + 28])
      for (const xx of [FX0 + 3, FX1 - 3]) if (lm.free(xx, yy, 3, 3)) lm.stamp(TOHUM, xx, yy, 1, og, false);
    for (const yy of [CY - 9, CY + 9])
      for (const xx of [FX0 + 5, FX1 - 5]) if (lm.free(xx, yy, 5, 5)) lm.stamp(KGOZ, xx, yy, 1, og, false);
  } else if (layout === L_GREAT) {
    // end panels [second, third, second] around one great göl with the main motif twice its size
    for (const [y0, y1, sep] of [[FY0, FY0 + 11, FY0 + 12], [FY1 - 11, FY1, FY1 - 12]] as const) {
      for (let y = y0; y <= y1; y++) for (let x = FX0; x <= FX1; x++) lm.g[y * W + x] = A;
      for (let x = FX0; x <= FX1; x++) lm.g[sep * W + x] = D;
      const my = y0 + 6;
      lm.stamp(bm(second), CX - 11, my, 1, onFill(A), false);
      lm.stamp(bm(third), CX, my, 1, onFill(A), false);
      lm.stamp(bm(second), CX + 11, my, 1, onFill(A), true);
    }
    lm.hexgol(CX, CY, 14, 16, 26, M, L);
    lm.hexgol(CX, CY, 10, 12, 18, A, L);
    lm.stamp(bm(main), CX, CY, 2, onFill(A), false);
    for (const yy of [CY - 13, CY + 13])
      for (const xx of [FX0 + 2, FX1 - 2]) if (lm.free(xx, yy, 3, 3)) lm.stamp(TOHUM, xx, yy, 1, og, false);
  } else if (layout === L_LATTICE) {
    for (let y = FY0; y <= FY1; y++) {
      for (let x = FX0; x <= FX1; x++) {
        const u = floorMod(x - CX + (y - CY) + 11, 22), v = floorMod(x - CX - (y - CY) + 11, 22);
        if (u === 0 || v === 0) lm.g[y * W + x] = D;
        else if (u === 1 || v === 1 || u === 21 || v === 21) lm.g[y * W + x] = S;
      }
    }
    // centre column: the main motif with the third above and below; the sides carry the second
    for (let j = -3; j <= 3; j++) {
      for (let i = -1; i <= 1; i++) {
        if (floorMod(i + j, 2) !== 0) continue;
        if (i === 0) lm.stamp(bm(j === 0 ? main : third), CX, CY + 11 * j, 1, og[0] === D ? [D, L, A] : [L, S, A], false);
        else lm.stamp(bm(second), CX + 11 * i, CY + 11 * j, 1, og, i > 0);
      }
    }
  } else if (layout === L_BANDS) {
    const ks = [main, second, third, main], bgs = [G, M, A, G];
    let y = FY0 + 1;
    for (let bi = 0; bi < 4; bi++) {
      const bg = bgs[bi]!;
      for (let yy = y; yy < y + 13; yy++) for (let x = FX0; x <= FX1; x++) lm.g[yy * W + x] = bg;
      const cm = bg === G ? og : onFill(bg);
      lm.stamp(bm(ks[bi]!), CX - 11, y + 6, 1, cm, false);
      lm.stamp(bm(ks[bi]!), CX, y + 6, 1, cm, false);
      lm.stamp(bm(ks[bi]!), CX + 11, y + 6, 1, cm, true);
      y += 13;
      if (bi < 3) {
        for (let x = FX0; x <= FX1; x++) {
          const z = (x & 3) === 1 || (x & 3) === 2 ? 1 : 0;
          lm.g[(y + z) * W + x] = D;
          lm.g[(y + 1 - z) * W + x] = L;
        }
        y += 2;
      }
    }
  } else {
    // mihrab: a stepped prayer niche over a base panel
    const top = FY0 + 1, base = FY1 - 14;
    const inN = (x: number, y: number) => iabs(x - CX) <= 13 && y >= top + iabs(x - CX) && y <= base;
    for (let y = FY0; y <= FY1; y++) {
      for (let x = FX0; x <= FX1; x++) {
        let c: number;
        if (y > base) c = y === base + 1 ? D : M;
        else if (inN(x, y)) c = !inN(x + 1, y) || !inN(x - 1, y) || !inN(x, y - 1) || !inN(x, y + 1) ? D : G;
        else c = inN(x + 1, y) || inN(x - 1, y) || inN(x, y + 1) ? L : M;
        lm.g[y * W + x] = c;
      }
    }
    lm.stamp(bm(second), CX, top + 12, 1, og, false);
    lm.stamp(bm(main), CX, base - 12, 2, og, false);
    lm.stamp(bm(third), CX - 9, base + 7, 1, onFill(M), false);
    lm.stamp(bm(third), CX + 9, base + 7, 1, onFill(M), true);
    for (const xx of [FX0 + 3, FX1 - 3]) lm.stamp(KYILDIZ, xx, FY0 + 4, 1, onFill(M), false);
  }
}

const FRINGE_SHADE = "#b3a27f", FRINGE = "#e2d6bb", FRINGE_KNOT = "#a8977a", FRINGE_BRAID = "#8f7f63";

function fringeGroup(y: number, flip: boolean, knots: string, braided: boolean): string {
  let s = `<g transform="translate(0 ${y})${flip ? " scale(1 -1)" : ""}"><use href="#f" stroke="${FRINGE_SHADE}" stroke-width="3.2"/><use href="#f" stroke="${FRINGE}" stroke-width="1.8"/>`;
  if (knots !== "") s += `<path d="${knots}" stroke="${FRINGE_KNOT}" stroke-width="5"/>`;
  if (braided) s += `<use href="#f" stroke="${FRINGE_BRAID}" stroke-width="1" stroke-dasharray="2 3"/>`;
  return s + "</g>";
}

function describe(d: Draw, tokenNo: number): string {
  let s = `<title>Kilim, Niyet: ${INTENTS[d.intent]![0]}</title><desc>`;
  for (let i = 0; i < 3; i++) {
    const m = KILIMV2_MOTIFS[d.motifs[i]!]!;
    s += `${m.name}: ${m.meaning}. `;
  }
  return s + `${BORDERS[d.border]![0]}: ${BORDER_MEANINGS[d.border]}. Künye ${tokenNo}.</desc>`;
}

/** Render(Input{Seed, Params, TokenID}). */
export function kilimV2Svg(seed: string, params = "", tokenId = "0"): string {
  const d = derive(seed, config(params));
  const P = PALETTES[d.dyes]!;
  const r = new Rng(seed + "|art"); // separate stream: trait draws never shift the art
  const lm = new Loom();
  const bBg = r.intn(2) === 0 ? M : L;
  border(lm, d.border, bBg);
  field(lm, d.layout, d.motifs, DARK_GROUND[d.dyes] ? ON_DARK_GROUND : ON_GROUND);

  // abrash: a new dye lot recolours the ground in a few weft bands
  if (d.abrash !== A_NONE) {
    const nb = d.abrash === A_FAINT ? 2 : 4, hmax = d.abrash === A_FAINT ? 4 : 7;
    for (let b = 0; b < nb; b++) {
      const y0 = r.between(FY0, FY1 - 4), hh = r.between(2, hmax);
      for (let y = y0; y < y0 + hh && y <= FY1; y++)
        for (let x = FX0; x <= FX1; x++) if (lm.g[y * W + x] === G) lm.g[y * W + x] = AB;
    }
  }
  // nazar bead: one blue eye that breaks the symmetry on purpose
  // (on bare ground when one of 40 tries finds room, else over the last spot tried)
  if (d.nazar) {
    let x = 0, y = 0;
    for (let tries = 0; tries < 40; tries++) {
      x = r.between(FX0 + 3, FX1 - 3);
      y = r.between(FY0 + 3, FY1 - 3);
      if (iabs(x - CX) >= 4 && lm.free(x, y, 5, 5)) break;
    }
    for (let j = -2; j <= 2; j++) {
      for (let i = -2; i <= 2; i++) {
        const v = iabs(i) + iabs(j);
        if (v <= 2) lm.g[(y + j) * W + x + i] = v === 2 ? NZ : v === 1 ? NW : D;
      }
    }
  }
  // künye: the token number in 14 bits on the bottom frame line
  const tokenNo = kunyeNumber(tokenId);
  const ky = H - 8;
  lm.g[ky * W + CX - 15] = L;
  lm.g[ky * W + CX + 15] = L;
  for (let i = 0; i < 14; i++) lm.g[ky * W + CX - 13 + 2 * i] = (tokenNo >> (13 - i)) & 1 ? S : A;
  // on the loom: the top rows are not woven yet
  const cut = d.loom ? r.between(10, 24) : 0;
  const noise = r.between(1, 999);

  // --- SVG ---
  const cnt = new Array<number>(NCOL).fill(0);
  for (let i = cut * W; i < W * H; i++) cnt[lm.g[i]!]!++;
  let bg = 0;
  for (let i = 1; i < NCOL; i++) if (cnt[i]! > cnt[bg]!) bg = i;
  const cols = [P[0]!, P[1]!, P[2]!, P[3]!, P[4]!, P[5]!, P[6]!, "#2d6db5", "#f4f1ea"];
  const paths: string[] = new Array<string>(NCOL).fill("");
  for (let y = cut; y < H; y++) {
    const last = [-1, -1, -1, -1, -1, -1, -1, -1, -1];
    let x = 0;
    while (x < W) {
      const c = lm.g[y * W + x]!;
      let e = x;
      while (e + 1 < W && lm.g[y * W + e + 1] === c) e++;
      if (c !== bg) {
        if (last[c]! >= 0) paths[c] += `m${x - last[c]!} 0h${e - x + 1}`;
        else paths[c] += `M${x} ${y}h${e - x + 1}`;
        last[c] = e + 1;
      }
      x = e + 1;
    }
  }
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PW} ${PH}" width="${PW}" height="${PH}">`);
  out.push(describe(d, tokenNo));
  out.push(
    `<defs><pattern id="w" width="${CELL}" height="${CELL}" patternUnits="userSpaceOnUse">` +
      `<path d="M0 1h11M0 6h11" stroke="#fff" stroke-opacity=".08"/><path d="M0 3.5h11M0 9h11" stroke="#000" stroke-opacity=".09"/>` +
      `<path d="M3 0v11M8 0v11" stroke="#000" stroke-opacity=".035"/></pattern>` +
      `<filter id="n" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".01 .5" numOctaves="2" seed="${noise}"/>` +
      `<feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2 1.1"/></filter>` +
      `<filter id="s" x="-.1" y="-.1" width="1.2" height="1.2"><feGaussianBlur stdDeviation="6"/></filter><path id="f" d="`,
  );
  for (let i = 0; i < 2 * W; i++) out.push(`M${OX + 3 + div(11 * i + 1, 2)} 0v${16 + r.intn(9)}`);
  out.push(`"/></defs><rect width="${PW}" height="${PH}" fill="#ece5d6"/>`);
  const top = OY + cut * CELL, rw = W * CELL, rh = (H - cut) * CELL;
  out.push(`<rect x="${OX + 3}" y="${top + 6}" width="${rw}" height="${rh}" fill="#000" opacity=".22" filter="url(#s)"/>`);
  let knots = "";
  if (d.fringe === FR_KNOTTED) for (let i = 0; i < 25; i++) knots += `M${OX + 6 + 22 * i} 6h8`;
  if (!d.loom) out.push(fringeGroup(OY, true, knots, d.fringe === FR_BRAIDED));
  out.push(fringeGroup(OY + H * CELL, false, knots, d.fringe === FR_BRAIDED));
  out.push(`<g transform="translate(${OX} ${OY}) scale(${CELL})" shape-rendering="crispEdges">`);
  if (d.loom) {
    let warp = "";
    for (let x = 0; x < W; x++) warp += `M${x}.5 -4v${cut + 4}`;
    out.push(`<rect y="-4" width="${W}" height="${cut + 4}" fill="#3b2f25"/><path d="${warp}" stroke="${P[4]}" stroke-width=".22"/>`);
  }
  out.push(`<rect y="${cut}" width="${W}" height="${H - cut}" fill="${cols[bg]}"/><g transform="translate(0 .5)" stroke-width="1.02">`);
  for (let c = 0; c < NCOL; c++) if (paths[c] !== "") out.push(`<path stroke="${cols[c]}" d="${paths[c]}"/>`);
  out.push(`</g>`);
  if (d.loom) {
    out.push(`<rect x="-1" y="${cut - 1}" width="${W + 2}" height="1" fill="#7a5a3a"/>`);
    out.push(`<path d="M${r.between(5, 20)} ${cut}q4 3 9 1t8 4" stroke="${P[2]}" stroke-width=".35" fill="none"/>`);
  }
  out.push(`</g><rect x="${OX}" y="${top}" width="${rw}" height="${rh}" fill="url(#w)"/>`);
  out.push(`<rect x="${OX}" y="${top}" width="${rw}" height="${rh}" filter="url(#n)" opacity=".3"/></svg>`);
  return out.join("");
}

/** Same output as the chain: Render(Input{Seed, Params, TokenID}) and Traits(...). */
export function render(seedHex: string, params = "", tokenId = "0"): { svg: string; traits: KilimV2Trait[] } {
  return { svg: kilimV2Svg(seedHex, params, tokenId), traits: kilimV2TraitList(seedHex, params) };
}
