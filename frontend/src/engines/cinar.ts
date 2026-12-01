/**
 * TypeScript twin of the Çınar engine (realms/p/<ns>/sinopia/art/cinar/v1,
 * cinar.gno): a living plane tree that grows with the token's age, turns with
 * the chain's seasons and keeps its owners in its bark and roots.
 *
 * Byte-identical with the Gno engine: the RNG is uint64 (BigInt, the v1
 * engines' FNV-1a + splitmix64 stream), every other value is a small integer.
 * Go's `/` truncates, so every division here goes through `div` (Math.trunc);
 * `%` behaves the same in both languages. Golden vectors in cinar.test.ts are
 * asserted unchanged by cinar_test.gno.
 *
 * Living: the art depends on the chain inputs core passes in engine.Input —
 * Height, MintHeight, LastMoveHeight and Moves — so the site never trusts a
 * local render as the token's art (localArt.ts); this twin is for the "today"
 * view, the time slider and verification against core.RenderWithInput.
 */

// ---------------------------------------------------------------------------
// Chain time
// ---------------------------------------------------------------------------

/** Blocks per chain day (3.6 s blocks; Onyx ~3.62 s, gnoland-1 ~3.55 s measured 2026-11-11). */
export const CINAR_BLOCKS_PER_DAY = 24_000;
/** A chain year is 365 chain days; each season a quarter of it. */
export const CINAR_BLOCKS_PER_YEAR = 365 * CINAR_BLOCKS_PER_DAY;
export const CINAR_BLOCKS_PER_SEASON = CINAR_BLOCKS_PER_YEAR / 4;
/**
 * Calendar anchor: (Height + offset) mod year = 0 at the spring equinox.
 * gnoland-1 height 1,480,355 was 2026-11-11 (236 days after 20 March).
 */
export const CINAR_CALENDAR_OFFSET = 4_184_000;
/** Ages at which the tree reaches full size, and roots full depth (days). */
export const CINAR_FULL_GROWTH_DAYS = 1095;
export const CINAR_FULL_ROOTS_DAYS = 365;
const MAX_U32 = 4294967295;

export const CINAR_SEASONS = ["Spring", "Summer", "Autumn", "Winter"] as const;

/** engine.Input, field for field. Heights and moves may be number or bigint. */
export interface CinarInput {
  seed: string;
  params?: string;
  collectionId?: string;
  tokenId?: string;
  mintHeight: number | bigint;
  lastMoveHeight: number | bigint;
  moves: number | bigint;
  height: number | bigint;
}

/** engine.SampleInput(): the fingerprint input (Height = MintHeight = LastMoveHeight = 1). */
export const CINAR_SAMPLE_SEED = "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675";
export function cinarSampleInput(seed = CINAR_SAMPLE_SEED): CinarInput {
  return { seed, params: "", collectionId: "0", tokenId: "0", mintHeight: 1, lastMoveHeight: 1, moves: 0, height: 1 };
}

const div = (a: number, b: number): number => Math.trunc(a / b);

function u32(v: number | bigint): number {
  if (typeof v === "bigint") return v < 0n ? 0 : v > BigInt(MAX_U32) ? MAX_U32 : Number(v);
  if (!Number.isFinite(v) || v < 0) return 0;
  return v > MAX_U32 ? MAX_U32 : Math.trunc(v);
}

/** Everything the art reads from chain time, after clamping (cinar.gno clock). */
export interface CinarClock {
  height: number;
  mintHeight: number;
  lastMoveHeight: number;
  moves: number;
  ageDays: number;
  holdDays: number;
  season: number; // 0 spring .. 3 winter
  progress: number; // 0..999 within the season
  yearAngle: number; // 0..255, spring equinox = 0
  day: number; // chain day number (changes the daily details)
}

export function cinarClock(input: CinarInput): CinarClock {
  const height = u32(input.height);
  let mintHeight = u32(input.mintHeight);
  let lastMoveHeight = u32(input.lastMoveHeight);
  const moves = u32(input.moves);
  if (mintHeight > height) mintHeight = height;
  if (lastMoveHeight < mintHeight) lastMoveHeight = mintHeight;
  if (lastMoveHeight > height) lastMoveHeight = height;
  const t = (height + CINAR_CALENDAR_OFFSET) % CINAR_BLOCKS_PER_YEAR;
  return {
    height,
    mintHeight,
    lastMoveHeight,
    moves,
    ageDays: div(height - mintHeight, CINAR_BLOCKS_PER_DAY),
    holdDays: div(height - lastMoveHeight, CINAR_BLOCKS_PER_DAY),
    season: div(t, CINAR_BLOCKS_PER_SEASON),
    progress: div((t % CINAR_BLOCKS_PER_SEASON) * 1000, CINAR_BLOCKS_PER_SEASON),
    yearAngle: div(t * 256, CINAR_BLOCKS_PER_YEAR),
    day: div(height + CINAR_CALENDAR_OFFSET, CINAR_BLOCKS_PER_DAY),
  };
}

// ---------------------------------------------------------------------------
// RNG: FNV-1a 64 over the stream name, then splitmix64 (the v1 engines' stream)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Traits
// ---------------------------------------------------------------------------

const SPECIES: readonly Option[] = [["Oriental Plane", 34, 0], ["Olive", 24, 0], ["Judas Tree", 24, 0], ["Cypress", 18, 1]];
const SETTINGS: readonly Option[] = [["Hill", 30, 0], ["Courtyard", 24, 0], ["Shore", 24, 1], ["Steppe", 22, 0]];
const MARKS: readonly Option[] = [["None", 88, 0], ["Lightning Scar", 5, 2], ["Wish Tree", 4, 3], ["White Tree", 3, 4]];
const SP_PLANE = 0, SP_OLIVE = 1, SP_JUDAS = 2, SP_CYPRESS = 3;
const SET_HILL = 0, SET_COURTYARD = 1, SET_SHORE = 2;
const MK_LIGHTNING = 1, MK_WISH = 2, MK_WHITE = 3;

export const CINAR_TRAIT_TYPES = ["Species", "Setting", "Season", "Stage", "Roots", "Notches", "Mark", "Rarity"] as const;
export type CinarTraitType = (typeof CINAR_TRAIT_TYPES)[number];
export const CINAR_RARITY_TIERS = ["Common", "Uncommon", "Rare", "Legendary", "Mythic"] as const;

/** cinar.gno ParamsSchema, byte for byte. */
export const CINAR_PARAMS_SCHEMA =
  `{"type":"object","properties":{` +
  `"species":{"type":"string","title":"Species","enum":["Seeded","Oriental Plane","Olive","Judas Tree","Cypress"],` +
  `"default":"Seeded"},` +
  `"setting":{"type":"string","title":"Setting","enum":["Seeded","Hill","Courtyard","Shore","Steppe"],` +
  `"default":"Seeded"}}}`;

/** Canonical form of the defaults; renders exactly like "". */
export const CINAR_DEFAULT_PARAMS = `{"species":"Seeded","setting":"Seeded"}`;

export interface CinarConfig {
  species: number; // -1: seeded
  setting: number; // -1: seeded
}

const enumIndex = (v: string, table: readonly Option[]): number | null =>
  v === "Seeded" ? -1 : ((i) => (i < 0 ? null : i))(table.findIndex((o) => o[0] === v));

/** cinar.gno ParseParams: "" or the canonical JSON Studio sends, nothing else. */
export function parseCinarParams(params: string): CinarConfig | null {
  if (params === "") return { species: -1, setting: -1 };
  const m = /^\{"species":"([^"]*)","setting":"([^"]*)"\}$/.exec(params);
  if (!m) return null;
  const species = enumIndex(m[1]!, SPECIES);
  const setting = enumIndex(m[2]!, SETTINGS);
  if (species === null || setting === null) return null;
  return { species, setting };
}

export function validateCinarParams(params: string): boolean {
  return parseCinarParams(params) !== null;
}

function mustConfig(params: string | undefined): CinarConfig {
  const cfg = parseCinarParams(params ?? "");
  if (!cfg) throw new Error("cinar: invalid params");
  return cfg;
}

interface Draw {
  species: number;
  setting: number;
  mark: number;
  score: number;
  rarity: string;
}

function derive(seed: string, cfg: CinarConfig): Draw {
  const r = new Rng(seed + "|traits");
  let species = pick(r, SPECIES);
  let setting = pick(r, SETTINGS);
  const mark = pick(r, MARKS);
  let score = MARKS[mark]![2];
  if (cfg.species >= 0) species = cfg.species;
  else score += SPECIES[species]![2];
  if (cfg.setting >= 0) setting = cfg.setting;
  else score += SETTINGS[setting]![2];
  const rarity = score >= 5 ? "Mythic" : score >= 4 ? "Legendary" : score >= 2 ? "Rare" : score >= 1 ? "Uncommon" : "Common";
  return { species, setting, mark, score, rarity };
}

const stageOf = (age: number) => (age < 30 ? "Sapling" : age < 180 ? "Young" : age < 730 ? "Mature" : "Venerable");
const rootsOf = (hold: number) => (hold < 30 ? "Fresh" : hold < 180 ? "Settled" : hold < 365 ? "Deep" : "Ancient");
const notchesOf = (m: number) =>
  m === 0 ? "First Owner" : m === 1 ? "1 Notch" : m <= 4 ? "2-4 Notches" : m <= 9 ? "5-9 Notches" : "10+ Notches";

export type CinarTraits = Record<CinarTraitType, string> & { Score: number };

export function cinarTraits(input: CinarInput): CinarTraits {
  const d = derive(input.seed, mustConfig(input.params));
  const c = cinarClock(input);
  return {
    Species: SPECIES[d.species]![0],
    Setting: SETTINGS[d.setting]![0],
    Season: CINAR_SEASONS[c.season]!,
    Stage: stageOf(c.ageDays),
    Roots: rootsOf(c.holdDays),
    Notches: notchesOf(c.moves),
    Mark: MARKS[d.mark]![0],
    Rarity: d.rarity,
    Score: d.score,
  };
}

export interface CinarTrait {
  trait_type: CinarTraitType;
  value: string;
}

export function cinarTraitList(input: CinarInput): CinarTrait[] {
  const t = cinarTraits(input);
  return CINAR_TRAIT_TYPES.map((k) => ({ trait_type: k, value: t[k] }));
}

/** "Type=Value;..." in manifest order (golden vectors). */
export function cinarTraitString(input: CinarInput): string {
  return cinarTraitList(input)
    .map((t) => t.trait_type + "=" + t.value)
    .join(";");
}

// ---------------------------------------------------------------------------
// Integer helpers
// ---------------------------------------------------------------------------

/** sin(a * 2π / 256) * 1024, first quadrant. */
const QSIN = [
  0, 25, 50, 75, 100, 125, 150, 175, 200, 224, 249, 273, 297, 321, 345, 369, 392, 415, 438, 460, 483, 505, 526, 548, 569,
  590, 610, 630, 650, 669, 688, 706, 724, 742, 759, 775, 792, 807, 822, 837, 851, 865, 878, 891, 903, 915, 926, 936, 946,
  955, 964, 972, 980, 987, 993, 999, 1004, 1009, 1013, 1016, 1019, 1021, 1023, 1024, 1024,
];

function sn(a: number): number {
  a = ((a % 256) + 256) % 256;
  if (a <= 64) return QSIN[a]!;
  if (a <= 128) return QSIN[128 - a]!;
  if (a <= 192) return -QSIN[a - 128]!;
  return -QSIN[256 - a]!;
}
const cs = (a: number) => sn(a + 64);

function isqrt(n: number): number {
  let lo = 0, hi = 1001; // n <= 1,000,000
  while (hi - lo > 1) {
    const m = div(lo + hi, 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

const clampI = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const itoa = (n: number) => String(n);
/** Tenths as a decimal: 12 -> "1.2", 30 -> "3", 5 -> ".5" style is avoided ("0.5"). */
const f10 = (v: number) => (v % 10 === 0 ? itoa(div(v, 10)) : itoa(div(v, 10)) + "." + itoa(v % 10));

const HEX = "0123456789abcdef";
const unhex = (c: number) => (c >= 97 ? c - 87 : c - 48);
/** a + (b - a) * w / 1000 per channel (w in permille). */
function mix(a: string, b: string, w: number): string {
  let out = "#";
  for (let i = 1; i < 7; i += 2) {
    const x = unhex(a.charCodeAt(i)) * 16 + unhex(a.charCodeAt(i + 1));
    const y = unhex(b.charCodeAt(i)) * 16 + unhex(b.charCodeAt(i + 1));
    const v = clampI(x + div((y - x) * w, 1000), 0, 255);
    out += HEX[v >> 4]! + HEX[v & 15]!;
  }
  return out;
}

/** A season palette value that blends smoothly into the neighbouring seasons. */
function seasonal(p: readonly string[], season: number, prog: number): string {
  if (prog < 500) return mix(p[(season + 3) % 4]!, p[season]!, 500 + prog);
  return mix(p[season]!, p[(season + 1) % 4]!, prog - 500);
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

const W = 600, H = 760, GY = 584;
const MAXB = 250;

/** Species: spread (1/256 turn), ratio ‰, max depth, trunk length px, jitter, lean, 3-split %, curve %. */
const TREE: readonly (readonly number[])[] = [
  [24, 760, 8, 150, 22, 6, 30, 16],
  [30, 700, 7, 116, 40, 12, 18, 30],
  [22, 760, 7, 138, 20, 8, 18, 20],
  [5, 900, 9, 64, 8, 3, 18, 5],
];
const BARK = ["#857560", "#6b6252", "#4f3b2c", "#5a4434"];
/** Branch width per depth, ‰ of the trunk. */
const TAPER = [1000, 640, 420, 280, 190, 130, 90, 62, 43, 30];

const SKY_TOP = ["#cfe6e6", "#a9d0ea", "#e8cda6", "#d3dbe6"];
const SKY_BOT = ["#f6f1de", "#f3efdc", "#f6e9d4", "#f1f3f3"];
const SUN = ["#f6d36a", "#f8c94e", "#f2b25a", "#f2efe4"];
const GRASS = ["#8fb36a", "#7c9b4f", "#b39a5b", "#e6ebee"];
const SEA = ["#7fb0c8", "#6aa6c8", "#7f9fb0", "#9fb3c2"];

/** Leaf colours: [species][season] (a deciduous autumn list is ordered green -> rust). */
const LEAVES: readonly (readonly (readonly string[])[])[] = [
  [["#a8c96f", "#8fb85c"], ["#5d8a3a", "#4c7a33", "#6f9a45"], ["#8a9a3a", "#d6a43a", "#d0702a", "#a8461f"], []],
  [["#8a9a78", "#a3b08f"], ["#7d8f6c", "#97a585"], ["#7a8c68", "#94a382"], ["#76866a", "#8c9a7e"]],
  [["#9cc46a", "#b4d27c"], ["#5f8f3c", "#6f9c48", "#527f34"], ["#a0a040", "#d9b84a", "#c99a3a", "#a0662a"], []],
  [["#3a5a3a", "#2f4a32"], ["#2f4c34", "#24402a"], ["#2f4a30", "#3a5536"], ["#26402c", "#2f4a33"]],
];

interface Branch {
  x: number; y: number; cx: number; cy: number; ex: number; ey: number;
  d: number; kids: number; ang: number; len: number; u1: number; u2: number; jx: number; jy: number;
}

class Out {
  parts: string[] = [];
  w(...s: string[]): void {
    for (const x of s) this.parts.push(x);
  }
  str(): string {
    return this.parts.join("");
  }
}

/** Render(in): the token's SVG for this chain moment. */
export function cinarSvg(input: CinarInput): string {
  const cfg = mustConfig(input.params);
  const seed = input.seed;
  const t = derive(seed, cfg);
  const c = cinarClock(input);
  const sp = t.species;
  const season = c.season, prog = c.progress;
  const evergreen = sp === SP_OLIVE || sp === SP_CYPRESS;
  const white = t.mark === MK_WHITE;

  // --- growth: sqrt curve over three years ---
  const g = isqrt(div(Math.min(c.ageDays, CINAR_FULL_GROWTH_DAYS) * 1_000_000, CINAR_FULL_GROWTH_DAYS));
  const P = TREE[sp]!;
  const [spread, ratio, maxD, L0, jit, bend, split3, curve] = P as [number, number, number, number, number, number, number, number];

  // --- tree structure from the seed alone (breadth first, so a cap trims the crown evenly) ---
  const R = new Rng(seed + "|tree");
  const LR = new Rng(seed + "|leaf");
  const br: Branch[] = [];
  const add = (x: number, y: number, ang: number, len: number, d: number) => {
    const ex = x + div(len * cs(ang), 1024), ey = y + div(len * sn(ang), 1024);
    const off = div(len * R.between(-curve, curve), 100);
    const cx = div(x + ex, 2) + div(off * cs(ang + 64), 1024);
    const cy = div(y + ey, 2) + div(off * sn(ang + 64), 1024);
    const z = LR.next();
    br.push({
      x, y, cx, cy, ex, ey, d, kids: 0, ang, len,
      u1: Number(z % 1000n), u2: Number((z >> 10n) % 1000n),
      jx: Number((z >> 20n) % 9n) - 4, jy: Number((z >> 24n) % 9n) - 4,
    });
  };
  add(0, 0, 192 + R.between(-bend, bend), L0 * 8, 0);
  for (let i = 0; i < br.length; i++) {
    const b = br[i]!;
    if (b.d >= maxD - 1 || b.len < 56) continue;
    const n = b.d === 0 ? 2 : R.intn(100) < split3 ? 3 : 2;
    if (br.length + n > MAXB) break;
    b.kids = n;
    for (let k = 0; k < n; k++) {
      const base = n === 2 ? (k > 0 ? spread : -spread) : (k - 1) * spread;
      let na = b.ang + base + div(R.between(-jit, jit), 2);
      if (sp === SP_CYPRESS) na += div(192 - b.ang, 2);
      add(b.ex, b.ey, na, div(b.len * ratio * R.between(84, 110), 100000), b.d + 1);
    }
  }

  // --- fit the grown tree into the frame (the prototype clipped wide crowns) ---
  let minX = 0, maxX = 0, minY = 0;
  for (const b of br) {
    minX = Math.min(minX, b.ex, b.cx);
    maxX = Math.max(maxX, b.ex, b.cx);
    minY = Math.min(minY, b.ey, b.cy);
  }
  const LD = new Rng(seed + "|land");
  let gx = 300 - clampI(div(minX + maxX, 16), -60, 60);
  let fit = 1000;
  if (minX < 0) fit = Math.min(fit, div((gx - 34) * 8000, -minX));
  if (maxX > 0) fit = Math.min(fit, div((566 - gx) * 8000, maxX));
  if (minY < 0) fit = Math.min(fit, div((GY - 70) * 8000, -minY));
  gx += LD.between(-12, 12);
  const sc = div((520 + div(480 * g, 1000)) * fit, 1000);
  const X = (v: number) => gx + div(v * sc, 8000);
  const Y = (v: number) => GY + div(v * sc, 8000);
  const dvP = 1600 + div((maxD * 1000 - 1600) * g, 1000);
  const tw10 = div((60 + div(240 * g, 1000)) * fit, 1000); // trunk width, tenths of a px

  // visible geometry per branch (partial growth = de Casteljau split at f)
  const byD: string[] = [];
  const tips: number[] = []; // x, y, kind(0 end, 1 inner), branch index
  let trunkTopX = gx, trunkTopY = GY, fork = -1;
  for (let i = 0; i < br.length; i++) {
    const b = br[i]!;
    if (b.d * 1000 >= dvP) continue;
    const f = Math.min(1000, dvP - b.d * 1000);
    let cx = b.cx, cy = b.cy, ex = b.ex, ey = b.ey;
    if (f < 1000) {
      const ax = b.x + div((b.cx - b.x) * f, 1000), ay = b.y + div((b.cy - b.y) * f, 1000);
      const bx = b.cx + div((b.ex - b.cx) * f, 1000), by = b.cy + div((b.ey - b.cy) * f, 1000);
      ex = ax + div((bx - ax) * f, 1000);
      ey = ay + div((by - ay) * f, 1000);
      cx = ax;
      cy = ay;
    }
    byD[b.d] = (byD[b.d] ?? "") + "M" + itoa(X(b.x)) + " " + itoa(Y(b.y)) + "Q" + itoa(X(cx)) + " " + itoa(Y(cy)) + " " + itoa(X(ex)) + " " + itoa(Y(ey));
    if (b.d === 0) {
      trunkTopX = X(ex);
      trunkTopY = Y(ey);
    }
    if (b.d === 2 && fork < 0) fork = i;
    const terminal = (b.d + 1) * 1000 >= dvP || b.kids === 0;
    if (b.d >= 1 && (terminal || b.d >= maxD - 2 || (sp === SP_CYPRESS && b.d >= 2))) {
      tips.push(X(ex) + b.jx, Y(ey) + b.jy, terminal ? 0 : 1, i);
    }
  }
  const trunkW10 = Math.max(10, tw10);

  // --- palette for this moment ---
  const skyTop = seasonal(SKY_TOP, season, prog), skyBot = seasonal(SKY_BOT, season, prog);
  const grass = seasonal(GRASS, season, prog);
  let bark = BARK[sp]!;
  if (white) bark = "#dcd6ca";
  const barkLight = mix(bark, "#fff4e0", 320);

  const o = new Out();
  o.w(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs>`);
  o.w(`<linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${skyTop}"/><stop offset="1" stop-color="${skyBot}"/></linearGradient>`);
  o.w(`<radialGradient id="vg" cx=".5" cy=".45" r=".75"><stop offset=".6" stop-opacity="0"/><stop offset="1" stop-opacity=".22"/></radialGradient>`);
  o.w(`<pattern id="so" width="40" height="22" patternUnits="userSpaceOnUse"><circle cx="8" cy="6" r="2.2" fill="#3a2a1e" fill-opacity=".3"/><circle cx="28" cy="16" r="1.4" fill="#e8d8c0" fill-opacity=".18"/></pattern>`);
  o.w(`<g id="cl"><ellipse rx="46" ry="14"/><ellipse cx="-16" cy="-9" rx="22" ry="15"/><ellipse cx="14" cy="-13" rx="26" ry="19"/></g>`);
  o.w(`<path id="lf" d="M0 0q4-3 8 0q-4 3-8 0z"/>`);
  for (let d = 0; d < byD.length; d++) if (byD[d]) o.w(`<path id="b${d}" d="${byD[d]}"/>`);

  // --- leaves: colour groups as dot paths, drawn in three tones ---
  const pal = LEAVES[sp]![season]!;
  const groups: string[] = pal.map(() => "");
  let hlPath = "";
  let blossom = "", flowers = "", fruit = "", balls = "";
  const k = div((450 + div(550 * g, 1000)) * fit, 1000);
  const plane = sp === SP_PLANE, judas = sp === SP_JUDAS;
  const lw = Math.max(5, div((plane ? 22 : judas ? 20 : sp === SP_OLIVE ? 12 : 11) * k, 1000));
  const lwBase = lw;
  for (let i = 0; i < tips.length; i += 4) {
    const x = tips[i]!, y = tips[i + 1]!;
    const b = br[tips[i + 3]!]!;
    const u1 = b.u1, u2 = b.u2;
    let show = pal.length > 0;
    let ci = u2 % Math.max(1, pal.length);
    if (!evergreen) {
      if (season === 0) show = judas ? u1 < (prog - 300) * 2 : u1 < div(prog * 17, 10);
      else if (season === 2) {
        show = u1 >= div(prog * 95, 100);
        ci = Math.min(3, div(prog * 3 + u2, 1000));
      }
    }
    if (show) {
      let dot: string;
      if (sp === SP_CYPRESS) {
        const L = Math.max(6, div(16 * k, 1000));
        dot = "v-" + itoa(L) + "m-5 " + itoa(L - 3) + "v-" + itoa(L - 2);
      } else if (sp === SP_OLIVE) dot = "h.1m7 -5h.1m-13 9h.1";
      else dot = "h.1m" + itoa(div(lwBase * 6, 10) + b.jy) + " " + itoa(3 + b.jx) + "h.1m" + itoa(-div(lwBase * 11, 10) - b.jx) + " " + itoa(-div(lwBase * 6, 10)) + "h.1";
      const seg = "M" + itoa(x) + " " + itoa(y) + dot;
      groups[ci] += seg;
      if (u2 < 450) hlPath += "M" + itoa(x) + " " + itoa(y) + (sp === SP_CYPRESS ? "v-6" : "h.1");
    }
    if (judas && season === 0) {
      const bloom = prog < 200 ? prog * 5 : prog < 450 ? 1000 : 1000 - (prog - 450) * 4;
      if (u2 < bloom) {
        blossom += "M" + itoa(x) + " " + itoa(y) + "h.1M" + itoa(X(b.cx) + b.jy) + " " + itoa(Y(b.cy) + b.jx) + "h.1";
      }
    }
    if (sp === SP_OLIVE && season === 0 && prog > 500 && prog < 900 && u2 < 400) flowers += "M" + itoa(x + b.jy) + " " + itoa(y - 3) + "h.1";
    if (sp === SP_OLIVE && (season === 2 || (season === 3 && prog < 300)) && u2 < 300) fruit += "M" + itoa(x - b.jy) + " " + itoa(y + 5) + "h.1";
    if (plane && (season === 3 || (season === 2 && prog > 300)) && u2 < 220) {
      fruit += "M" + itoa(x) + " " + itoa(y + 4) + "v7";
      balls += "M" + itoa(x) + " " + itoa(y + 15) + "h.1";
    }
  }
  for (let i = 0; i < groups.length; i++) if (groups[i]) o.w(`<path id="v${i}" d="${groups[i]}"/>`);
  if (hlPath) o.w(`<path id="vh" d="${hlPath}"/>`);
  o.w(`</defs>`);

  // --- sky, sun, clouds, birds ---
  o.w(`<rect width="${W}" height="${GY}" fill="url(#sk)"/>`);
  const sunX = LD.between(70, 530);
  const sunY = 175 - div(85 * sn(c.yearAngle), 1024);
  const sun = seasonal(SUN, season, prog);
  o.w(`<circle cx="${sunX}" cy="${sunY}" r="46" fill="${sun}" fill-opacity=".22"/><circle cx="${sunX}" cy="${sunY}" r="26" fill="${sun}"/>`);
  const CR = new Rng(seed + "|sky|" + itoa(c.day));
  const nClouds = CR.intn(4);
  const clouds: number[] = [];
  for (let i = 0; i < 3; i++) clouds.push(CR.between(40, 560), CR.between(50, 240), CR.between(7, 15));
  const snowing = CR.intn(100) < 50;
  const nBirds = CR.intn(3);
  const birds: number[] = [];
  for (let i = 0; i < 2; i++) birds.push(CR.between(60, 540), CR.between(70, 260));
  if (nClouds > 0) {
    o.w(`<g fill="#fff" opacity="${season === 3 ? ".85" : ".72"}">`);
    for (let i = 0; i < nClouds; i++) {
      o.w(`<use href="#cl" transform="translate(${clouds[i * 3]} ${clouds[i * 3 + 1]}) scale(${f10(clouds[i * 3 + 2]!)})"/>`);
    }
    o.w(`</g>`);
  }
  if ((season === 0 || season === 1) && nBirds > 0) {
    let d = "";
    for (let i = 0; i < nBirds; i++) d += "M" + itoa(birds[i * 2]!) + " " + itoa(birds[i * 2 + 1]!) + "q4 -5 8 0q4 -5 8 0";
    o.w(`<path d="${d}" stroke="#3a3530" stroke-width="1.5" fill="none" stroke-linecap="round"/>`);
  }

  // --- the setting ---
  const far = mix(grass, skyBot, 520), near = mix(grass, skyBot, 220);
  if (t.setting === SET_HILL) {
    const a = LD.between(80, 260), b2 = LD.between(330, 520);
    o.w(`<path d="M0 ${GY - 70}Q${a} ${GY - 175} ${a + 170} ${GY - 92}T600 ${GY - 120}V${GY}H0z" fill="${far}"/>`);
    o.w(`<path d="M0 ${GY - 22}Q${b2 - 200} ${GY - 96} ${b2} ${GY - 34}T600 ${GY - 40}V${GY}H0z" fill="${near}"/>`);
  } else if (t.setting === SET_COURTYARD) {
    const wall = seasonal(["#dccfb6", "#e0d2b6", "#d6c6aa", "#d2ccc2"], season, prog);
    const nx = LD.between(70, 530);
    o.w(`<pattern id="bk" width="60" height="25" patternUnits="userSpaceOnUse"><path d="M0 .5H60M30 .5V12.5M0 12.5H60M.5 12.5V25" stroke="#000" stroke-opacity=".13" fill="none"/></pattern>`);
    o.w(`<rect y="${GY - 150}" width="600" height="150" fill="${wall}"/><rect y="${GY - 150}" width="600" height="150" fill="url(#bk)"/>`);
    o.w(`<path d="M${nx - 24} ${GY}V${GY - 84}a24 24 0 0 1 48 0V${GY}z" fill="${mix(wall, "#3a2a1e", 300)}"/>`);
    o.w(`<rect y="${GY - 158}" width="600" height="10" fill="${mix(wall, "#6a5a44", 220)}"/>`);
  } else if (t.setting === SET_SHORE) {
    const sea = seasonal(SEA, season, prog);
    const bx = LD.between(60, 500);
    o.w(`<path d="M0 ${GY - 96}Q90 ${GY - 112} 180 ${GY - 98}V${GY - 92}H0z" fill="${far}"/>`);
    o.w(`<rect y="${GY - 94}" width="600" height="94" fill="${sea}"/>`);
    o.w(`<path d="M0 ${GY - 70}h600M0 ${GY - 44}h600M0 ${GY - 20}h600" stroke="#fff" stroke-opacity=".35" stroke-dasharray="18 34"/>`);
    o.w(`<path d="M${bx} ${GY - 100}h30l-5 6h-21zM${bx + 14} ${GY - 101}v-24l13 22z" fill="#5a4a3a"/>`);
  } else {
    let d = "M0 " + itoa(GY - 50);
    for (let i = 1; i <= 8; i++) d += "L" + itoa(i * 75) + " " + itoa(GY - LD.between(30, 128));
    o.w(`<path d="${d}V${GY}H0z" fill="${mix(skyBot, "#5d6e86", 260)}"/>`);
    o.w(`<rect y="${GY - 26}" width="600" height="26" fill="${mix(grass, "#d8b870", 360)}"/>`);
  }

  // --- ground, soil, roots ---
  o.w(`<rect y="${GY - 4}" width="600" height="12" fill="${grass}"/>`);
  o.w(`<rect y="${GY + 6}" width="600" height="${H - GY - 6}" fill="#6b5240"/><rect y="${GY + 6}" width="600" height="${H - GY - 6}" fill="url(#so)"/>`);
  o.w(`<path d="M0 ${GY + 62}q150 -8 300 0t300 0M0 ${GY + 122}q150 7 300 0t300 0" stroke="#4e3b2c" stroke-width="3" stroke-opacity=".45" fill="none"/>`);
  if (season !== 3) {
    let d = "";
    for (let i = 0; i < 18; i++) {
      const x = LD.between(10, 590);
      d += "M" + itoa(x) + " " + itoa(GY - 2) + "l-3 -7m3 7l1 -9m-1 9l4 -6";
    }
    o.w(`<path d="${d}" stroke="${mix(grass, "#1e2a10", 350)}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`);
  }
  // roots: one seeded structure; the current owner's roots (holding time) solid, the
  // tree's lifetime roots (age) as a faint ghost below them
  const RR = new Rng(seed + "|roots");
  const roots: number[] = []; // x, y, ex, ey, d
  const rq: number[] = []; // x, y, ang, len, d
  for (let i = 0; i < 3; i++) rq.push(0, 0, 64 + (i - 1) * 30 + RR.between(-6, 6), 46 * 8, 0);
  for (let i = 0; i < rq.length; i += 5) {
    const x = rq[i]!, y = rq[i + 1]!, ang = rq[i + 2]!, len = rq[i + 3]!, d = rq[i + 4]!;
    const ex = x + div(len * cs(ang), 1024), ey = y + div(len * sn(ang), 1024);
    roots.push(x, y, ex, ey, d);
    if (d < 5) {
      for (let s = -1; s <= 1; s += 2) rq.push(ex, ey, clampI(ang + s * RR.between(10, 26), 10, 118), div(len * 72, 100), d + 1);
    }
  }
  const rs = 600 + div(400 * g, 1000);
  const RX = (v: number) => gx + div(v * rs, 8000), RY = (v: number) => GY + 6 + div(v * rs, 8000);
  const rootPaths = (depthP: number): string[] => {
    const ps: string[] = [];
    for (let i = 0; i < roots.length; i += 5) {
      const d = roots[i + 4]!;
      if (d * 1000 >= depthP) continue;
      const f = Math.min(1000, depthP - d * 1000);
      const x = roots[i]!, y = roots[i + 1]!;
      const ex = x + div((roots[i + 2]! - x) * f, 1000), ey = y + div((roots[i + 3]! - y) * f, 1000);
      ps[d] = (ps[d] ?? "") + "M" + itoa(RX(x)) + " " + itoa(RY(y)) + "L" + itoa(RX(ex)) + " " + itoa(RY(ey));
    }
    return ps;
  };
  const ageRoots = 400 + div(Math.min(c.ageDays, 730) * 5600, 730);
  const holdRoots = 400 + div(Math.min(c.holdDays, CINAR_FULL_ROOTS_DAYS) * 5600, CINAR_FULL_ROOTS_DAYS);
  if (ageRoots > holdRoots) {
    o.w(`<path d="${rootPaths(ageRoots).join("")}" stroke="#2a1c12" stroke-opacity=".28" stroke-width="1.5" fill="none" stroke-linecap="round"/>`);
  }
  const rp = rootPaths(holdRoots);
  o.w(`<g stroke="#33231a" fill="none" stroke-linecap="round">`);
  for (let d = 0; d < rp.length; d++) {
    if (rp[d]) o.w(`<path d="${rp[d]}" stroke-width="${f10(Math.max(10, div(trunkW10 * TAPER[d + 1]!, 1600)))}"/>`);
  }
  o.w(`</g>`);

  // --- trunk flare, branches, bark light ---
  const tw = div(trunkW10, 10) + 1;
  o.w(`<path d="M${gx - div(tw * 16, 10)} ${GY + 2}Q${gx - div(tw, 2)} ${GY - 1} ${gx - div(tw, 2)} ${GY - div(tw * 13, 10)}H${gx + div(tw, 2)}Q${gx + div(tw, 2)} ${GY - 1} ${gx + div(tw * 16, 10)} ${GY + 2}z" fill="${bark}"/>`);
  o.w(`<g stroke="${bark}" fill="none" stroke-linecap="round">`);
  for (let d = 0; d < byD.length; d++) if (byD[d]) o.w(`<use href="#b${d}" stroke-width="${f10(Math.max(8, div(trunkW10 * TAPER[d]!, 1000)))}"/>`);
  o.w(`</g><g stroke="${barkLight}" fill="none" stroke-linecap="round" stroke-opacity=".7">`);
  for (let d = 0; d < byD.length; d++) {
    const wd = div(trunkW10 * TAPER[d]!, 1000);
    if (byD[d] && wd >= 20) o.w(`<use href="#b${d}" stroke-width="${f10(div(wd * 35, 100))}" transform="translate(-${f10(div(wd * 22, 100))} 0)"/>`);
  }
  o.w(`</g>`);
  const MK = new Rng(seed + "|marks");
  if (plane && tw >= 8 && !white) {
    o.w(`<g fill="#d9cfb2" fill-opacity=".55">`);
    for (let i = 0; i < 7; i++) {
      const v = MK.between(80, 900);
      const px = gx + div((trunkTopX - gx) * v, 1000) + MK.between(-div(tw, 3), div(tw, 3));
      const py = GY + div((trunkTopY - GY) * v, 1000);
      o.w(`<ellipse cx="${px}" cy="${py}" rx="${Math.max(2, div(tw, 6))}" ry="${Math.max(3, div(tw, 3))}"/>`);
    }
    o.w(`</g>`);
  }
  if (season === 3) {
    o.w(`<g stroke="#fbfcfd" fill="none" stroke-linecap="round">`);
    for (let d = 1; d < byD.length; d++) {
      const wd = Math.max(8, div(trunkW10 * TAPER[d]!, 1000));
      if (byD[d]) o.w(`<use href="#b${d}" stroke-width="${f10(Math.max(6, div(wd * 4, 10)))}" transform="translate(0 -${f10(Math.max(4, div(wd * 35, 100)))})"/>`);
    }
    o.w(`</g>`);
  }

  if (c.ageDays < 30) {
    // a sapling is staked and tied
    o.w(`<path d="M${gx + 9} ${GY + 6}V${GY - 54}" stroke="#a0825a" stroke-width="3" stroke-linecap="round"/><path d="M${gx} ${GY - 40}h9M${gx} ${GY - 22}h9" stroke="#d8c49a" stroke-width="2"/>`);
  }

  // --- the owners: notches, the first owner's seal, moss, nest ---
  const trunkH = GY - trunkTopY;
  const along = (y: number) => gx + (trunkH > 0 ? div((trunkTopX - gx) * (GY - y), trunkH) : 0);
  if (c.moves === 0) {
    const y = GY - div(trunkH * 42, 100);
    const r = Math.max(3, div(tw * 3, 10));
    o.w(`<circle cx="${along(y)}" cy="${y}" r="${r}" fill="none" stroke="#2a1d14" stroke-width="1.6"/><circle cx="${along(y)}" cy="${y}" r="1.5" fill="#2a1d14"/>`);
  } else {
    const room = Math.max(1, div(div(trunkH * 85, 100) - 14, 5) + 1);
    const n = Math.min(c.moves, 25, room);
    const nw = Math.max(5, tw + 3);
    let d = "";
    for (let i = 0; i < n; i++) {
      const y = GY - 14 - i * 5 - div(i, 5) * 4;
      d += "M" + itoa(along(y) - div(nw, 2)) + " " + itoa(y) + "l" + itoa(nw) + " -3";
    }
    o.w(`<path d="${d}" stroke="#2a1d14" stroke-width="1.6" stroke-linecap="round"/>`);
  }
  if (c.holdDays >= 180) {
    const n = Math.min(24, 6 + div(c.holdDays - 180, 20));
    let d = "";
    for (let i = 0; i < n; i++) {
      d += "M" + itoa(gx - tw + ((i * 7) % Math.max(3, 2 * tw))) + " " + itoa(GY - ((i * 5) % 22)) + "h.1";
    }
    o.w(`<path d="${d}" stroke="#5f8a3a" stroke-width="4" stroke-linecap="round"/>`);
  }
  if (t.mark === MK_LIGHTNING && trunkH > 20) {
    const y0 = GY - div(trunkH * 88, 100), h3 = div(trunkH, 6);
    o.w(`<path d="M${along(y0)} ${y0}l-4 ${h3} 6 4 -5 ${h3} 5 3 -3 ${h3}" stroke="#2a1a10" stroke-width="4" fill="none" stroke-linejoin="round"/>`);
    o.w(`<path d="M${along(y0)} ${y0}l-4 ${h3} 6 4 -5 ${h3} 5 3 -3 ${h3}" stroke="#f1e6c8" stroke-width="1.8" fill="none" stroke-linejoin="round"/>`);
  }
  if (t.mark === MK_WISH) {
    // every owner ties ribbons: more transfers, more ribbons
    const want = Math.min(28, 4 + c.moves * 3);
    const ribbons = ["", "", "", "", ""];
    let n = 0;
    for (let i = 0; i < br.length && n < want; i++) {
      const b = br[i]!;
      if (b.d < 1 || b.d > 3 || b.d * 1000 + 1000 > dvP) continue;
      const len = 12 + (b.u1 % 10);
      ribbons[n % 5] += "M" + itoa(X(b.cx)) + " " + itoa(Y(b.cy)) + "q" + itoa(b.jx) + " " + itoa(div(len, 2)) + " " + itoa(b.jy) + " " + itoa(len);
      n++;
    }
    const rc = ["#c0392b", "#f1e9d2", "#2e6da4", "#e0b03a", "#3f8a4a"];
    for (let i = 0; i < 5; i++) if (ribbons[i]) o.w(`<path d="${ribbons[i]}" stroke="${rc[i]}" stroke-width="3" fill="none" stroke-linecap="round"/>`);
  }
  if (c.holdDays >= CINAR_FULL_ROOTS_DAYS && fork >= 0) {
    const b = br[fork]!;
    const x = X(b.x), y = Y(b.y);
    o.w(`<ellipse cx="${x}" cy="${y + 3}" rx="13" ry="6" fill="#6a4a2a"/><path d="M${x - 12} ${y + 1}q12 6 24 0" stroke="#3a2818" fill="none"/>`);
    if (season === 0) o.w(`<circle cx="${x - 4}" cy="${y}" r="3" fill="#9fd0e0"/><circle cx="${x + 3}" cy="${y}" r="3" fill="#9fd0e0"/>`);
  }

  // --- the crown ---
  if (groups.some((s) => s !== "")) {
    let base0 = pal[0]!;
    if (white) base0 = mix(base0, "#f4f1e8", 550);
    const shade = mix(base0, "#1d2a14", 480);
    const light = season === 3 ? "#f6f8fa" : mix(base0, "#fff8e0", 380);
    if (sp === SP_CYPRESS) {
      // the cypress's flame: a closed column behind the sprays
      let x0 = tips[0]!, x1 = tips[0]!, y0 = tips[1]!, y1 = tips[1]!;
      for (let i = 0; i < tips.length; i += 4) {
        x0 = Math.min(x0, tips[i]!);
        x1 = Math.max(x1, tips[i]!);
        y0 = Math.min(y0, tips[i + 1]!);
        y1 = Math.max(y1, tips[i + 1]!);
      }
      const mx = div(x0 + x1, 2), hw = Math.max(8, div(x1 - x0, 2) + 6), top = y0 - 16, bot = y1 + 6, hh = bot - top;
      const fd = "M" + itoa(mx) + " " + itoa(top) + "C" + itoa(mx + hw) + " " + itoa(top + div(hh * 35, 100)) + " " + itoa(mx + div(hw * 9, 10)) + " " + itoa(bot) + " " + itoa(mx) + " " + itoa(bot + 8) +
        "C" + itoa(mx - div(hw * 9, 10)) + " " + itoa(bot) + " " + itoa(mx - hw) + " " + itoa(top + div(hh * 35, 100)) + " " + itoa(mx) + " " + itoa(top) + "z";
      o.w(`<path d="${fd}" fill="${shade}" fill-opacity=".6" transform="translate(2 3)"/><path d="${fd}" fill="${white ? mix(pal[1]!, "#f4f1e8", 550) : pal[1]!}"/>`);
    }
    o.w(`<g fill="none" stroke-linecap="round"><g stroke="${shade}" stroke-opacity=".6" stroke-width="${lw + 4}" transform="translate(2 3)">`);
    for (let i = 0; i < groups.length; i++) if (groups[i]) o.w(`<use href="#v${i}"/>`);
    o.w(`</g><g stroke-width="${lw}">`);
    for (let i = 0; i < groups.length; i++) {
      let col = pal[i]!;
      if (white) col = mix(col, "#f4f1e8", 550);
      if (groups[i]) o.w(`<use href="#v${i}" stroke="${col}"/>`);
    }
    o.w(`</g>`);
    if (hlPath) o.w(`<use href="#vh" stroke="${light}" stroke-opacity="${season === 3 ? ".9" : ".55"}" stroke-width="${Math.max(3, div(lw * 45, 100))}" transform="translate(-3 -4)"/>`);
    o.w(`</g>`);
  }
  if (blossom) o.w(`<path d="${blossom}" stroke="#c8457f" stroke-width="${Math.max(5, div(9 * k, 1000))}" stroke-linecap="round"/>`);
  if (flowers) o.w(`<path d="${flowers}" stroke="#f4f0e0" stroke-width="4" stroke-linecap="round"/>`);
  if (fruit) o.w(`<path d="${fruit}" stroke="${plane ? "#6e5236" : "#3a2440"}" stroke-width="${plane ? "1.2" : "5"}" stroke-linecap="round"/>`);
  if (balls) o.w(`<path d="${balls}" stroke="#7a5a3a" stroke-width="6" stroke-linecap="round"/>`);

  // --- fallen leaves, snow ---
  if (!evergreen && (season === 2 || season === 3)) {
    const FR = new Rng(seed + "|fall|" + itoa(season));
    const n = season === 2 ? 6 + div(prog * 44, 1000) : 8;
    const fall = season === 3 ? ["#8a6a4a"] : LEAVES[sp]![2]!.slice(1);
    const lg = fall.map(() => "");
    for (let i = 0; i < n; i++) {
      const x = FR.between(70, 530);
      const y = i % 4 === 0 && season === 2 ? FR.between(GY - 260, GY - 20) : GY + FR.between(-4, 5);
      lg[i % lg.length] += `<use href="#lf" x="${x}" y="${y}"/>`;
    }
    for (let i = 0; i < lg.length; i++) if (lg[i]) o.w(`<g fill="${fall[i]}">${lg[i]}</g>`);
  }
  if (season === 3) {
    o.w(`<path d="M0 ${GY - 5}h600v10H0z" fill="#f7f9fb"/>`);
    if (snowing) {
      const SR = new Rng(seed + "|snow|" + itoa(c.day));
      let d = "";
      for (let i = 0; i < 40; i++) d += "M" + itoa(SR.between(5, 595)) + " " + itoa(SR.between(10, GY - 10)) + "h.1";
      o.w(`<path d="${d}" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-opacity=".9"/>`);
    }
  }

  // --- frame, chain-time strip, year dial ---
  o.w(`<rect width="${W}" height="${H}" fill="url(#vg)"/>`);
  o.w(`<rect y="${H - 30}" width="${W}" height="30" fill="#1c140e" fill-opacity=".4"/>`);
  const tr = c.moves === 1 ? " transfer" : " transfers";
  o.w(`<text x="16" y="${H - 11}" font-family="Menlo, monospace" font-size="11" fill="#f4ecdf">block ${c.height} · ${CINAR_SEASONS[season]} · age ${c.ageDays} d · rooted ${c.holdDays} d · ${c.moves}${tr}</text>`);
  const dx = W - 22, dy = H - 15;
  o.w(`<g fill="none" stroke-width="2.5"><path d="M${dx} ${dy - 9}a9 9 0 0 1 9 9" stroke="#9fc46a"/><path d="M${dx + 9} ${dy}a9 9 0 0 1 -9 9" stroke="#f2c94e"/><path d="M${dx} ${dy + 9}a9 9 0 0 1 -9 -9" stroke="#d0702a"/><path d="M${dx - 9} ${dy}a9 9 0 0 1 9 -9" stroke="#e6ebee"/></g>`);
  const ha = 192 + c.yearAngle;
  o.w(`<path d="M${dx} ${dy}L${dx + div(8 * cs(ha), 1024)} ${dy + div(8 * sn(ha), 1024)}" stroke="#f4ecdf" stroke-width="1.6" stroke-linecap="round"/>`);
  o.w(`</svg>`);
  return o.str();
}

/** Same output as the chain: Render(in) and Traits(in). */
export function render(input: CinarInput): { svg: string; traits: CinarTrait[] } {
  return { svg: cinarSvg(input), traits: cinarTraitList(input) };
}
