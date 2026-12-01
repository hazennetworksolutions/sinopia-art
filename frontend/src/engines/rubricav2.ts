/**
 * LOCAL PREVIEW ONLY — a TypeScript twin of the Rubrica v2 engine
 * "Living Language" (p/<ns>/sinopia/art/rubrica/v2).
 *
 * Every token invents a language: an alphabet of 12-20 glyphs (strokes on a
 * 3x4 node grid, in one of five hands) and a lexicon of 22-40 words built from
 * it. Glyph use and word use both follow a Zipf law and the most frequent
 * words are the shortest, so the page reads like real writing. The text is
 * laid out as a manuscript leaf: justified lines, paragraphs, an initial,
 * lombards, rubrics, a vine border, marginal drawings, a catchword and the
 * folio number, which is the token number.
 *
 * The chain is the source of truth; this copy only draws instant previews and
 * every local render is compared with the chain's. Arithmetic is uint64
 * (BigInt) for the RNG and small integers (truncating division, like Go)
 * everywhere else, so the output is byte-identical with the Gno engine.
 * Golden vectors in rubricav2.test.ts come from rubrica_test.gno (v2).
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
  rr(a: number, b: number): number {
    return a + this.n(b - a + 1);
  }
  /** index into a weight list */
  w(weights: readonly number[]): number {
    let total = 0;
    for (const x of weights) total += x;
    let roll = this.n(total);
    for (let i = 0; i < weights.length; i++) {
      if (roll < weights[i]!) return i;
      roll -= weights[i]!;
    }
    return weights.length - 1;
  }
}

/** Go's truncating integer division. */
const idiv = (a: number, b: number): number => Math.trunc(a / b);
/** Floor division (Go side: floorDiv). */
const fdiv = (a: number, b: number): number => Math.floor(a / b);
const itoa = (n: number): string => String(n);

// ---------------------------------------------------------------------------
// Trait tables: names, weights (percent), rarity score.
// ---------------------------------------------------------------------------

interface Table {
  names: readonly string[];
  weights: readonly number[];
  scores: readonly number[];
}

const HANDS: Table = { names: ["Angular", "Round", "Hooked", "Dotted", "Slanted"], weights: [26, 24, 18, 16, 16], scores: [0, 0, 0, 0, 0] };
const LAYOUTS: Table = { names: ["Single Column", "Two Columns", "Glossed"], weights: [40, 36, 24], scores: [0, 0, 2] };
const DECOS: Table = {
  names: ["Plain", "Rubricated", "Lombards", "Gilded", "Vine Border", "Full Illumination"],
  weights: [20, 28, 22, 16, 9, 5],
  scores: [0, 0, 0, 1, 2, 4],
};
const VELLUMS: Table = { names: ["Calfskin", "Goatskin", "Rag Paper", "Purple"], weights: [38, 28, 26, 8], scores: [0, 0, 0, 4] };
const INKS: Table = { names: ["Iron Gall", "Carbon", "Sepia", "Lapis"], weights: [40, 26, 24, 10], scores: [0, 0, 0, 0] };
const MARGS: Table = { names: ["None", "Pointing Hand", "Snail", "Bird", "Flower"], weights: [44, 16, 14, 14, 12], scores: [0, 1, 1, 1, 1] };
const CONDS: Table = {
  names: ["Fine", "Wormholes", "Water Stain", "Torn Corner", "Palimpsest", "Burnt Edge"],
  weights: [40, 18, 17, 12, 8, 5],
  scores: [0, 1, 1, 1, 3, 3],
};

export const RUBRICAV2_TRAIT_TYPES = ["Hand", "Layout", "Decoration", "Vellum", "Marginalia", "Condition", "Alphabet", "Rarity"] as const;
export type RubricaV2TraitType = (typeof RUBRICAV2_TRAIT_TYPES)[number];
export const RUBRICAV2_RARITY_TIERS = ["Common", "Uncommon", "Rare", "Legendary", "Mythic"] as const;

// Rarity cut-offs on the score.
const SCORE_MYTHIC = 9;
const SCORE_LEGENDARY = 7;
const SCORE_RARE = 5;
const SCORE_UNCOMMON = 3;

// ---------------------------------------------------------------------------
// Params: "" or the canonical Studio JSON, nothing else.
// ---------------------------------------------------------------------------

export const HAND_PARAM = ["Any", ...HANDS.names] as const;
export const LAYOUT_PARAM = ["Any", ...LAYOUTS.names] as const;
export const VELLUM_PARAM = ["Any", ...VELLUMS.names] as const;

export interface RubricaV2Params {
  hand: string;
  layout: string;
  vellum: string;
  damage: boolean;
}

export const RUBRICAV2_DEFAULT_PARAMS = '{"hand":"Any","layout":"Any","vellum":"Any","damage":true}';

/** Studio form schema; identical to the Gno manifest's ParamsSchema. */
export const RUBRICAV2_PARAMS_SCHEMA =
  `{"type":"object","properties":{` +
  `"hand":{"type":"string","title":"Hand","enum":["Any","Angular","Round","Hooked","Dotted","Slanted"],"default":"Any"},` +
  `"layout":{"type":"string","title":"Layout","enum":["Any","Single Column","Two Columns","Glossed"],"default":"Any"},` +
  `"vellum":{"type":"string","title":"Vellum","enum":["Any","Calfskin","Goatskin","Rag Paper","Purple"],"default":"Any"},` +
  `"damage":{"type":"boolean","title":"Wear and damage","default":true}}}`;

const PARAMS_ERR = 'rubrica v2: params must be "" or the canonical JSON';

/** Parses "" or `{"hand":"…","layout":"…","vellum":"…","damage":true|false}` exactly; throws otherwise. */
export function parseRubricaV2Params(params: string): RubricaV2Params {
  if (params === "") return { hand: "Any", layout: "Any", vellum: "Any", damage: true };
  let rest = params;
  const lit = (s: string) => {
    if (!rest.startsWith(s)) throw new Error(PARAMS_ERR);
    rest = rest.slice(s.length);
  };
  const str = (allowed: readonly string[], what: string): string => {
    const end = rest.indexOf('"');
    if (end < 0) throw new Error(PARAMS_ERR);
    const v = rest.slice(0, end);
    if (!allowed.includes(v)) throw new Error("rubrica v2: invalid " + what);
    rest = rest.slice(end);
    return v;
  };
  lit('{"hand":"');
  const hand = str(HAND_PARAM, "hand");
  lit('","layout":"');
  const layout = str(LAYOUT_PARAM, "layout");
  lit('","vellum":"');
  const vellum = str(VELLUM_PARAM, "vellum");
  lit('","damage":');
  let damage: boolean;
  if (rest === "true}") damage = true;
  else if (rest === "false}") damage = false;
  else throw new Error(PARAMS_ERR);
  return { hand, layout, vellum, damage };
}

/** The Gno engine's ValidateParams: true only for "" or the exact canonical JSON. */
export function validateRubricaV2Params(params: string): boolean {
  try {
    parseRubricaV2Params(params);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Traits: one cheap stream (seed+"|traits"), never renders.
// ---------------------------------------------------------------------------

interface Derived {
  hand: number;
  layout: number;
  deco: number;
  vellum: number;
  ink: number;
  marg: number;
  cond: number;
  alphabet: number;
  lexicon: number;
  score: number;
  rarity: string;
}

function indexOf(t: Table, name: string): number {
  const i = t.names.indexOf(name);
  return i < 0 ? 0 : i;
}

function derive(seed: string, p: RubricaV2Params): Derived {
  const r = new Rng(seed + "|traits");
  // Draw order is part of the contract: every draw happens whatever the params.
  let hand = r.w(HANDS.weights);
  let layout = r.w(LAYOUTS.weights);
  const deco = r.w(DECOS.weights);
  let vellum = r.w(VELLUMS.weights);
  const ink = r.w(INKS.weights);
  const marg = r.w(MARGS.weights);
  let cond = r.w(CONDS.weights);
  const alphabet = r.rr(12, 20);
  const lexicon = r.rr(22, 40);
  if (p.hand !== "Any") hand = indexOf(HANDS, p.hand);
  if (p.layout !== "Any") layout = indexOf(LAYOUTS, p.layout);
  if (p.vellum !== "Any") vellum = indexOf(VELLUMS, p.vellum);
  if (!p.damage) cond = 0;
  let score =
    HANDS.scores[hand]! + LAYOUTS.scores[layout]! + DECOS.scores[deco]! + VELLUMS.scores[vellum]! + MARGS.scores[marg]! + CONDS.scores[cond]!;
  if (alphabet >= 19) score++;
  let rarity = "Common";
  if (score >= SCORE_MYTHIC) rarity = "Mythic";
  else if (score >= SCORE_LEGENDARY) rarity = "Legendary";
  else if (score >= SCORE_RARE) rarity = "Rare";
  else if (score >= SCORE_UNCOMMON) rarity = "Uncommon";
  return { hand, layout, deco, vellum, ink, marg, cond, alphabet, lexicon, score, rarity };
}

export type RubricaV2Traits = Record<RubricaV2TraitType, string>;

function traitsOf(d: Derived): RubricaV2Traits {
  return {
    Hand: HANDS.names[d.hand]!,
    Layout: LAYOUTS.names[d.layout]!,
    Decoration: DECOS.names[d.deco]!,
    Vellum: VELLUMS.names[d.vellum]!,
    Marginalia: MARGS.names[d.marg]!,
    Condition: CONDS.names[d.cond]!,
    Alphabet: itoa(d.alphabet) + " letters",
    Rarity: d.rarity,
  };
}

/** Traits of a seed under params (throws on params the validator refuses). */
export function rubricaV2Traits(seed: string, params = ""): RubricaV2Traits {
  return traitsOf(derive(seed, parseRubricaV2Params(params)));
}

/** Traits in core's shape ({trait_type, value}, manifest order). */
export function rubricaV2TraitList(seed: string, params = ""): { trait_type: string; value: string }[] {
  const t = rubricaV2Traits(seed, params);
  return RUBRICAV2_TRAIT_TYPES.map((k) => ({ trait_type: k, value: t[k] }));
}

/** "Type=Value;…" in manifest order (golden vectors). */
export function rubricaV2TraitString(seed: string, params = ""): string {
  const t = rubricaV2Traits(seed, params);
  return RUBRICAV2_TRAIT_TYPES.map((k) => k + "=" + t[k]).join(";");
}

// ---------------------------------------------------------------------------
// Art
// ---------------------------------------------------------------------------

// hands
const H_ANGULAR = 0;
const H_ROUND = 1;
const H_HOOKED = 2;
const H_DOTTED = 3;
const H_SLANTED = 4;
// layouts
const L_SINGLE = 0;
const L_TWO = 1;
const L_GLOSSED = 2;
// decorations
const D_PLAIN = 0;
const D_RUBRICATED = 1;
const D_LOMBARDS = 2;
const D_GILDED = 3;
const D_VINE = 4;
const D_FULL = 5;
// vellums
const V_GOAT = 1;
const V_RAG = 2;
const V_PURPLE = 3;
// marginalia
const M_NONE = 0;
const M_HAND = 1;
const M_SNAIL = 2;
const M_BIRD = 3;
const M_FLOWER = 4;
// conditions
const C_WORM = 1;
const C_STAIN = 2;
const C_TORN = 3;
const C_PALIMPSEST = 4;
const C_BURNT = 5;

const PAGE_LIGHT = ["#efe1c2", "#eadbb9", "#f2ebda", "#4e2346"];
const PAGE_EDGE = ["#cfb489", "#c8ad80", "#d6c8a8", "#2a0f26"];
const INK_COLOR = ["#3a2a1c", "#1e1b18", "#5c3c22", "#1f3566"];
const GOLD_INK = "#e2bd62";
const GREEN = "#4f7a3a";
const DARK = "#2a221d";

const GX = [0, 4, 8];
const GY = [-12, -8, -4, 0];
const QX = [-2, 4, 10];
const QY = [-14, -6, 2];
const STEM_END = [0, 0, -4];
const DOT_Y = [-16, 4];
const LEN_WEIGHTS = [5, 14, 20, 20, 16, 11, 8]; // word length 1..7
const ADV = 11; // glyph advance inside a word
const GAP = 7; // word space
const TRIES = 3; // draws a scribe tries before ending a line
/**
 * Words placed on one leaf (text, gloss, palimpsest): the size and gas knob.
 * It binds only on the densest glossed leaves, whose last lines stay short.
 */
export const RUBRICAV2_WORD_BUDGET = 500;
const MAX_GAP = 9; // justification never widens a word space by more than this
/** One-letter ids of the lexicon's words (V <= 40 never reaches "v", the texture filter). */
const WID = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmn";

/** Medieval lower-case roman numerals; a final i is written j (iij, viij). */
export function romanFolio(n: number): string {
  const vals = [1000, 900, 500, 400, 100, 90, 50, 40, 10, 9, 5, 4, 1];
  const syms = ["m", "cm", "d", "cd", "c", "xc", "l", "xl", "x", "ix", "v", "iv", "i"];
  let s = "";
  for (let i = 0; i < vals.length; i++) {
    while (n >= vals[i]!) {
      s += syms[i];
      n -= vals[i]!;
    }
  }
  if (s.length >= 2 && s.endsWith("ii")) s = s.slice(0, s.length - 1) + "j";
  return s;
}

/** Token number from Input.TokenID: 1..99999, else 0 (sample, Studio). */
export function folioNumber(tokenId: string): number {
  if (tokenId.length === 0 || tokenId.length > 5) return 0;
  let n = 0;
  for (let i = 0; i < tokenId.length; i++) {
    const c = tokenId.charCodeAt(i);
    if (c < 48 || c > 57) return 0;
    n = n * 10 + (c - 48);
  }
  return n;
}

// A glyph part: kind and points (already slanted).
// 0 = line a-b, 1 = line a-c-b, 2 = quad a(c)b, 3 = hook at a, 4 = dot at a
interface Part {
  k: number;
  p: number[];
}

/** "x y" with the y separator dropped before a minus sign. */
const pt = (x: number, y: number): string => itoa(x) + (y < 0 ? "" : " ") + itoa(y);

function glyphPath(parts: Part[], ox: number): string {
  let d = "";
  for (const q of parts) {
    const p = q.p;
    if (q.k === 0) d += "M" + pt(p[0]! + ox, p[1]!) + "L" + pt(p[2]! + ox, p[3]!);
    else if (q.k === 1) d += "M" + pt(p[0]! + ox, p[1]!) + "L" + pt(p[4]! + ox, p[5]!) + "L" + pt(p[2]! + ox, p[3]!);
    else if (q.k === 2) d += "M" + pt(p[0]! + ox, p[1]!) + "Q" + pt(p[4]! + ox, p[5]!) + " " + pt(p[2]! + ox, p[3]!);
    else if (q.k === 3) d += "M" + pt(p[0]! + ox, p[1]!) + "l3 2";
    else d += "M" + pt(p[0]! + ox, p[1]!) + "h.5";
  }
  return d;
}

/** Opacity attribute for an ink level 70..100 (100: none). */
const opac = (v: number): string => (v >= 100 ? "" : ' opacity=".' + itoa(v) + '"');

interface Col {
  x: number; // page x of the column
  y: number; // page y of the first baseline
  w: number; // width in text units
  n: number; // lines
  s: number; // scale x100
  ss: string; // scale as written
}

/**
 * Final x of each word of a line: justified to `width` (the gap left over is
 * spread over the word spaces) unless `ragged` (a paragraph's last line).
 */
function justify(words: number[], xs: number[], width: number, ragged: boolean, wl: (i: number) => number): number[] {
  const n = words.length;
  let extra = 0;
  if (!ragged && n > 1) {
    extra = width - (xs[n - 1]! + wl(words[n - 1]!));
    if (extra < 0 || extra > MAX_GAP * (n - 1)) extra = 0;
  }
  const px: number[] = [];
  for (let i = 0; i < n; i++) px.push(extra > 0 ? xs[i]! + idiv(extra * i, n - 1) : xs[i]!);
  return px;
}

/** <use> elements for words[from:to] at px. */
function uses(words: number[], px: number[], from: number, to: number): string {
  let out = "";
  for (let i = from; i < to; i++) out += '<use href="#' + WID[words[i]!]! + '"' + (px[i] === 0 ? "" : ' x="' + itoa(px[i]!) + '"') + "/>";
  return out;
}

/** The SVG of a seed under params; tokenId gives the folio number ("" or "0": drawn from the seed). */
export function rubricaV2Svg(seed: string, params = "", tokenId = "0"): string {
  return svgOf(seed, derive(seed, parseRubricaV2Params(params)), tokenId);
}

function svgOf(seed: string, t: Derived, tokenId: string): string {
  const R = new Rng(seed + "|art");
  const A = t.alphabet;
  const V = t.lexicon;
  const hand = t.hand;
  const purple = t.vellum === V_PURPLE;
  const page = PAGE_LIGHT[t.vellum]!;
  const edge = PAGE_EDGE[t.vellum]!;
  const ink = purple ? GOLD_INK : INK_COLOR[t.ink]!;
  const red = purple ? "#e8e2d8" : "#ae3328";
  const blue = purple ? "#9fc2e8" : "#2a4f8a";
  const deco = t.deco;
  const gilded = deco >= D_GILDED;
  const hasLomb = deco === D_LOMBARDS || deco >= D_GILDED;
  const hasHead = deco === D_RUBRICATED || deco === D_VINE || deco === D_FULL;
  const usesGold = gilded || t.marg === M_BIRD || t.marg === M_FLOWER;

  const filterSeed = R.rr(1, 900);

  // --- the alphabet ---
  const sk = (y: number): number => (hand === H_SLANTED ? fdiv(5 - 3 * y, 10) : 0);
  const glyphs: Part[][] = [];
  for (let g = 0; g < A; g++) {
    const parts: Part[] = [];
    const ns = R.rr(2, 3);
    for (let s = 0; s < ns; s++) {
      let ax: number, ay: number, bx: number, by: number;
      if (s === 0) {
        ax = GX[R.n(3)]!;
        ay = -12;
        if (R.n(5) === 0) ay = -16; // ascender
        bx = GX[R.n(3)]!;
        by = STEM_END[R.n(3)]!;
        if (R.n(6) === 0) by = 4; // descender
      } else {
        const ai = R.n(12);
        let bi = R.n(12);
        while (bi === ai) bi = R.n(12);
        ax = GX[ai % 3]!;
        ay = GY[idiv(ai, 3)]!;
        bx = GX[bi % 3]!;
        by = GY[idiv(bi, 3)]!;
      }
      const a = [ax + sk(ay), ay, bx + sk(by), by];
      if (hand === H_ROUND && R.n(100) < 70) {
        const cy = QY[R.n(3)]!;
        const cx = QX[R.n(3)]!;
        parts.push({ k: 2, p: [...a, cx + sk(cy), cy] });
      } else if (hand === H_ANGULAR && R.n(100) < 50) {
        const cx = GX[R.n(3)]!;
        const cy = GY[R.n(4)]!;
        parts.push({ k: 1, p: [...a, cx + sk(cy), cy] });
      } else {
        parts.push({ k: 0, p: a });
      }
    }
    if (hand === H_HOOKED) {
      const e = parts[0]!.p;
      parts.push({ k: 3, p: [e[2]!, e[3]!] });
    }
    if (hand === H_DOTTED && R.n(100) < 55) {
      const dx = GX[R.n(3)]!;
      const dy = DOT_Y[R.n(2)]!;
      parts.push({ k: 4, p: [dx + sk(dy), dy] });
    }
    glyphs.push(parts);
  }

  // --- the lexicon: Zipf-weighted glyphs, frequent words shortest ---
  const gw: number[] = [];
  for (let i = 0; i < A; i++) gw.push(idiv(600, i + 1));
  const lex: number[][] = [];
  for (let w = 0; w < V; w++) {
    const len = 1 + R.w(LEN_WEIGHTS);
    const word: number[] = [];
    for (let i = 0; i < len; i++) word.push(R.w(gw));
    lex.push(word);
  }
  // stable insertion sort by length
  for (let i = 1; i < V; i++) {
    for (let j = i; j > 0 && lex[j]!.length < lex[j - 1]!.length; j--) {
      const tmp = lex[j]!;
      lex[j] = lex[j - 1]!;
      lex[j - 1] = tmp;
    }
  }
  const ww: number[] = [];
  for (let i = 0; i < V; i++) ww.push(idiv(1000, i + 2));
  const wlen = (i: number): number => lex[i]!.length * ADV - 3;

  let defs = "<defs>";
  for (let i = 0; i < V; i++) {
    let d = "";
    for (let k = 0; k < lex[i]!.length; k++) d += glyphPath(glyphs[lex[i]![k]!]!, k * ADV);
    defs += '<path id="' + WID[i]! + '" d="' + d + '"/>';
  }

  // --- the leaf ---
  defs +=
    '<radialGradient id="ed" cx=".5" cy=".48" r=".72"><stop offset=".55" stop-color="' + edge + '" stop-opacity="0"/><stop offset="1" stop-color="' +
    edge + '" stop-opacity=".9"/></radialGradient>';
  defs +=
    '<filter id="v" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="3" seed="' + itoa(filterSeed) +
    '"/><feColorMatrix values="0 0 0 0 .45 0 0 0 0 .3 0 0 0 0 .15 0 0 0 -1.6 .75"/><feComposite in2="SourceAlpha" operator="in"/></filter>';
  if (usesGold) {
    defs +=
      '<linearGradient id="au" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6e29a"/><stop offset=".45" stop-color="#c89a3a"/><stop offset=".7" stop-color="#f3dc8c"/><stop offset="1" stop-color="#a87a28"/></linearGradient>';
  }
  let pageD = "M16 14H584V806H16z";
  if (t.cond === C_TORN) {
    pageD = "M16 14H584V656";
    let x = 584;
    let y = 656;
    while (y < 806 && x > 414) {
      x -= R.rr(8, 20);
      y += R.rr(8, 22);
      pageD += "L" + itoa(x) + " " + itoa(y < 806 ? y : 806);
    }
    pageD += "L" + itoa(x) + " 806H16z";
  }
  defs += '<path id="pg" d="' + pageD + '"/><clipPath id="cp"><use href="#pg"/></clipPath>';
  if (t.vellum === V_GOAT) {
    defs +=
      '<pattern id="tx" width="9" height="11" patternUnits="userSpaceOnUse"><circle cx="2" cy="3" r=".7" fill="#6a4a2a" fill-opacity=".22"/><circle cx="7" cy="8" r=".6" fill="#6a4a2a" fill-opacity=".18"/></pattern>';
  } else if (t.vellum === V_RAG) {
    defs +=
      '<pattern id="tx" width="40" height="3" patternUnits="userSpaceOnUse"><path d="M0 1h40" stroke="#8a7650" stroke-opacity=".12" stroke-width=".6"/><path d="M20 0v3" stroke="#8a7650" stroke-opacity=".2"/></pattern>';
  }
  if (gilded) {
    defs += '<pattern id="dp" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M3 1v4M1 3h4" stroke="#fff" stroke-opacity=".3" stroke-width=".7"/></pattern>';
  }
  const body =
    '<rect width="600" height="820" fill="' + DARK + '"/><use href="#pg" fill="' + page + '"/>' +
    (t.vellum === V_GOAT || t.vellum === V_RAG ? '<use href="#pg" fill="url(#tx)"/>' : "") +
    '<use href="#pg" fill="url(#ed)"/><use href="#pg" filter="url(#v)" opacity=".7"/>';

  // --- the text block ---
  const cols: Col[] = [];
  if (t.layout === L_SINGLE) cols.push({ x: 78, y: 118, w: 360, n: 24, s: 115, ss: "1.15" });
  else if (t.layout === L_TWO) {
    cols.push({ x: 70, y: 116, w: 190, n: 26, s: 100, ss: "" });
    cols.push({ x: 282, y: 116, w: 190, n: 26, s: 100, ss: "" });
  } else cols.push({ x: 182, y: 126, w: 210, n: 23, s: 120, ss: "1.2" });

  let ruling = "";
  let fill = "";
  let lomb = "";
  let lombPen = "";
  const lombards: number[] = []; // x, y pairs
  let para = 0;
  let dip = 100;
  let firstWord = -1;
  let textOut = "";
  let budget = RUBRICAV2_WORD_BUDGET;
  for (let ci = 0; ci < cols.length; ci++) {
    const c = cols[ci]!;
    const lh = idiv(c.s, 5); // 20 px x scale
    const right = c.x + idiv(c.w * c.s, 100);
    const bottom = c.y + (c.n - 1) * lh;
    ruling += "M" + itoa(c.x) + " " + itoa(c.y - 14) + "V" + itoa(bottom + 6) + "M" + itoa(right) + " " + itoa(c.y - 14) + "V" + itoa(bottom + 6);
    const ox = idiv(c.x * 100, c.s);
    let inkLines = "";
    let redLines = "";
    let puncts = "";
    for (let L = 0; L < c.n; L++) {
      const yy = c.y + L * lh;
      const uy = idiv(yy * 100, c.s);
      ruling += "M" + itoa(c.x) + " " + itoa(yy) + "h" + itoa(right - c.x);
      let x = 0;
      if (ci === 0 && L * lh < 64) x = idiv(66 * 100, c.s);
      const start = ci === 0 && L === 0;
      let lineRed = false;
      if (start) {
        para = R.rr(4, 7);
        if (hasHead) lineRed = true;
      } else if (para === 0) {
        para = R.rr(4, 8);
        if (hasLomb) {
          lombards.push(c.x + idiv(x * c.s, 100), yy);
          x += idiv(22 * 100, c.s);
        }
        if (hasHead) lineRed = true;
      }
      const last = para === 1;
      const lineW = last ? idiv(c.w * R.rr(35, 80), 100) : c.w;
      const words: number[] = [];
      const xs: number[] = [];
      for (let miss = 0; miss < TRIES && budget > 0; ) {
        const wi = R.w(ww);
        const wl = wlen(wi);
        if (x + wl > lineW) {
          miss++;
          continue;
        }
        budget--;
        words.push(wi);
        xs.push(x);
        x += wl + GAP;
      }
      if (words.length > 0) {
        const n = words.length;
        const px = justify(words, xs, lineW, last, wlen);
        // a punctus ends some words and every paragraph
        for (let i = 0; i < n; i++) {
          if ((last && i === n - 1) || (i < n - 1 && R.n(9) === 0)) puncts += "M" + itoa(ox + px[i]! + wlen(words[i]!) + 3) + " " + itoa(uy) + "h.1";
        }
        if (firstWord < 0) firstWord = words[0]!;
        const tr = '<g transform="translate(' + itoa(ox) + " " + itoa(uy) + ')"';
        if (start && !hasHead) {
          // the first word is rubricated
          redLines += tr + ">" + uses(words, px, 0, 1) + "</g>";
          if (n > 1) inkLines += tr + opac(dip) + ">" + uses(words, px, 1, n) + "</g>";
        } else if (lineRed) {
          redLines += tr + ">" + uses(words, px, 0, n) + "</g>";
        } else {
          inkLines += tr + opac(dip) + ">" + uses(words, px, 0, n) + "</g>";
        }
        dip -= R.rr(1, 4);
        if (dip < 70) dip = 100;
      }
      if (last && hasHead && x < lineW) {
        // line filler after the paragraph's last word
        const fx = c.x + idiv((x + 4) * c.s, 100);
        if (right - fx > 12) fill += "M" + itoa(fx) + " " + itoa(yy - 4) + "H" + itoa(right);
      }
      para--;
    }
    const sw = hand === H_ANGULAR ? "1.5" : "1.35";
    const grp = (stroke: string, w: string) =>
      "<g" + (c.ss === "" ? "" : ' transform="scale(' + c.ss + ')"') + ' fill="none" stroke="' + stroke + '" stroke-width="' + w +
      '" stroke-linecap="round" stroke-linejoin="round">';
    textOut += grp(ink, sw) + inkLines + (puncts === "" ? "" : '<path d="' + puncts + '" stroke-width="2.6"/>') + "</g>";
    if (redLines !== "") textOut += grp(red, "1.5") + redLines + "</g>";
  }

  // --- gloss around a glossed text ---
  let gloss = "";
  if (t.layout === L_GLOSSED) {
    let gl = "";
    for (let side = 0; side < 2; side++) {
      const gx = side === 0 ? 70 : 448;
      const lw = side === 0 ? 150 : 165;
      const gox = idiv(gx * 100, 62);
      let y = 128 + R.rr(0, 40);
      for (let b = 0; b < 3 && y < 700; b++) {
        const nl = R.rr(4, 9);
        for (let L = 0; L < nl && y < 716; L++) {
          const words: number[] = [];
          const xs: number[] = [];
          let x = 0;
          for (let miss = 0; miss < TRIES && budget > 0; ) {
            const wi = R.w(ww);
            const wl = wlen(wi);
            if (x + wl > lw) {
              miss++;
              continue;
            }
            budget--;
            words.push(wi);
            xs.push(x);
            x += wl + 6;
          }
          if (words.length > 0) {
            gl += '<g transform="translate(' + itoa(gox) + " " + itoa(idiv(y * 100, 62)) + ')">' + uses(words, justify(words, xs, lw, L === nl - 1, wlen), 0, words.length) + "</g>";
          }
          y += 12;
        }
        y += R.rr(20, 70);
      }
    }
    gloss = '<g transform="scale(.62)" fill="none" stroke="' + ink + '" stroke-opacity=".85" stroke-width="1.6" stroke-linecap="round">' + gl + "</g>";
  }

  // --- lombards: alternating red and blue, each with a pen flourish in the other colour ---
  let lc = R.n(2);
  for (let i = 0; i < lombards.length; i += 2) {
    const lx = lombards[i]!;
    const ly = lombards[i + 1]!;
    const g = R.n(A);
    const col = lc === 0 ? red : blue;
    const pen = lc === 0 ? blue : red;
    lomb += '<path transform="translate(' + itoa(lx + 2) + " " + itoa(ly + 4) + ') scale(1.6)" d="' + glyphPath(glyphs[g]!, 0) + '" stroke="' + col + '"/>';
    lombPen += '<path d="M' + itoa(lx - 3) + " " + itoa(ly - 16) + "q-5 9 0 18t0 18" + '" stroke="' + pen + '"/>';
    lc = 1 - lc;
  }
  if (lomb !== "") {
    lomb =
      '<g fill="none" stroke-width=".8" opacity=".8">' + lombPen + '</g><g fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' + lomb + "</g>";
  }
  if (fill !== "") fill = '<path d="' + fill + '" stroke="' + red + '" stroke-width="2.2" stroke-linecap="round" stroke-dasharray=".1 5" opacity=".85"/>';

  // --- the great initial ---
  const c0 = cols[0]!;
  const bx = c0.x - 2;
  const by = c0.y - 18;
  const bs = 62;
  const ig = glyphPath(glyphs[lex[firstWord < 0 ? 0 : firstWord]![0]!]!, 0);
  let ini = "";
  if (gilded) {
    let dots = "";
    for (let i = 0; i < 6; i++) dots += "M" + itoa(bx + 11 + i * 8) + " " + itoa(by + bs - 9) + "h.1";
    ini +=
      '<rect x="' + itoa(bx) + '" y="' + itoa(by) + '" width="62" height="62" fill="url(#au)" stroke="' + red + '" stroke-width="2"/>' +
      '<rect x="' + itoa(bx + 5) + '" y="' + itoa(by + 5) + '" width="52" height="52" fill="' + blue + '"/>' +
      '<rect x="' + itoa(bx + 5) + '" y="' + itoa(by + 5) + '" width="52" height="52" fill="url(#dp)"/>' +
      '<path d="' + dots + '" stroke="#f6e7b0" stroke-width="2.4" stroke-linecap="round"/>' +
      '<g fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path transform="translate(' + itoa(bx + 17) + " " + itoa(by + 49) +
      ') scale(3.2)" d="' + ig + '" stroke="#1a1430" stroke-opacity=".45"/><path transform="translate(' + itoa(bx + 15) + " " + itoa(by + 47) +
      ') scale(3.2)" d="' + ig + '" stroke="#f8ecc4"/></g>';
  } else {
    const letter = deco === D_LOMBARDS ? blue : red;
    const penc = deco === D_LOMBARDS ? red : blue;
    if (deco === D_PLAIN) {
      ini += '<rect x="' + itoa(bx) + '" y="' + itoa(by) + '" width="62" height="62" fill="none" stroke="' + red + '" stroke-width="2"/>';
    } else {
      // pen-flourished initial: a hairline frame, a dotted halo and a tail down the margin
      const tx = bx + 4;
      const ty = by + bs;
      ini +=
        '<g fill="none" stroke="' + penc + '" stroke-width=".9" stroke-linecap="round"><rect x="' + itoa(bx + 3) + '" y="' + itoa(by + 3) + '" width="56" height="56"/>' +
        '<rect x="' + itoa(bx - 2) + '" y="' + itoa(by - 2) + '" width="66" height="66" stroke-width="2" stroke-dasharray=".1 5"/>' +
        '<path d="M' + itoa(tx) + " " + itoa(ty) + "q-12 20 0 40t0 40t0 40m0-120q-14 4-16 14m16 26q14 4 16 14m-16 26q-14 4-16 14" + '"/></g>';
    }
    ini +=
      '<path transform="translate(' + itoa(bx + 15) + " " + itoa(by + 47) + ') scale(3.2)" d="' + ig + '" fill="none" stroke="' + letter +
      '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>';
  }

  // --- vine border (and the full frame) ---
  if (deco === D_VINE || deco === D_FULL) {
    // beside the text from the initial down; on a glossed leaf outside the gloss, from the top
    const glossed = t.layout === L_GLOSSED;
    const vx = glossed ? 44 : c0.x - 30;
    const vy = glossed ? 100 : by + bs;
    let d = "M" + itoa(glossed ? vx : bx + 4) + " " + itoa(vy) + "Q" + itoa(vx - 10) + " " + itoa(vy + 20) + " " + itoa(vx) + " " + itoa(vy + 50);
    let y = vy + 50;
    let side = 1;
    let leafA = "";
    let leafB = "";
    let golds = "";
    const leaf = (x: number, yv: number, s: number): string =>
      "M" + itoa(x) + " " + itoa(yv) + "q" + itoa(6 * s) + "-9 " + itoa(18 * s) + "-3q" + itoa(-7 * s) + " 8 " + itoa(-18 * s) + " 3z";
    while (y < 700) {
      const ny = y + 56;
      d += "T" + itoa(vx) + " " + itoa(ny);
      if (side > 0) leafA += leaf(vx, y + 28, side);
      else leafB += leaf(vx, y + 28, side);
      golds += "M" + itoa(vx - side * 11) + " " + itoa(y + 30) + "h.1";
      side = -side;
      y = ny;
    }
    let frame = "";
    if (deco === D_FULL) {
      const cl = cols[cols.length - 1]!;
      const tx = glossed ? 556 : cl.x + idiv(cl.w * cl.s, 100) + 24;
      d += "Q" + itoa(vx) + " 748 " + itoa(vx + 60) + " 748H" + itoa(tx) + "V84H" + itoa(glossed ? vx : bx + 30);
      for (let x = vx + 70; x < tx; x += 48) {
        if (side > 0) leafB += leaf(x, 748, side);
        else leafA += leaf(x - 18, 748, side);
        golds += "M" + itoa(x + 24) + " 748h.1";
        side = -side;
      }
      frame =
        '<rect x="' + itoa(vx - 18) + '" y="70" width="' + itoa(tx - vx + 36) + '" height="696" fill="none" stroke="' + red + '" stroke-width="1.2"/>' +
        '<rect x="' + itoa(vx - 22) + '" y="66" width="' + itoa(tx - vx + 44) + '" height="704" fill="none" stroke="url(#au)" stroke-width="2.5"/>';
    }
    ini =
      frame + '<path d="' + d + '" fill="none" stroke="' + GREEN + '" stroke-width="2.2"/><path d="' + leafA + '" fill="' + blue + '"/><path d="' + leafB +
      '" fill="' + GREEN + '"/><path d="' + golds + '" stroke="url(#au)" stroke-width="7" stroke-linecap="round"/>' + ini;
  }

  // --- ruling, prickings, running head, catchword, folio ---
  const rule = '<path d="' + ruling + '" stroke="' + (purple ? GOLD_INK : "#8a6a48") + '" stroke-opacity=".16" stroke-width=".7"/>';
  let pr = "";
  for (let y = 110; y < 720; y += 40) pr += "M566 " + itoa(y) + "h.1";
  const pricks = '<path d="' + pr + '" stroke="#5a4030" stroke-opacity=".5" stroke-width="2" stroke-linecap="round"/>';
  const hw: number[] = [];
  let hwTotal = 0;
  for (let i = 0; i < 3; i++) {
    const wi = R.n(V);
    hw.push(wi);
    hwTotal += wlen(wi) + (i > 0 ? 12 : 0);
  }
  let hx = 375 - idiv(hwTotal, 2); // centred on x = 300 at scale .8
  let head = "";
  for (let i = 0; i < 3; i++) {
    head += '<use href="#' + WID[hw[i]!]! + '" x="' + itoa(hx) + '" y="62"/>';
    hx += wlen(hw[i]!) + 12;
  }
  head = '<g transform="scale(.8)" fill="none" stroke="' + red + '" stroke-width="1.4" stroke-linecap="round">' + head + "</g>";
  const cw = R.n(V);
  const cl = wlen(cw);
  const catchword =
    '<g transform="translate(' + itoa(470 - cl) + ' 784)" fill="none" stroke="' + ink + '" stroke-width="1.3" stroke-linecap="round"><use href="#' + WID[cw]! +
    '"/><path d="M-6 6q' + itoa(idiv(cl, 2) + 6) + " 8 " + itoa(cl + 12) + ' 0" stroke="' + red + '"/></g>';
  const fallback = R.rr(1, 240);
  const side = R.n(2) === 0 ? "r" : "v";
  let fn = folioNumber(tokenId);
  if (fn === 0) fn = fallback;
  const folio =
    '<text x="548" y="50" font-family="Georgia, serif" font-style="italic" font-size="15" fill="' + ink + '" text-anchor="end">f. ' + romanFolio(fn) +
    '<tspan font-size="10" dy="-6">' + side + "</tspan></text>";

  // --- marginal drawing ---
  const my = R.rr(260, 600);
  const bxm = R.rr(200, 400);
  let mg = "";
  if (t.marg !== M_NONE) {
    const low = t.layout === L_GLOSSED || deco === D_FULL; // bas-de-page, standing on y = 748
    let mx = 522;
    let yy = my;
    if (low) {
      mx = bxm;
      const foot = deco === D_FULL ? 0 : 12; // on the frame's lower bar, or lower on a bare page
      yy = foot + (t.marg === M_HAND ? 739 : t.marg === M_SNAIL ? 738 : t.marg === M_BIRD ? 726 : 708);
    }
    const at = '<g transform="translate(' + itoa(mx) + " " + itoa(yy) + ')" stroke="' + ink + '"';
    if (t.marg === M_HAND) {
      mg =
        at + ' stroke-width="1.3" fill="' + page +
        '"><rect x="18" y="-9" width="22" height="18" rx="3"/><path d="M22-9v18M27-9v18M32-9v18" fill="none" stroke-opacity=".5"/><path d="M18-7h-14q-4 0-4 4t4 4h6q-3 2 0 5h8z"/><path d="M-26-4h30q3 0 3 3t-3 3h-30q-3 0-3-3t3-3z"/></g>';
    } else if (t.marg === M_SNAIL) {
      const shell = R.n(2) === 0 ? red : blue;
      mg =
        at + ' stroke-width="1.3"><path d="M-30 10h50q8 0 10-8l4-10M30-6l-2-12M34-6l4-10" fill="' + (purple ? "#6f6a4a" : "#c9c79a") +
        '"/><path d="M0 8a3 3 0 0 1 6 0a7 7 0 0 1-14 0a11 11 0 0 1 22 0a15 15 0 0 1-30 0" fill="' + shell + '" fill-opacity=".85"/></g>';
    } else if (t.marg === M_BIRD) {
      mg =
        at + ' stroke-width="1.2"><path d="M-22 4l-12 6M-22 2l-13 0" fill="none"/><ellipse rx="22" ry="12" fill="' + blue + '"/><circle cx="20" cy="-10" r="8" fill="' +
        blue + '"/><path d="M27-11l9 2-9 3z" fill="url(#au)"/><path d="M-12-4q10-14 22 0q-10-4-22 0z" fill="' + red +
        '"/><path d="M-4 12l-2 10M4 12l2 10" fill="none"/><circle cx="22" cy="-12" r="1.4" fill="' + ink + '"/></g>';
    } else {
      mg =
        at + ' stroke-width="1.1"><path d="M0 40q-10-30 0-80" fill="none" stroke="' + GREEN + '" stroke-width="2"/><path d="M-1 12q-14-2-18-12q12 0 18 12z" fill="' +
        GREEN + '"/><path d="M9-40a7 7 0 1 0 0 1zM3-31a7 7 0 1 0 0 1zM-7-34a7 7 0 1 0 0 1zM-7-46a7 7 0 1 0 0 1zM3-49a7 7 0 1 0 0 1z" fill="' + red +
        '"/><circle cy="-40" r="5" fill="url(#au)"/></g>';
    }
  }

  // --- condition ---
  let dm = "";
  let pal = "";
  if (t.cond === C_WORM) {
    let x = R.rr(120, 460);
    let y = R.rr(150, 650);
    const n = R.rr(5, 11);
    for (let i = 0; i < n; i++) {
      const r = R.rr(2, 5);
      dm += '<ellipse cx="' + itoa(x) + '" cy="' + itoa(y) + '" rx="' + itoa(r) + '" ry="' + itoa(r + 1) + '"/>';
      x += R.rr(-30, 30);
      y += R.rr(10, 40);
    }
    dm = '<g fill="' + DARK + '" stroke="' + edge + '" stroke-width="1.5">' + dm + "</g>";
  } else if (t.cond === C_STAIN) {
    defs +=
      '<radialGradient id="st"><stop offset=".6" stop-color="#8a6a40" stop-opacity="0"/><stop offset=".93" stop-color="#7a5a32" stop-opacity=".18"/><stop offset=".98" stop-color="#5a3a1a" stop-opacity=".45"/><stop offset="1" stop-color="#5a3a1a" stop-opacity="0"/></radialGradient>';
    const cx = R.rr(100, 500);
    const cy = R.rr(600, 760);
    const rx = R.rr(140, 220);
    const ry = R.rr(90, 150);
    const rot = R.rr(-20, 20);
    dm = '<ellipse cx="' + itoa(cx) + '" cy="' + itoa(cy) + '" rx="' + itoa(rx) + '" ry="' + itoa(ry) + '" fill="url(#st)" transform="rotate(' + itoa(rot) + ' 300 700)"/>';
  } else if (t.cond === C_BURNT) {
    defs +=
      '<linearGradient id="bn" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#140c08"/><stop offset=".06" stop-color="#3a2210" stop-opacity=".9"/><stop offset=".16" stop-color="#7a4a20" stop-opacity=".3"/><stop offset=".3" stop-color="#7a4a20" stop-opacity="0"/></linearGradient><filter id="bf"><feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves="3" seed="' +
      itoa(R.rr(1, 99)) + '"/><feDisplacementMap in="SourceGraphic" scale="40" xChannelSelector="R" yChannelSelector="G"/></filter>';
    dm = '<rect x="300" width="300" height="820" fill="url(#bn)" filter="url(#bf)"/>';
  } else if (t.cond === C_PALIMPSEST) {
    // the scraped older text, written across the leaf
    let u = "";
    for (let L = 0; L < 9; L++) {
      const words: number[] = [];
      const xs: number[] = [];
      let x = 0;
      while (budget > 0) {
        const wi = R.n(V);
        const wl = wlen(wi);
        if (x + wl > 400) break;
        budget--;
        words.push(wi);
        xs.push(x);
        x += wl + 10;
      }
      u += '<g transform="translate(22 ' + itoa(L * 38 - 404) + ')">' + uses(words, justify(words, xs, 400, false, wlen), 0, words.length) + "</g>";
    }
    pal = '<g transform="rotate(90) scale(1.4)" fill="none" stroke="#8a3a22" stroke-opacity=".16" stroke-width="2.2" stroke-linecap="round">' + u + "</g>";
  }

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 820">' + defs + "</defs>" + body + '<g clip-path="url(#cp)">' + pal + rule + pricks + textOut +
    gloss + fill + lomb + ini + head + catchword + folio + mg + dm + "</g></svg>"
  );
}

/** render(seed, params, tokenId) -> {svg, traits}. */
export function render(seedHex: string, params = "", tokenId = "0"): { svg: string; traits: RubricaV2Traits } {
  const d = derive(seedHex, parseRubricaV2Params(params));
  return { svg: svgOf(seedHex, d, tokenId), traits: traitsOf(d) };
}
