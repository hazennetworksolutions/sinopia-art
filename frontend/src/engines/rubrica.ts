/**
 * LOCAL PREVIEW ONLY — a TypeScript twin of the Rubrica engine
 * (p/<ns>/sinopia/art/rubrica/v1).
 *
 * Every token invents an asemic alphabet (9-16 glyphs drawn on a 3x4 node
 * grid) and writes one page with it: a manuscript, a stele, a scroll or a
 * glossed text, with red rubrics marking where a reader should begin.
 *
 * The chain is the source of truth; this copy only draws instant previews and
 * every local render is compared with the chain's. Arithmetic is uint64
 * (BigInt) for the RNG and small integers (truncating division, like Go)
 * everywhere else, so the output is byte-identical with the Gno engine.
 * Golden vectors in rubrica.test.ts come from rubrica_test.gno.
 */

const MASK = (1n << 64n) - 1n;
const FNV_OFFSET = 14695981039346656037n;
const FNV_PRIME = 1099511628211n;

class Rng {
  private s: bigint;
  constructor(seed: string) {
    let h = FNV_OFFSET;
    for (const byte of new TextEncoder().encode(seed)) {
      h ^= BigInt(byte);
      h = (h * FNV_PRIME) & MASK;
    }
    this.s = h === 0n ? FNV_PRIME : h;
  }
  private next(): bigint {
    this.s = (this.s + 0x9e3779b97f4a7c15n) & MASK;
    let z = this.s;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK;
    return z ^ (z >> 31n);
  }
  /** [0, k) */
  n(k: number): number {
    return k <= 0 ? 0 : Number(this.next() % BigInt(k));
  }
  /** [a, b] */
  r(a: number, b: number): number {
    return a + this.n(b - a + 1);
  }
}

/** Go's truncating integer division. */
const idiv = (a: number, b: number): number => Math.trunc(a / b);

interface Opt {
  name: string;
  weight: number;
  score: number;
  v: number; // per-table value (Hand: glyph height)
}
const o = (name: string, weight: number, score = 0, v = 0): Opt => ({ name, weight, score, v });

function pick(r: Rng, table: Opt[]): Opt {
  let total = 0;
  for (const t of table) total += t.weight;
  const roll = r.n(total);
  let acc = 0;
  for (const t of table) {
    acc += t.weight;
    if (roll < acc) return t;
  }
  return table[table.length - 1]!;
}

const SCRIPTS = [o("Uncial", 26), o("Lapidary", 22), o("Cursive", 22), o("Runic", 18, 1), o("Hanging", 12, 2)];
const LAYOUTS = [o("Single Column", 30), o("Two Columns", 26), o("Stele", 16, 1), o("Scroll", 16, 1), o("Glossed", 12, 2)];
const HANDS = [o("Fine", 30, 0, 22), o("Book", 45, 0, 30), o("Display", 25, 0, 40)];
const RUBRICS = [o("None", 18), o("Initials", 32), o("Rubrics", 28), o("Full", 22, 1)];
const VELLUMS = [o("Calfskin", 40), o("Goatskin", 30), o("Rag Paper", 24), o("Purple", 6, 4)];
const INKS = [o("Iron Gall", 40), o("Carbon", 30), o("Sepia", 22), o("Lapis", 8, 2)];
const DAMAGES = [o("None", 62), o("Wormholes", 16, 1), o("Water Stain", 14, 1), o("Torn Corner", 8, 2)];
const RULINGS = [o("None", 30), o("Dry-point", 45), o("Pricked", 25)];

const VELLUM_COLOR: Record<string, string> = { Calfskin: "#efe3c6", Goatskin: "#e6d3ac", "Rag Paper": "#f2ecdd", Purple: "#3e1a33" };
const INK_COLOR: Record<string, string> = { "Iron Gall": "#3b2a1e", Carbon: "#1b1a19", Sepia: "#5e4128", Lapis: "#2a3f7a" };
const STROKE_DIV: Record<string, number> = { Lapidary: 7, Uncial: 8, Cursive: 10, Runic: 9, Hanging: 8 };

export const RUBRICA_TRAIT_TYPES = ["Script", "Layout", "Hand", "Rubrication", "Vellum", "Ink", "Damage", "Alphabet", "Rarity"] as const;
export type RubricaTraitType = (typeof RUBRICA_TRAIT_TYPES)[number];
export const RUBRICA_RARITY_TIERS = ["Common", "Uncommon", "Rare", "Legendary", "Mythic"] as const;

/**
 * Hard caps on placed glyphs: the size (and gas) knob of the engine. A full
 * Fine-hand page holds ~520 glyphs; the glossed page's small gloss would hold
 * ~700, so it gets a tighter cap shared out evenly over its five blocks.
 */
export const GLYPH_BUDGET = 560;
export const GLOSS_BUDGET = 440;

// ---------------------------------------------------------------------------
// Params: "" or the canonical Studio JSON, nothing else.
// ---------------------------------------------------------------------------

export const SCRIPT_PARAM = ["Any", "Uncial", "Lapidary", "Cursive", "Runic", "Hanging"] as const;
export const LAYOUT_PARAM = ["Any", "Single Column", "Two Columns", "Stele", "Scroll", "Glossed"] as const;
export const VELLUM_PARAM = ["Any", "Calfskin", "Goatskin", "Rag Paper", "Purple"] as const;

export interface RubricaParams {
  script: string;
  layout: string;
  vellum: string;
  damage: boolean;
}

export const DEFAULT_PARAMS: RubricaParams = { script: "Any", layout: "Any", vellum: "Any", damage: true };

/** Studio form schema; identical to the Gno manifest's ParamsSchema. */
export const RUBRICA_PARAMS_SCHEMA =
  `{"type":"object","properties":{` +
  `"script":{"type":"string","title":"Script","enum":["Any","Uncial","Lapidary","Cursive","Runic","Hanging"],"default":"Any"},` +
  `"layout":{"type":"string","title":"Layout","enum":["Any","Single Column","Two Columns","Stele","Scroll","Glossed"],"default":"Any"},` +
  `"vellum":{"type":"string","title":"Vellum","enum":["Any","Calfskin","Goatskin","Rag Paper","Purple"],"default":"Any"},` +
  `"damage":{"type":"boolean","title":"Damage","default":true}}}`;

/** Parses "" or `{"script":"…","layout":"…","vellum":"…","damage":true|false}` exactly; throws otherwise. */
export function parseParams(params: string): RubricaParams {
  if (params === "") return { ...DEFAULT_PARAMS };
  let rest = params;
  const lit = (s: string) => {
    if (!rest.startsWith(s)) throw new Error("rubrica: params must be \"\" or the canonical JSON");
    rest = rest.slice(s.length);
  };
  const str = (allowed: readonly string[]): string => {
    const end = rest.indexOf('"');
    if (end < 0) throw new Error("rubrica: params must be \"\" or the canonical JSON");
    const v = rest.slice(0, end);
    if (!allowed.includes(v)) throw new Error("rubrica: invalid param value " + v);
    rest = rest.slice(end);
    return v;
  };
  lit('{"script":"');
  const script = str(SCRIPT_PARAM);
  lit('","layout":"');
  const layout = str(LAYOUT_PARAM);
  lit('","vellum":"');
  const vellum = str(VELLUM_PARAM);
  lit('","damage":');
  let damage: boolean;
  if (rest === "true}") damage = true;
  else if (rest === "false}") damage = false;
  else throw new Error("rubrica: params must be \"\" or the canonical JSON");
  return { script, layout, vellum, damage };
}

export function validateParams(params: string): string | null {
  try {
    parseParams(params);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

// ---------------------------------------------------------------------------
// Traits: one cheap stream, never renders.
// ---------------------------------------------------------------------------

interface Derived {
  script: string;
  layout: string;
  hand: Opt;
  rub: string;
  vellum: string; // drawn vellum (colour source)
  ink: string; // drawn ink (colour source)
  damage: string;
  ruling: string;
  alphabet: number;
  vellumTrait: string;
  inkTrait: string;
  score: number;
  rarity: string;
}

function byName(table: Opt[], name: string): Opt {
  return table.find((t) => t.name === name) ?? table[0]!;
}

function derive(seed: string, p: RubricaParams): Derived {
  const r = new Rng(seed + "|traits");
  // Draw order is part of the contract: every draw happens whatever the params.
  let script = pick(r, SCRIPTS);
  let layout = pick(r, LAYOUTS);
  const hand = pick(r, HANDS);
  let rub = pick(r, RUBRICS);
  let vellum = pick(r, VELLUMS);
  const ink = pick(r, INKS);
  let damage = pick(r, DAMAGES);
  const ruling = pick(r, RULINGS);
  const alphabet = 9 + r.n(8);

  if (p.script !== "Any") script = byName(SCRIPTS, p.script);
  if (p.layout !== "Any") layout = byName(LAYOUTS, p.layout);
  if (p.vellum !== "Any") vellum = byName(VELLUMS, p.vellum);
  if (!p.damage) damage = DAMAGES[0]!;

  // What the page can actually show.
  if (layout.name === "Stele") {
    if (rub.name === "Initials") rub = RUBRICS[0]!;
    if (rub.name === "Full") rub = RUBRICS[2]!;
  }
  if ((layout.name === "Stele" || layout.name === "Scroll") && damage.name === "Torn Corner") damage = DAMAGES[0]!;
  let vellumTrait = vellum.name;
  let inkTrait = ink.name;
  let score = script.score + layout.score + rub.score + damage.score;
  if (layout.name === "Stele") {
    vellumTrait = "Stone";
    inkTrait = "Incised";
  } else if (vellum.name === "Purple") {
    inkTrait = "Chrysography";
    score += vellum.score;
  } else {
    score += ink.score;
  }
  if (alphabet === 16) score++;
  const rarity = score >= 7 ? "Mythic" : score >= 5 ? "Legendary" : score >= 3 ? "Rare" : score >= 2 ? "Uncommon" : "Common";
  return {
    script: script.name, layout: layout.name, hand, rub: rub.name, vellum: vellum.name, ink: ink.name,
    damage: damage.name, ruling: ruling.name, alphabet, vellumTrait, inkTrait, score, rarity,
  };
}

export type RubricaTraits = Record<RubricaTraitType, string>;

function traitsOf(d: Derived): RubricaTraits {
  return {
    Script: d.script, Layout: d.layout, Hand: d.hand.name, Rubrication: d.rub, Vellum: d.vellumTrait,
    Ink: d.inkTrait, Damage: d.damage, Alphabet: String(d.alphabet), Rarity: d.rarity,
  };
}

export function rubricaTraits(seed: string, params = ""): RubricaTraits {
  return traitsOf(derive(seed, parseParams(params)));
}

/** "Type=Value;…" in manifest order, the same string rubrica_test.gno hashes. */
export function rubricaTraitString(seed: string, params = ""): string {
  const t = rubricaTraits(seed, params);
  return RUBRICA_TRAIT_TYPES.map((k) => `${k}=${t[k]}`).join(";");
}

// ---------------------------------------------------------------------------
// Art
// ---------------------------------------------------------------------------

const W = 800;
const H = 1100;
const RED = "#b03a22";
const IDS = "abcdefghijklmnop";
const DIRS8: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
const DIRS_RUNE: [number, number][] = [[0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];

// 256-step cosine table, x1024.
const Q = [0, 25, 50, 75, 100, 125, 150, 175, 200, 224, 249, 273, 297, 321, 345, 369, 392, 415, 438, 460, 483, 505, 526,
  548, 569, 590, 610, 630, 650, 669, 688, 706, 724, 742, 759, 775, 792, 807, 822, 837, 851, 865, 878, 891, 903,
  915, 926, 936, 946, 955, 964, 972, 980, 987, 993, 999, 1004, 1009, 1013, 1016, 1019, 1021, 1023, 1024, 1024];
function cos256(a: number): number {
  const s = (a + 64) % 256;
  if (s < 64) return Q[s]!;
  if (s < 128) return Q[128 - s]!;
  if (s < 192) return -Q[s - 128]!;
  return -Q[256 - s]!;
}

function hex2(n: number): string {
  return n.toString(16).padStart(2, "0");
}

function shade(c: string, d: number): string {
  let out = "#";
  for (const i of [1, 3, 5]) {
    out += hex2(Math.min(255, Math.max(0, parseInt(c.slice(i, i + 2), 16) + d)));
  }
  return out;
}

function makeGlyph(r: Rng, script: string, gw: number, gh: number): string {
  const slant = script === "Cursive"; // glyph-local skew: x shifts by -y/4
  const pt = (gx: number, gy: number): [number, number] => {
    const y = idiv(gy * gh, 3) - gh; // baseline at y=0
    return [idiv(gx * gw, 2) - (slant ? idiv(y, 4) : 0), y];
  };
  const dirs = script === "Runic" ? DIRS_RUNE : DIRS8;
  let d = "";
  const strokes = r.r(2, 4);
  for (let s = 0; s < strokes; s++) {
    let gx = r.n(3);
    let gy = script === "Hanging" && s === 0 ? 0 : r.n(4);
    const path: [number, number][] = [[gx, gy]];
    const steps = r.r(1, 3);
    for (let st = 0; st < steps; st++) {
      for (let tries = 0; tries < 8; tries++) {
        const [dx, dy] = dirs[r.n(dirs.length)]!;
        const nx = gx + dx;
        const ny = gy + dy;
        if (nx >= 0 && nx <= 2 && ny >= 0 && ny <= 3 && !path.some(([px, py]) => px === nx && py === ny)) {
          gx = nx;
          gy = ny;
          path.push([gx, gy]);
          break;
        }
      }
    }
    if (path.length < 2) continue;
    const p = path.map(([a, b]) => pt(a, b));
    d += `M${p[0]![0]} ${p[0]![1]}`;
    if ((script === "Uncial" || script === "Cursive") && p.length > 2) {
      for (let k = 1; k < p.length - 1; k++) {
        const mx = idiv(p[k]![0] + p[k + 1]![0], 2);
        const my = idiv(p[k]![1] + p[k + 1]![1], 2);
        d += `Q${p[k]![0]} ${p[k]![1]} ${mx} ${my}`;
      }
      d += `L${p[p.length - 1]![0]} ${p[p.length - 1]![1]}`;
    } else {
      for (let k = 1; k < p.length; k++) d += `L${p[k]![0]} ${p[k]![1]}`;
    }
  }
  if (script !== "Runic" && r.n(4) === 0) {
    const [x, y] = pt(r.n(3), 0);
    d += `M${x} ${y - idiv(gh, 4)}h0`;
  }
  return d === "" ? `M0 0V${-gh}` : d;
}

type Block = [number, number, number, number, number]; // x0 y0 x1 y1 scale%

function svgOf(seed: string, t: Derived): string {
  const r = new Rng(seed + "|art");
  const { script, layout, rub } = t;
  const gh = t.hand.v;
  const gw = idiv(gh * 2, 3);
  let vel = VELLUM_COLOR[t.vellum]!;
  let ink = INK_COLOR[t.ink]!;
  let red = RED;
  if (layout === "Stele") {
    vel = "#bdb5a6";
    ink = "#4a4238";
  } else if (t.vellum === "Purple") {
    ink = "#d4af5a";
    red = "#d8d4cc";
  }
  const ng = t.alphabet;
  const caps = script === "Lapidary" ? "square" : script === "Runic" ? "butt" : "round";
  const sw = Math.max(2, idiv(gh, STROKE_DIV[script]!));

  const out: string[] = [];
  const w = (s: string) => out.push(s);
  w(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs>`);
  for (let k = 0; k < ng; k++) w(`<path id="${IDS[k]}" d="${makeGlyph(r, script, gw, gh)}"/>`);
  w(`<radialGradient id="v"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#3a2410" stop-opacity=".2"/></radialGradient></defs>`);
  w(`<rect width="${W}" height="${H}" fill="#2b2420"/>`);

  const px0 = 40, py0 = 40, px1 = W - 40, py1 = H - 40;
  let page: string;
  if (layout === "Stele") {
    page = `M110 ${py1}V300A290 290 0 0 1 690 300V${py1}Z`;
  } else if (layout === "Scroll") {
    page = "M190 90H610V1010H190Z";
  } else if (t.damage === "Torn Corner") {
    const cut = r.r(160, 260);
    page = `M${px0} ${py0}H${px1}V${py1 - cut}L${px1 - 4} ${py1 - cut}`;
    for (let k = 1; k < 6; k++) {
      const jx = px1 - idiv(cut * k, 6) + r.r(-14, 14);
      const jy = py1 - cut + idiv(cut * k, 6) + r.r(-14, 14);
      page += `L${jx} ${jy}`;
    }
    page += `L${px1 - cut} ${py1}H${px0}Z`;
  } else {
    page = `M${px0} ${py0}H${px1}V${py1}H${px0}Z`;
  }
  w(`<path d="${page}" fill="${vel}"/>`);
  if (layout === "Scroll") {
    for (const y of [60, 1010]) {
      w(`<rect x="160" y="${y}" width="480" height="30" rx="15" fill="#6a4a2a"/><rect x="170" y="${y + 6}" width="460" height="8" rx="4" fill="#9a7a4a"/>`);
    }
  }
  if (t.damage === "Water Stain") {
    const cx = r.r(250, 550);
    const cy = r.r(300, 800);
    const rr = r.r(140, 240);
    let d = "M";
    for (let k = 0; k < 16; k++) {
      const ang = k * 16;
      const rad = rr + r.r(-30, 30);
      if (k > 0) d += "L";
      d += `${cx + idiv(rad * cos256(ang), 1024)} ${cy + idiv(rad * cos256(ang + 192), 1024)}`;
    }
    w(`<path d="${d}Z" fill="${shade(vel, -14)}" stroke="${shade(vel, -40)}" stroke-width="3" opacity=".8"/>`);
  }

  let blocks: Block[];
  if (layout === "Single Column") blocks = [[130, 130, 670, 920, 100]];
  else if (layout === "Two Columns") blocks = [[110, 130, 385, 930, 100], [415, 130, 690, 930, 100]];
  else if (layout === "Stele") blocks = [[170, 330, 630, 980, 100]];
  else if (layout === "Scroll") blocks = [[230, 150, 570, 960, 100]];
  else {
    // Glossed: main text in the centre, a fine gloss around it.
    const gs = Math.max(60, idiv(1900, gh));
    blocks = [[250, 300, 550, 700, 100], [90, 120, 710, 280, gs], [90, 300, 230, 960, gs], [570, 300, 710, 960, gs], [250, 720, 550, 960, gs]];
  }

  const freqTotal = idiv(ng * (ng + 5), 2); // sum of (ng + 2 - k), k = 0..ng-1
  const pickGlyph = (): number => {
    const roll = r.n(freqTotal);
    let acc = 0;
    for (let k = 0; k < ng; k++) {
      acc += ng + 2 - k;
      if (roll < acc) return k;
    }
    return ng - 1;
  };

  let budget = layout === "Glossed" ? GLOSS_BUDGET : GLYPH_BUDGET;
  let ruleD = "";
  let prick = "";
  const linesOut: string[] = [];
  const display = t.hand.name === "Display";
  for (let bi = 0; bi < blocks.length; bi++) {
    const [x0, y0, x1, y1, sc] = blocks[bi]!;
    const g = gh;
    const adv = idiv(gw * 5, 4);
    const lead = idiv(g * (display ? 135 : 150), 100);
    const ymax = y0 + idiv((y1 - y0) * 100, sc);
    const xmax = x0 + idiv((x1 - x0) * 100, sc);
    const box = 2 * lead - 6;
    const allow = idiv(budget, blocks.length - bi); // every block gets its share
    let left = allow;
    let y = y0 + g;
    let paraLeft = 0;
    let indLeft = 0;
    let uses = "";
    let reds = "";
    let ligs = "";
    while (y <= ymax) {
      if (sc === 100 && t.ruling === "Dry-point") ruleD += `M${x0 - 10} ${y}H${x1 + 10}`;
      if (sc === 100 && t.ruling === "Pricked") prick += `M${x1 + 40} ${y}h0`;
      const first = paraLeft === 0;
      if (first) paraLeft = r.r(3, 8);
      let x = x0;
      let xend = xmax;
      if (layout === "Stele") {
        const width = idiv((x1 - x0) * r.r(70, 100), 100);
        x = x0 + idiv(x1 - x0 - width, 2);
        xend = x + width;
      }
      if (first && (rub === "Initials" || rub === "Full") && sc === 100 && layout !== "Stele") {
        const k = r.n(ng);
        reds += `<rect x="${x}" y="${y - g - 4}" width="${box}" height="${box}" fill="${rub === "Full" ? "#2a3f7a" : "none"}" stroke="${red}" stroke-width="3"/>`;
        reds += `<use href="#${IDS[k]}" transform="translate(${x + idiv(box, 5)} ${y - g - 4 + idiv(box * 85, 100)}) scale(1.9)" stroke="${rub === "Full" ? "#e8c46a" : red}"/>`;
        indLeft = 2;
      }
      if (indLeft > 0) {
        x += box + 10;
        indLeft--;
      }
      const limit = xend - (paraLeft === 1 ? idiv((xend - x) * r.r(30, 70), 100) : 0);
      const redLine = first && (rub === "Rubrics" || rub === "Full");
      if (redLine && layout !== "Stele") {
        reds += `<path d="M${x + 4} ${y - idiv(g, 2)}h0" stroke="${red}" stroke-width="${idiv(g, 2) + 4}" stroke-linecap="round"/>`;
        x += g;
      }
      let line = "";
      for (;;) {
        const wl = r.r(1, 7);
        if (x + wl * adv > limit || left < wl) break;
        left -= wl;
        const wx0 = x;
        for (let i = 0; i < wl; i++) {
          line += `<use href="#${IDS[pickGlyph()]}" x="${x}"/>`;
          x += adv;
        }
        if (script === "Cursive") ligs += `M${wx0} ${y}H${x - adv + idiv(gw, 2)}`;
        if (script === "Hanging") ligs += `M${wx0 - 2} ${y - g}H${x - adv + gw + 2}`;
        x += idiv(adv * 4, 5);
      }
      if (line !== "") {
        // one translate per line: each glyph then only needs x
        if (redLine) reds += `<g transform="translate(0 ${y})" stroke="${red}">${line}</g>`;
        else uses += `<g transform="translate(0 ${y})">${line}</g>`;
      }
      paraLeft--;
      y += lead;
    }
    budget -= allow - left;
    let body = uses;
    if (ligs !== "") body += `<path d="${ligs}" stroke-width="${Math.max(1, sw - 1)}"/>`;
    const grp = `<g fill="none" stroke="${ink}" stroke-width="${sw}" stroke-linecap="${caps}" stroke-linejoin="round">`;
    if (layout === "Stele") {
      // the incised light edge reuses the text body instead of repeating it
      linesOut.push(`<g fill="none" stroke="#f1ece2" stroke-width="${sw}" stroke-linecap="${caps}" transform="translate(2 2)" opacity=".7"><g id="t">${body}</g></g>`);
      linesOut.push(`${grp}<use href="#t"/>${reds}</g>`);
    } else if (sc === 100) {
      linesOut.push(`${grp}${body}${reds}</g>`);
    } else {
      linesOut.push(`${grp}<g transform="translate(${x0} ${y0}) scale(.${sc}) translate(-${x0} -${y0})">${body}${reds}</g></g>`);
    }
  }
  if (ruleD !== "") w(`<path d="${ruleD}" stroke="${shade(vel, -30)}" stroke-width="1" opacity=".6"/>`);
  if (prick !== "") w(`<path d="${prick}" stroke="${shade(vel, -80)}" stroke-width="4" stroke-linecap="round"/>`);
  for (const l of linesOut) w(l);
  if (t.damage === "Wormholes") {
    w(`<g fill="#2b2420">`);
    const n = r.r(8, 20);
    for (let i = 0; i < n; i++) {
      const cx = r.r(80, 720);
      const cy = r.r(80, 1020);
      const rad = r.r(3, 8);
      w(`<circle cx="${cx}" cy="${cy}" r="${rad}"/>`);
    }
    w(`</g>`);
  }
  w(`<path d="${page}" fill="url(#v)"/></svg>`);
  return out.join("");
}

/** SVG + traits for a 64-hex seed and a params string ("" = the showcase look). */
export function render(seedHex: string, params = ""): { svg: string; traits: RubricaTraits } {
  const d = derive(seedHex, parseParams(params));
  return { svg: svgOf(seedHex, d), traits: traitsOf(d) };
}

export function rubricaSvg(seed: string, params = ""): string {
  return render(seed, params).svg;
}
