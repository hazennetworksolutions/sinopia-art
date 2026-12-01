/**
 * LOCAL PREVIEW ONLY — a TypeScript port of the Cantiere engine
 * (p/<ns>/sinopia/art/cantiere/v1).
 *
 * Isometric maquettes of imaginary hill towns on a ruled drafting sheet, with
 * red scaffolding for the storeys not yet built. The chain is the source of
 * truth: this copy must stay byte-identical with the Gno engine, which the
 * golden vectors in cantiere.test.ts (produced by the Gno test) pin.
 *
 * Arithmetic: uint64 PRNG in BigInt (FNV-1a over the seed, then splitmix64,
 * like Genesis); every other value is a small integer and every division
 * truncates toward zero, like Go.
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
  /** [0, n) */
  intn(n: number): number {
    return n <= 0 ? 0 : Number(this.next() % BigInt(n));
  }
  /** [lo, hi] */
  range(lo: number, hi: number): number {
    return lo + this.intn(hi - lo + 1);
  }
}

/** Go integer division (truncates toward zero). */
const idiv = (a: number, b: number): number => Math.trunc(a / b);

interface Opt {
  name: string;
  weight: number;
  score: number;
}
const opt = (name: string, weight: number, score: number): Opt => ({ name, weight, score });

function pick(r: Rng, table: Opt[]): Opt {
  let total = 0;
  for (const o of table) total += o.weight;
  const roll = r.intn(total);
  let acc = 0;
  for (const o of table) {
    acc += o.weight;
    if (roll < acc) return o;
  }
  return table[table.length - 1]!;
}

// Trait tables: weights sum to 100 (a weight reads as a percent); score feeds the rarity tier.
const PLANS = [opt("Hill Town", 26, 0), opt("Ziggurat", 18, 1), opt("Courtyard", 18, 1), opt("Terraces", 16, 1), opt("Towers", 14, 1), opt("Ruin", 8, 3)];
const MATERIALS = [opt("Tufa", 22, 0), opt("Brick", 20, 0), opt("Travertine", 18, 0), opt("Painted Plaster", 18, 1), opt("Concrete", 12, 1), opt("Basalt", 10, 2)];
const LIGHTS = [opt("Morning", 34, 0), opt("Evening", 34, 0), opt("Noon", 18, 1), opt("Night", 14, 3)];
const SCAFFOLDS = [opt("None", 40, 0), opt("Some", 40, 0), opt("Heavy", 20, 2)];
const OPENINGS = [opt("Windows", 55, 0), opt("Loggias", 25, 1), opt("Blind", 20, 1)];
const GARDENS = [opt("None", 55, 0), opt("Cypresses", 32, 1), opt("Roof Gardens", 13, 2)];
const WATERS = [opt("None", 55, 0), opt("Pool", 25, 1), opt("Canal", 20, 1)];

/** Material colours, in MATERIALS order. Painted Plaster picks one per column. */
const MATERIAL_COLOURS: string[][] = [
  ["#d9b46a"],
  ["#b3563a"],
  ["#e6dcc6"],
  ["#e8a06a", "#e9c46a", "#d9786a", "#c9b48a", "#9ab08a", "#e6d2b0"],
  ["#a9a59c"],
  ["#5a5650"],
];

export const CANTIERE_TRAIT_TYPES = ["Plan", "Material", "Light", "Scaffold", "Openings", "Garden", "Water", "Storeys", "Rarity"] as const;
export const CANTIERE_RARITY_TIERS = ["Common", "Uncommon", "Rare", "Legendary", "Mythic"] as const;

// Tier cut-offs on the summed trait scores (Storeys is derived and not scored).
const SCORE_MYTHIC = 9;
const SCORE_LEGENDARY = 7;
const SCORE_RARE = 5;
const SCORE_UNCOMMON = 3;

// --- params -------------------------------------------------------------

const ANY = "Any";
const PARAM_LIGHTS = [ANY, ...LIGHTS.map((o) => o.name)];
const PARAM_MATERIALS = [ANY, ...MATERIALS.map((o) => o.name)];
const PARAM_PLANS = [ANY, ...PLANS.map((o) => o.name)];

/** Manifest.ParamsSchema, byte-identical with the Gno manifest. */
export const CANTIERE_PARAMS_SCHEMA =
  `{"type":"object","properties":{` +
  `"light":{"type":"string","title":"Light","enum":${JSON.stringify(PARAM_LIGHTS)},"default":"Any"},` +
  `"material":{"type":"string","title":"Material","enum":${JSON.stringify(PARAM_MATERIALS)},"default":"Any"},` +
  `"plan":{"type":"string","title":"Plan","enum":${JSON.stringify(PARAM_PLANS)},"default":"Any"},` +
  `"scaffold":{"type":"boolean","title":"Scaffolding","default":true}}}`;

export interface CantiereParams {
  light: string;
  material: string;
  plan: string;
  scaffold: boolean;
}

const DEFAULT_PARAMS: CantiereParams = { light: ANY, material: ANY, plan: ANY, scaffold: true };

/**
 * Accepts "" (the showcase defaults) or exactly the canonical JSON Studio
 * sends (paramsSchema.ts encodeParams: schema order, no whitespace), e.g.
 * {"light":"Night","material":"Any","plan":"Any","scaffold":true}. Anything
 * else is rejected, like the Gno ValidateParams. Returns null when invalid.
 */
export function parseCantiereParams(s: string): CantiereParams | null {
  if (s === "") return { ...DEFAULT_PARAMS };
  let i = 0;
  const lit = (l: string): boolean => {
    if (!s.startsWith(l, i)) return false;
    i += l.length;
    return true;
  };
  const str = (allowed: string[]): string | null => {
    const end = s.indexOf('"', i);
    if (end < 0) return null;
    const v = s.slice(i, end);
    i = end + 1;
    return allowed.includes(v) ? v : null;
  };
  if (!lit('{"light":"')) return null;
  const light = str(PARAM_LIGHTS);
  if (light === null || !lit(',"material":"')) return null;
  const material = str(PARAM_MATERIALS);
  if (material === null || !lit(',"plan":"')) return null;
  const plan = str(PARAM_PLANS);
  if (plan === null || !lit(',"scaffold":')) return null;
  let scaffold: boolean;
  if (lit("true")) scaffold = true;
  else if (lit("false")) scaffold = false;
  else return null;
  if (!lit("}") || i !== s.length) return null;
  return { light, material, plan, scaffold };
}

export function validateCantiereParams(s: string): boolean {
  return parseCantiereParams(s) !== null;
}

// --- traits -------------------------------------------------------------

export interface CantiereTraits {
  Plan: string;
  Material: string;
  Light: string;
  Scaffold: string;
  Openings: string;
  Garden: string;
  Water: string;
  Storeys: number;
  Score: number;
  Rarity: string;
}

interface Derived {
  t: CantiereTraits;
  material: number; // index into MATERIALS
}

function indexOf(table: Opt[], name: string): number {
  for (let k = 0; k < table.length; k++) if (table[k]!.name === name) return k;
  return 0;
}

function derive(seed: string, p: CantiereParams): Derived {
  const r = new Rng(`${seed}|traits`);
  // Draw order is part of the contract with the Gno engine.
  let plan = pick(r, PLANS);
  let material = pick(r, MATERIALS);
  let light = pick(r, LIGHTS);
  let scaffold = pick(r, SCAFFOLDS);
  const openings = pick(r, OPENINGS);
  const garden = pick(r, GARDENS);
  let water = pick(r, WATERS);
  const hm = r.range(5, 8);

  // Params pin a trait after the draws, so the other traits of a seed stay put.
  if (p.plan !== ANY) plan = PLANS[indexOf(PLANS, p.plan)]!;
  if (p.material !== ANY) material = MATERIALS[indexOf(MATERIALS, p.material)]!;
  if (p.light !== ANY) light = LIGHTS[indexOf(LIGHTS, p.light)]!;
  if (!p.scaffold) scaffold = SCAFFOLDS[0]!;
  if (plan.name === "Courtyard" && water.name === "None") water = WATERS[1]!; // the court always holds a pool

  let storeys = hm;
  if (plan.name === "Towers") storeys = hm + 2;
  else if (plan.name === "Ruin") storeys = hm - 2;

  const score = plan.score + material.score + light.score + scaffold.score + openings.score + garden.score + water.score;
  const rarity =
    score >= SCORE_MYTHIC ? "Mythic" : score >= SCORE_LEGENDARY ? "Legendary" : score >= SCORE_RARE ? "Rare" : score >= SCORE_UNCOMMON ? "Uncommon" : "Common";
  return {
    t: {
      Plan: plan.name, Material: material.name, Light: light.name, Scaffold: scaffold.name, Openings: openings.name,
      Garden: garden.name, Water: water.name, Storeys: storeys, Score: score, Rarity: rarity,
    },
    material: indexOf(MATERIALS, material.name),
  };
}

export function cantiereTraits(seed: string, params = ""): CantiereTraits {
  const p = parseCantiereParams(params);
  if (!p) throw new Error("cantiere: invalid params");
  return derive(seed, p).t;
}

/** "k=v;k=v" in CANTIERE_TRAIT_TYPES order — the same string the Gno test logs. */
export function cantiereTraitString(seed: string, params = ""): string {
  const t = cantiereTraits(seed, params);
  return CANTIERE_TRAIT_TYPES.map((k) => `${k}=${t[k]}`).join(";");
}

// --- art ----------------------------------------------------------------

const HEX = "0123456789abcdef";

/** Adds d to each channel of #rrggbb, clamped to 0..255. */
function shade(col: string, d: number): string {
  let out = "#";
  for (let k = 1; k < 7; k += 2) {
    let v = parseInt(col.slice(k, k + 2), 16) + d;
    if (v < 0) v = 0;
    if (v > 255) v = 255;
    out += HEX[v >> 4]! + HEX[v & 15]!;
  }
  return out;
}

function isqrt(n: number): number {
  if (n <= 0) return 0;
  let x = n;
  let y = idiv(x + 1, 2);
  while (y < x) {
    x = y;
    y = idiv(x + idiv(n, x), 2);
  }
  return x;
}

const W = 1000;
const GARDEN_TONE = 6; // top-tone key of a roof garden

function heights(r: Rng, plan: string, n: number, peak: number): number[][] {
  const h: number[][] = [];
  for (let i = 0; i < n; i++) h.push(new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const k = Math.max(Math.abs(2 * i - (n - 1)), Math.abs(2 * j - (n - 1))); // 2 x Chebyshev distance from the centre
      let v = 0;
      switch (plan) {
        case "Ziggurat":
          v = Math.max(1, peak - idiv(k, 2) * r.range(1, 2) + (k <= 1 ? 1 : 0));
          break;
        case "Courtyard":
          if (i === 0 || i === n - 1 || j === 0 || j === n - 1) v = r.range(3, peak);
          else v = k >= n - 3 ? 1 : 0;
          break;
        case "Terraces":
          v = Math.max(1, peak - idiv((i + j) * peak, 2 * n - 2) + r.range(0, 1));
          break;
        case "Towers":
          v = 1;
          break;
        case "Ruin":
          v = r.intn(10) < 3 ? 0 : r.range(1, peak);
          break;
        default: {
          // Hill Town
          const dx = 2 * i - n - 1;
          const dy = 2 * j - n + 2;
          const d = isqrt(dx * dx + dy * dy);
          v = Math.max(0, peak - idiv(d * 3, 4) + r.range(-1, 1));
          if (r.intn(9) === 0) v = 0;
        }
      }
      h[i]![j] = Math.min(v, peak);
    }
  }
  if (plan === "Towers") {
    const towers = r.range(4, 8);
    for (let k = 0; k < towers; k++) {
      const ti = r.intn(n);
      const tj = r.intn(n);
      h[ti]![tj] = r.range(4, peak);
    }
  }
  return h;
}

export interface CantiereRender {
  svg: string;
  traits: CantiereTraits;
}

/** render(seedHex, params) → { svg, traits }: the Gno engine's Render and Traits. */
export function render(seedHex: string, params = ""): CantiereRender {
  const p = parseCantiereParams(params);
  if (!p) throw new Error("cantiere: invalid params");
  const { t, material } = derive(seedHex, p);
  return { svg: draw(seedHex, t, material), traits: t };
}

export function cantiereSvg(seedHex: string, params = ""): string {
  return render(seedHex, params).svg;
}

function draw(seed: string, t: CantiereTraits, material: number): string {
  const r = new Rng(`${seed}|art`);
  const n = r.range(6, 8);
  const peak = t.Storeys;
  const hts = heights(r, t.Plan, n, peak);
  const water: boolean[][] = [];
  for (let i = 0; i < n; i++) water.push(new Array<boolean>(n).fill(false));

  if (t.Water === "Canal") {
    const cj = r.range(1, n - 2);
    for (let i = 0; i < n; i++) {
      hts[i]![cj] = 0;
      water[i]![cj] = true;
    }
  } else if (t.Water === "Pool") {
    let ci = idiv(n, 2) - 1;
    let cj = ci;
    if (t.Plan !== "Courtyard") {
      // towards the front, where the town does not hide it
      ci = r.range(idiv(n, 2) - 1, n - 2);
      cj = r.range(idiv(n, 2) - 1, n - 2);
    }
    for (let i = ci; i <= ci + 1; i++) {
      for (let j = cj; j <= cj + 1; j++) {
        hts[i]![j] = 0;
        water[i]![j] = true;
      }
    }
  }

  // The landmark: the tallest dry column is raised to the Storeys trait.
  let li = -1;
  let lj = -1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (!water[i]![j] && (li < 0 || hts[i]![j]! > hts[li]![lj]!)) {
        li = i;
        lj = j;
      }
    }
  }
  hts[li]![lj] = peak;

  // Per-column choices, scanned row by row.
  const plaster = MATERIAL_COLOURS[material]!.length > 1;
  const tone: number[][] = [];
  const roof: boolean[][] = [];
  const tree: boolean[][] = [];
  const toneUsed = [false, false, false, false, false, false];
  let roofs = 0;
  let trees = 0;
  for (let i = 0; i < n; i++) {
    tone.push(new Array<number>(n).fill(0));
    roof.push(new Array<boolean>(n).fill(false));
    tree.push(new Array<boolean>(n).fill(false));
    for (let j = 0; j < n; j++) {
      const h = hts[i]![j]!;
      if (h > 0 && plaster) tone[i]![j] = r.intn(6);
      if (h > 0) toneUsed[tone[i]![j]!] = true;
      if (t.Garden === "Roof Gardens" && h > 0 && r.intn(3) === 0) {
        roof[i]![j] = true;
        roofs++;
      }
      if (t.Garden === "Cypresses" && !water[i]![j] && h <= 3 && r.intn(4) === 0) {
        tree[i]![j] = true;
        trees++;
      }
    }
  }
  // A garden trait is always visible: fall back to the front-most column that can carry it.
  if (t.Garden === "Roof Gardens" && roofs === 0) {
    outer: for (let i = n - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (hts[i]![j]! > 0) {
          roof[i]![j] = true;
          break outer;
        }
      }
    }
  }
  if (t.Garden === "Cypresses" && trees === 0) {
    // the front-most low dry column, else the front-most dry one
    let fi = -1;
    let fj = -1;
    let gi = -1;
    let gj = -1;
    for (let i = n - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (water[i]![j]) continue;
        if (gi < 0) {
          gi = i;
          gj = j;
        }
        if (fi < 0 && hts[i]![j]! <= 3) {
          fi = i;
          fj = j;
        }
      }
    }
    if (fi < 0) {
      fi = gi;
      fj = gj;
    }
    tree[fi]![fj] = true;
  }

  // Scaffolding: unbuilt storeys on top of a column (or on an empty lot).
  const scaf: number[][] = [];
  for (let i = 0; i < n; i++) scaf.push(new Array<number>(n).fill(0));
  let ns = 0;
  if (t.Scaffold === "Some") ns = r.range(2, 4);
  else if (t.Scaffold === "Heavy") ns = r.range(6, 11);
  if (t.Plan === "Ruin" && ns > 0) ns += 3;
  for (let k = 0; k < ns; k++) {
    const si = r.intn(n);
    let sj = r.intn(n);
    while (water[si]![sj]) sj = (sj + 1) % n;
    scaf[si]![sj] = r.range(1, 3);
  }

  const sunY = r.range(130, 200);
  const sunR = r.range(50, 80);

  const night = t.Light === "Night";
  const openings = t.Openings;
  const slots = openings === "Windows" ? 2 : 1;
  // Night: which windows of a 3 x 4 bay tile are lit.
  const lit: boolean[] = [];
  if (night && openings !== "Blind") {
    for (let k = 0; k < 12 * slots; k++) lit.push(r.intn(5) < 2);
  }

  let hmax = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) hmax = Math.max(hmax, hts[i]![j]! + scaf[i]![j]!);

  // Scale: fit the tallest stack and the plan inside the sheet.
  let a = Math.min(idiv(380, n), idiv(1800, 2 * hmax + 2 * n + 1));
  a -= a % 2;
  const b = idiv(a, 2);
  const c = a; // storey height = bay width, so the window patterns tile exactly
  const total = hmax * c + n * a + idiv(c, 2);
  const ox = 500;
  const oy = idiv(W - total, 2) + hmax * c + 20;
  const px = (i: number, j: number): number => ox + (i - j) * a;
  const py = (i: number, j: number, z: number): number => oy + (i + j) * b - z * c;

  const light = t.Light;
  const paper = light === "Morning" ? "#efe8d8" : light === "Evening" ? "#eadfd0" : light === "Noon" ? "#f2efe6" : "#1b2a44";
  const gridc = night ? "#4a6a9a" : "#c9b9a0";
  const sun = light === "Morning" ? "#e9b44c" : light === "Evening" ? "#d9643a" : light === "Noon" ? "#f2d27a" : "#e8e4d0";
  const base = night ? "#2c3e60" : "#cdbfa5";
  const ink = night ? "#060c18" : "#4a3b2e";
  const winc = night ? "#0d1424" : "#3a3430";

  // Face tones per material colour: top, left, right.
  const cols = MATERIAL_COLOURS[material]!;
  const tops: string[] = [];
  const lefts: string[] = [];
  const rights: string[] = [];
  for (let k = 0; k < cols.length; k++) {
    let col = cols[k]!;
    if (night) col = shade(col, -95);
    if (light === "Morning") {
      tops.push(shade(col, 40));
      lefts.push(col);
      rights.push(shade(col, -55));
    } else if (light === "Evening") {
      tops.push(shade(col, 40));
      lefts.push(shade(col, -55));
      rights.push(col);
    } else {
      tops.push(shade(col, 55));
      lefts.push(shade(col, -25));
      rights.push(shade(col, -45));
    }
  }

  const o: string[] = [];
  const w = (s: string) => o.push(s);
  w(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${W}" width="${W}" height="${W}"><defs>`);
  w(`<pattern id="g" x="${ox}" y="${oy}" width="${2 * a}" height="${a}" patternUnits="userSpaceOnUse">`);
  w(`<path d="M0 0L${2 * a} ${a}M0 ${a}L${2 * a} 0" stroke="${gridc}"/></pattern>`);

  // Openings, in the tile of one bay x one storey (v grows downward from the storey's top).
  const ww = Math.max(3, idiv(a, 8));
  const wy = idiv(a * 3, 10);
  const wh = openings === "Windows" ? idiv(a * 45, 100) : idiv(a, 2);
  const opening = (u: number, v: number, k: number): string => {
    if (openings === "Windows") {
      const x = u + (k === 0 ? idiv(a, 3) : idiv(2 * a, 3)) - idiv(ww, 2);
      return `M${x} ${v + wy}h${ww}v${wh}h${-ww}z`;
    }
    const q = idiv(a, 2);
    return `M${u + idiv(a, 4)} ${v + wy}h${q}v${wh}h${-q}z`;
  };
  if (openings !== "Blind") {
    let tile = "";
    for (let k = 0; k < slots; k++) tile += opening(0, 0, k);
    for (let k = 0; k < cols.length; k++) {
      if (!toneUsed[k]) continue;
      for (const [id, skew, fill] of [["l", ".5", lefts[k]!], ["r", "-.5", rights[k]!]] as const) {
        w(`<pattern id="${id}${k}" width="${a}" height="${a}" patternUnits="userSpaceOnUse" patternTransform="matrix(1 ${skew} 0 1 ${ox} ${oy})">`);
        w(`<rect width="${a}" height="${a}" fill="${fill}"/><path d="${tile}" fill="${winc}"/></pattern>`);
      }
    }
    if (night) {
      let litd = "";
      for (let by = 0; by < 4; by++) {
        for (let bx = 0; bx < 3; bx++) {
          for (let k = 0; k < slots; k++) {
            if (lit[(by * 3 + bx) * slots + k]) litd += opening(bx * a, by * a, k);
          }
        }
      }
      if (litd === "") litd = opening(0, 0, 0);
      for (const [id, skew] of [["nl", ".5"], ["nr", "-.5"]] as const) {
        w(`<pattern id="${id}" width="${3 * a}" height="${4 * a}" patternUnits="userSpaceOnUse" patternTransform="matrix(1 ${skew} 0 1 ${ox} ${oy})">`);
        w(`<path d="${litd}" fill="#f2c35a"/></pattern>`);
      }
    }
  }
  w(`</defs><rect width="${W}" height="${W}" fill="${paper}"/><rect width="${W}" height="${W}" fill="url(#g)" opacity=".7"/>`);
  w(`<circle cx="${light === "Morning" ? 180 : 820}" cy="${sunY}" r="${sunR}" fill="${sun}" opacity=".9"/>`);

  // Plinth, half a storey thick.
  const na = n * a;
  const nb = n * b;
  const hc = idiv(c, 2);
  w(`<path d="M${px(0, n)} ${py(0, n, 0)}l${na} ${nb}v${hc}l${-na} ${-nb}z" fill="${shade(base, -30)}"/>`);
  w(`<path d="M${px(n, 0)} ${py(n, 0, 0)}l${-na} ${nb}v${hc}l${na} ${-nb}z" fill="${shade(base, -55)}"/>`);
  w(`<path d="M${px(0, 0)} ${py(0, 0, 0)}l${na} ${nb}${-na} ${nb}${-na} ${-nb}z" fill="${base}"/>`);

  const rhomb = (x: number, y: number): string => `M${x} ${y}l${a} ${b}${-a} ${b}${-a} ${-b}z`;
  const leftFace = (i: number, j: number): string => {
    const h = hts[i]![j]!;
    const hl = j + 1 < n ? hts[i]![j + 1]! : 0;
    return `M${px(i, j + 1)} ${py(i, j + 1, hl)}l${a} ${b}v${-(h - hl) * c}l${-a} ${-b}z`;
  };
  const rightFace = (i: number, j: number): string => {
    const h = hts[i]![j]!;
    const hr = i + 1 < n ? hts[i + 1]![j]! : 0;
    return `M${px(i + 1, j)} ${py(i + 1, j, hr)}l${-a} ${b}v${-(h - hr) * c}l${a} ${-b}z`;
  };
  const hasLeft = (i: number, j: number): boolean => hts[i]![j]! > (j + 1 < n ? hts[i]![j + 1]! : 0);
  const hasRight = (i: number, j: number): boolean => hts[i]![j]! > (i + 1 < n ? hts[i + 1]![j]! : 0);

  w(`<g stroke="${ink}" stroke-opacity=".55">`);
  // Back to front: columns on one diagonal (i + j = s) never overlap, so each
  // diagonal is drawn as a few merged paths, one per fill.
  for (let s = 0; s <= 2 * n - 2; s++) {
    const i0 = Math.max(0, s - n + 1);
    const i1 = Math.min(s, n - 1);
    let wd = "";
    let rip = "";
    for (let i = i0; i <= i1; i++) {
      const j = s - i;
      if (!water[i]![j]) continue;
      wd += rhomb(px(i, j), py(i, j, 0));
      const x = px(i, j + 1);
      const y = py(i, j + 1, 0);
      rip += `M${x + idiv(a, 2)} ${y - idiv(b, 4)}l${idiv(a, 2)} ${idiv(b, 4)}`;
      rip += `M${x + idiv(a, 2) + idiv(a, 3)} ${y - idiv(b, 2) - idiv(b, 4)}l${idiv(a, 2)} ${idiv(b, 4)}`;
    }
    if (wd !== "") {
      w(`<path d="${wd}" fill="${night ? "#20406a" : "#3d6f8f"}"/>`);
      w(`<path d="${rip}" stroke="#a9d0e0" stroke-width="2"/>`);
    }
    // faces: left then right, one path per tone in order of first appearance
    for (let side = 0; side < 2; side++) {
      for (let k = 0; k < 6; k++) {
        let d = "";
        for (let i = i0; i <= i1; i++) {
          const j = s - i;
          if (hts[i]![j]! === 0 || tone[i]![j] !== k) continue;
          if (side === 0 && hasLeft(i, j)) d += leftFace(i, j);
          if (side === 1 && hasRight(i, j)) d += rightFace(i, j);
        }
        if (d === "") continue;
        const fill = openings === "Blind" ? (side === 0 ? lefts[k]! : rights[k]!) : `url(#${side === 0 ? "l" : "r"}${k})`;
        w(`<path d="${d}" fill="${fill}"/>`);
      }
    }
    for (let k = 0; k <= GARDEN_TONE; k++) {
      let d = "";
      for (let i = i0; i <= i1; i++) {
        const j = s - i;
        const h = hts[i]![j]!;
        if (h === 0) continue;
        const key = roof[i]![j] ? GARDEN_TONE : tone[i]![j]!;
        if (key === k) d += rhomb(px(i, j), py(i, j, h));
      }
      if (d !== "") w(`<path d="${d}" fill="${k === GARDEN_TONE ? "#7a9a5a" : tops[k]!}"/>`);
    }
    if (night && openings !== "Blind") {
      for (let side = 0; side < 2; side++) {
        let d = "";
        for (let i = i0; i <= i1; i++) {
          const j = s - i;
          if (side === 0 && hasLeft(i, j)) d += leftFace(i, j);
          if (side === 1 && hasRight(i, j)) d += rightFace(i, j);
        }
        if (d !== "") w(`<path d="${d}" fill="url(#${side === 0 ? "nl" : "nr"})" stroke="none"/>`);
      }
    }
    for (let i = i0; i <= i1; i++) {
      const j = s - i;
      if (!tree[i]![j]) continue;
      w(`<ellipse cx="${px(i, j)}" cy="${py(i, j, hts[i]![j]!) + b - c}" rx="${idiv(a, 6)}" ry="${c}" fill="#2f4a2a"/>`);
    }
    let sd = "";
    for (let i = i0; i <= i1; i++) {
      const j = s - i;
      const sc = scaf[i]![j]!;
      if (sc === 0) continue;
      const z0 = hts[i]![j]!;
      const z1 = z0 + sc;
      const corners: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      for (const [ci, cj] of corners) sd += `M${px(ci, cj)} ${py(ci, cj, z0)}v${-sc * c}`;
      for (let z = z0 + 1; z <= z1; z++) sd += rhomb(px(i, j), py(i, j, z));
      sd += `M${px(i, j + 1)} ${py(i, j + 1, z0)}l${a} ${b - sc * c}`;
    }
    if (sd !== "") w(`<path d="${sd}" fill="none" stroke="#b0442c" stroke-width="2" stroke-opacity=".9"/>`);
  }
  w(`</g></svg>`);
  return o.join("");
}
