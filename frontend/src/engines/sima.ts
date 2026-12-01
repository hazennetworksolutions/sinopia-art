/**
 * LOCAL PREVIEW ONLY — a TypeScript port of the Sima engine
 * (realms/p/<ns>/sinopia/art/sima/v1, sima.gno).
 *
 * Sima is an on-chain PFP in the language of a risograph print: every bust is
 * printed in three drum inks (two colours and a skin ink) plus a key ink,
 * each plate slightly misregistered. Overprint is emulated with explicit
 * colour layers (the product of the inks, clipped to the overlap), so no
 * `mix-blend-mode` is needed and wallets that ignore blending still show the
 * right colours.
 *
 * Byte-identical with the Gno engine: the RNG is uint64 (BigInt), every other
 * value is a small integer and `div` is Go's truncating division. Golden
 * vectors in sima.test.ts are asserted by sima_test.gno as well.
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

/** Ink sets: name, weight, then A (accent drum), B (second drum), C (skin drum), K (key), P (paper). */
const INK_SETS: readonly (readonly [string, number, string, string, string, string, string])[] = [
  ["Pink & Blue", 14, "#ff48b0", "#0078bf", "#ffe14a", "#23202e", "#f4ede0"],
  ["Tangerine & Teal", 12, "#ff6c2f", "#00838a", "#ffc2dc", "#1f2433", "#f4ede0"],
  ["Red & Federal Blue", 11, "#f15060", "#3d5588", "#f2d3a8", "#23202e", "#f7f3ea"],
  ["Green & Violet", 10, "#00a95c", "#765ba7", "#ffb994", "#2b2420", "#f4ede0"],
  ["Sunflower & Blue", 10, "#ffb511", "#3255a4", "#b8e3b2", "#1f2433", "#f7f3ea"],
  ["Aqua & Burgundy", 9, "#5ec8e5", "#914e72", "#ffe14a", "#2b2420", "#f4ede0"],
  ["Pink & Green", 8, "#ff48b0", "#00a95c", "#a6d6f0", "#23202e", "#f7f3ea"],
  ["Orange & Violet", 8, "#ff6c2f", "#765ba7", "#a6d6f0", "#1f2433", "#f4ede0"],
  ["Kraft Press", 6, "#f15060", "#00838a", "#f7e3b5", "#2b2420", "#d9c09a"],
  ["Blue on Blush", 5, "#0078bf", "#765ba7", "#ffe14a", "#23202e", "#f7d6d3"],
  ["Blueprint", 4, "#5ec8e5", "#3255a4", "#d8ecf5", "#1f2433", "#f7f3ea"],
  ["Sinopia Earth", 3, "#b5432c", "#2e4a3a", "#f1d2b0", "#2a1712", "#efe4cc"],
];
const INKS: readonly Option[] = INK_SETS.map((s) => [s[0], s[1]] as const);

const BACKDROPS: readonly Option[] = [
  ["Sun", 24], ["Arch", 18], ["Stripes", 16], ["Halftone", 16], ["Twin Circles", 12], ["Plain", 14],
];
const BG_SUN = 0, BG_ARCH = 1, BG_STRIPES = 2, BG_HALFTONE = 3, BG_TWIN = 4; // 5: Plain (no backdrop ink)

const HEADS: readonly Option[] = [["Egg", 30], ["Bean", 22], ["Block", 18], ["Long", 16], ["Round", 14]];
const H_BEAN = 1, H_BLOCK = 2, H_LONG = 3, H_ROUND = 4;

const HAIRS: readonly Option[] = [
  ["Bangs", 16], ["Bun", 14], ["Cloud", 13], ["Bob", 14], ["Quiff", 12], ["Braid", 11], ["Long Wave", 11], ["Buzz", 9],
];
const HR_BANGS = 0, HR_BUN = 1, HR_CLOUD = 2, HR_BOB = 3, HR_QUIFF = 4, HR_BRAID = 5, HR_WAVE = 6, HR_BUZZ = 7;

/** Expressions: name, weight, then eyes and mouth. */
const EXPRESSION_SET: readonly (readonly [string, number, number, number])[] = [
  ["Calm", 14, 0, 0],
  ["Content", 12, 3, 1],
  ["Bright", 12, 1, 1],
  ["Dreamy", 10, 2, 5],
  ["Pensive", 10, 1, 0],
  ["Drowsy", 8, 2, 2],
  ["Whistling", 8, 0, 3],
  ["Sly", 8, 1, 4],
  ["Surprised", 7, 4, 2],
  ["Cheeky", 6, 5, 4],
  ["Serene", 5, 3, 5],
];
const EXPRESSIONS: readonly Option[] = EXPRESSION_SET.map((e) => [e[0], e[1]] as const);
const EY_DOT = 0, EY_ALMOND = 1, EY_SLEEPY = 2, EY_CLOSED = 3, EY_ROUND = 4, EY_WINK = 5;
const MO_FLAT = 0, MO_SMILE = 1, MO_O = 2, MO_WHISTLE = 3, MO_GRIN = 4; // 5: Lips (an A-ink shape)
const X_SURPRISED = 8;

const OUTFITS: readonly Option[] = [
  ["Turtleneck", 20], ["Shirt Collar", 18], ["Kaftan", 16], ["Jacket", 18], ["Overalls", 14], ["Scarf", 14],
];
const O_TURTLE = 0, O_SHIRT = 1, O_KAFTAN = 2, O_JACKET = 3, O_OVERALLS = 4; // 5: Scarf

const ACCESSORIES: readonly Option[] = [
  ["None", 30], ["Hoop Earring", 12], ["Ear Flower", 10], ["Pencil", 7], ["Evil-Eye Pin", 8], ["Star Pin", 5],
  ["Beret", 8], ["Cap", 7], ["Flower Crown", 5], ["Headphones", 4], ["Bandana", 4], ["Shoulder Bird", 3],
];
const AC_HOOP = 1, AC_EARFLOWER = 2, AC_PENCIL = 3, AC_EVILEYE = 4, AC_STAR = 5, AC_BERET = 6, AC_CAP = 7,
  AC_CROWN = 8, AC_PHONES = 9, AC_BANDANA = 10, AC_BIRD = 11;

const PRINTS: readonly Option[] = [
  ["Clean", 70], ["Shifted Plate", 9], ["Double Key", 9], ["Ink Blot", 6], ["Starved Ink", 4], ["Ghost", 2],
];
const PR_SHIFTED = 1, PR_DOUBLE = 2, PR_BLOT = 3, PR_STARVED = 4, PR_GHOST = 5;

const NOSES: readonly Option[] = [["Straight", 34], ["Hooked", 26], ["Upturned", 22], ["Button", 18]];

export const SIMA_TRAIT_TYPES = ["Inks", "Backdrop", "Head", "Hair", "Expression", "Outfit", "Accessory", "Print"] as const;
export type SimaTraitType = (typeof SIMA_TRAIT_TYPES)[number];

/** sima.gno ParamsSchema, byte for byte. */
export const SIMA_PARAMS_SCHEMA =
  `{"type":"object","properties":{` +
  `"inks":{"type":"string","title":"Ink set","enum":["Seeded","Pink & Blue","Tangerine & Teal",` +
  `"Red & Federal Blue","Green & Violet","Sunflower & Blue","Aqua & Burgundy","Pink & Green","Orange & Violet",` +
  `"Kraft Press","Blue on Blush","Blueprint","Sinopia Earth"],"default":"Seeded"}}}`;

/** Canonical form of the defaults; renders exactly like "". */
export const SIMA_DEFAULT_PARAMS = `{"inks":"Seeded"}`;

export interface SimaConfig {
  inks: number; // -1: seeded, else an index into the ink sets
}

/** sima.gno ParseParams: "" or the canonical JSON Studio sends, nothing else. */
export function parseSimaParams(params: string): SimaConfig | null {
  if (params === "") return { inks: -1 };
  const m = /^\{"inks":"([^"]*)"\}$/.exec(params);
  if (!m) return null;
  if (m[1] === "Seeded") return { inks: -1 };
  const i = INKS.findIndex((o) => o[0] === m[1]);
  return i < 0 ? null : { inks: i };
}

export function validateSimaParams(params: string): boolean {
  return parseSimaParams(params) !== null;
}

function config(params: string): SimaConfig {
  const cfg = parseSimaParams(params);
  if (!cfg) throw new Error(`sima: params must be "" or {"inks":<enum>} without spaces`);
  return cfg;
}

interface Draw {
  inks: number;
  backdrop: number;
  head: number;
  hair: number;
  expression: number;
  outfit: number;
  accessory: number;
  print: number;
}

function derive(seed: string, cfg: SimaConfig): Draw {
  const r = new Rng(seed + "|traits");
  // Draw order is part of the contract: changing it changes every token.
  const d: Draw = {
    inks: pick(r, INKS),
    backdrop: pick(r, BACKDROPS),
    head: pick(r, HEADS),
    hair: pick(r, HAIRS),
    expression: pick(r, EXPRESSIONS),
    outfit: pick(r, OUTFITS),
    accessory: pick(r, ACCESSORIES),
    print: pick(r, PRINTS),
  };
  // Params override after the draws, so the stream never shifts.
  if (cfg.inks >= 0) d.inks = cfg.inks;
  return d;
}

export type SimaTraits = Record<SimaTraitType, string>;

export function simaTraits(seed: string, params = ""): SimaTraits {
  const d = derive(seed, config(params));
  return {
    Inks: INKS[d.inks]![0],
    Backdrop: BACKDROPS[d.backdrop]![0],
    Head: HEADS[d.head]![0],
    Hair: HAIRS[d.hair]![0],
    Expression: EXPRESSIONS[d.expression]![0],
    Outfit: OUTFITS[d.outfit]![0],
    Accessory: ACCESSORIES[d.accessory]![0],
    Print: PRINTS[d.print]![0],
  };
}

/** "Inks=…;Backdrop=…;…;Print=…" in manifest order (the golden-vector form). */
export function simaTraitString(seed: string, params = ""): string {
  const t = simaTraits(seed, params);
  return SIMA_TRAIT_TYPES.map((k) => `${k}=${t[k]}`).join(";");
}

// --- integer helpers (Go semantics) -----------------------------------------

const div = (a: number, b: number) => Math.trunc(a / b);
/** v * p / 100, truncated (v, p >= 0 in every call). */
const pc = (v: number, p: number) => div(v * p, 100);

/** Quarter-wave sine table, Q10 (sin(i*pi/128)*1024 for i = 0..64). */
const QSIN = [
  0, 25, 50, 75, 100, 125, 150, 175, 200, 224, 249, 273, 297, 321, 345, 369, 392, 415, 438, 460, 483, 505, 526, 548,
  569, 590, 610, 630, 650, 669, 688, 706, 724, 742, 759, 775, 792, 807, 822, 837, 851, 865, 878, 891, 903, 915, 926,
  936, 946, 955, 964, 972, 980, 987, 993, 999, 1004, 1009, 1013, 1016, 1019, 1021, 1023, 1024, 1024,
];
/** sin of a in 256 steps per turn, Q10; a >= 0. */
function sn(a: number): number {
  const q = a % 256;
  if (q <= 64) return QSIN[q]!;
  if (q <= 128) return QSIN[128 - q]!;
  if (q <= 192) return -QSIN[q - 128]!;
  return -QSIN[256 - q]!;
}
const cs = (a: number) => sn(a + 64);

const HEX = "0123456789abcdef";
/** Overprint of two inks: the channel-wise product, rounded. */
function mul(a: string, b: string): string {
  let out = "#";
  for (let i = 1; i < 7; i += 2) {
    const v = div(parseInt(a.slice(i, i + 2), 16) * parseInt(b.slice(i, i + 2), 16) + 127, 255);
    out += HEX[v >> 4]! + HEX[v & 15]!;
  }
  return out;
}

const tr = (x: number, y: number) => `translate(${x} ${y})`;

// --- rendering -----------------------------------------------------------------

export function simaSvg(seed: string, params = ""): string {
  const t = derive(seed, config(params));
  const R = new Rng(seed + "|art"); // separate stream: trait draws never shift the art
  const ink = INK_SETS[t.inks]!;
  const A = ink[2], B = ink[3], C = ink[4], K = ink[5], P = ink[6];
  const AB = mul(A, B), AC = mul(A, C), BC = mul(B, C), ABC = mul(AB, C);
  const eyes = EXPRESSION_SET[t.expression]![2], mouth = EXPRESSION_SET[t.expression]![3];

  // Plate offsets (misregistration).
  const oAx = R.between(-5, 5), oAy = R.between(-5, 5);
  let oBx = R.between(-5, 5), oBy = R.between(-5, 5);
  const oCx = R.between(-5, 5), oCy = R.between(-5, 5);
  const oKx = R.between(-2, 2), oKy = R.between(-2, 2);
  if (t.print === PR_SHIFTED) {
    oBx = R.between(12, 18);
    oBy = R.between(6, 12);
    if (R.intn(2) === 1) oBx = -oBx;
    if (R.intn(2) === 1) oBy = -oBy;
  }
  const left = R.intn(2) === 1;

  // Geometry (a bust in three-quarter view, facing right before mirroring).
  const cx = 290 + R.between(-12, 12), cy = 252 + R.between(-10, 10);
  let rx = R.between(98, 114), ry = R.between(124, 140), fwd = R.between(18, 34), kap = 56;
  if (t.head === H_BEAN) { fwd += 18; rx += 6; }
  if (t.head === H_BLOCK) kap = 78;
  if (t.head === H_LONG) { ry += 24; rx -= 12; }
  if (t.head === H_ROUND) ry = rx + 6;
  const sw = R.between(150, 190);
  const inkSeed = R.between(1, 900), paperSeed = R.between(1, 900);

  const tY = cy - ry, fry = cy + pc(ry, 8), chy = cy + ry;
  const k1 = pc(rx, kap), k2 = pc(ry, kap), k3 = div(ry * kap * 70, 10000), k4 = div(rx * kap * 60, 10000),
    k5 = div(rx * kap * 130, 10000);
  const headD = `M${cx} ${tY}C${cx + k1} ${tY} ${cx + rx} ${fry - k2} ${cx + rx} ${fry}` +
    `C${cx + rx} ${fry + k3} ${cx + fwd + k4} ${chy} ${cx + fwd} ${chy}` +
    `C${cx + fwd - k5} ${chy} ${cx - rx} ${cy + k2} ${cx - rx} ${cy}` +
    `C${cx - rx} ${cy - k2} ${cx - k1} ${tY} ${cx} ${tY}z`;
  const neckD = `M${cx - 34} ${cy + pc(ry, 45)}L${cx - 40} 490L${cx + 46} 490L${cx + 38} ${cy + pc(ry, 55)}z`;
  const bodyD = `M${cx - sw - 70} 620C${cx - sw - 50} 520 ${cx - sw + 10} 478 ${cx - 10} 470` +
    `C${cx + sw - 10} 474 ${cx + sw + 50} 520 ${cx + sw + 70} 620z`;
  const earX = cx - pc(rx, 55);
  const fx = cx + pc(rx, 36), ey = cy - 4;
  const neckTop = cy + ry - 40;

  let defs = "";
  let aEls = "";
  const aIds: string[] = [];
  let bEls = "";
  let tex = ""; // textures drawn after the overprint passes (page coordinates)
  let texSkin = ""; // textures on the skin (C plate coordinates, clipped to the skin)
  let key = "", keyF = "";
  const addA = (tag: string, attrs: string) => {
    const id = "a" + aIds.length;
    aIds.push(id);
    aEls += `<${tag} id="${id}" ${attrs}/>`;
  };
  const addB = (tag: string, attrs: string) => {
    bEls += `<${tag} ${attrs}/>`;
  };
  const dot = (id: string, ink: string, s: number, rad: string, rot: number) =>
    `<pattern id="${id}" width="${s}" height="${s}" patternUnits="userSpaceOnUse" patternTransform="rotate(${rot})">` +
    `<circle cx="${div(s, 2)}" cy="${div(s, 2)}" r="${rad}" fill="${ink}"/></pattern>`;

  // --- backdrop (A drum; the twin circle adds a B disc) ---
  let bg = "";
  if (t.backdrop === BG_SUN) {
    const dx = R.between(-40, 60), dy = R.between(0, 40), rr = R.between(170, 210);
    bg = `<circle cx="${cx + dx + oAx}" cy="${cy - dy + oAy}" r="${rr}" fill="${A}"/>`;
  } else if (t.backdrop === BG_ARCH) {
    bg = `<path d="M${cx - 200 + oAx} 600V${cy - 20 + oAy}a200 200 0 0 1 400 0V600z" fill="${A}"/>`;
  } else if (t.backdrop === BG_STRIPES) {
    const rot = [30, -30, 60][R.intn(3)]!;
    defs += `<pattern id="sr" width="34" height="34" patternUnits="userSpaceOnUse" patternTransform="rotate(${rot})">` +
      `<rect width="15" height="34" fill="${A}"/></pattern>`;
    bg = `<rect width="600" height="600" fill="url(#sr)"/>`;
  } else if (t.backdrop === BG_HALFTONE) {
    defs += dot("hz", A, 14, "4.2", 30);
    bg = `<rect width="600" height="600" fill="url(#hz)"/>`;
  } else if (t.backdrop === BG_TWIN) {
    const ax = cx - 70 + oAx, ay = cy - 30 + oAy, bx = cx + 90 + oBx, by = cy + 10 + oBy;
    defs += `<clipPath id="ct"><circle cx="${ax}" cy="${ay}" r="170"/></clipPath>`;
    bg = `<circle cx="${ax}" cy="${ay}" r="170" fill="${A}"/><circle cx="${bx}" cy="${by}" r="170" fill="${B}"/>` +
      `<circle cx="${bx}" cy="${by}" r="170" fill="${AB}" clip-path="url(#ct)"/>`;
  }

  // --- outfit ---
  const bodyInA = t.outfit === O_KAFTAN || t.outfit === O_OVERALLS;
  if (bodyInA) {
    aIds.push("bd");
    aEls += `<path id="bd" d="${bodyD}"/>`;
  } else bEls += `<path id="bd" d="${bodyD}"/>`;
  switch (t.outfit) {
    case O_TURTLE:
      addB("path", `d="M${cx - 46} 492L${cx - 42} ${neckTop + 30}Q${cx + 4} ${neckTop + 40} ${cx + 46} ${neckTop + 30}L${cx + 52} 492z"`);
      key += `M${cx - 40} ${neckTop + 48}q44 10 88 0M${cx - 41} ${neckTop + 62}q45 10 90 0`;
      break;
    case O_SHIRT:
      addA("path", `d="M${cx - 44} 478l40 40 6-46zM${cx + 52} 478l-40 40-6-46z"`);
      key += `M${cx + 3} 520v90`;
      for (let y = 535; y < 600; y += 26) key += `M${cx + 3} ${y}h.1`;
      break;
    case O_KAFTAN:
      defs += `<pattern id="kf" width="22" height="22" patternUnits="userSpaceOnUse">` +
        `<path d="M3 0v22M14 0l4 5-4 6 4 5-4 6" stroke="${AB}" stroke-width="3" fill="none"/></pattern>`;
      tex += `<use href="#bd" transform="${tr(oBx, oBy)}" fill="url(#kf)"/>`;
      key += `M${cx - 40} 478L${cx + 4} 560L${cx + 46} 478`;
      break;
    case O_JACKET:
      addA("path", `d="M${cx - 30} 480L${cx + 4} 600L${cx + 40} 480z"`);
      key += `M${cx - 44} 478L${cx - 60} 530L${cx - 30} 540L${cx + 2} 600M${cx + 50} 478L${cx + 66} 530L${cx + 38} 540L${cx + 6} 600`;
      break;
    case O_OVERALLS:
      addB("path", `d="M${cx - 80} 600V545h170V600zM${cx - 76} 548l-30-70h22l30 70zM${cx + 86} 548l30-70h-22l-30 70z"`);
      key += `M${cx - 60} 560h.1M${cx + 70} 560h.1`;
      break;
    default: // O_SCARF
      addA("path", `d="M${cx - 64} ${neckTop + 20}Q${cx + 4} ${neckTop + 70} ${cx + 74} ${neckTop + 20}L${cx + 80} ${neckTop + 60}` +
        `Q${cx + 4} ${neckTop + 110} ${cx - 70} ${neckTop + 60}zM${cx + 30} ${neckTop + 70}l-10 90h34l6-90z"`);
      for (let k = 0; k < 4; k++) key += `M${cx + 22 + 10 * k} ${neckTop + 160}v14`;
  }

  // --- hair (B drum) ---
  const cap = (low: number) =>
    `M${cx - rx - 6} ${cy + low}C${cx - rx - 10} ${tY - 40} ${cx + pc(rx, 70)} ${tY - 46} ${cx + rx + 8} ${cy - pc(ry, 35)}` +
    `Q${cx + pc(rx, 40)} ${cy - pc(ry, 55)} ${cx - pc(rx, 20)} ${cy - pc(ry, 45)}` +
    `Q${cx - pc(rx, 45)} ${cy - 10} ${cx - pc(rx, 50)} ${cy + low}z`;
  if (t.hair === HR_WAVE) {
    addB("path", `d="M${cx - rx - 20} ${cy - 40}Q${cx - rx - 50} ${cy + 160} ${cx - rx - 10} 540Q${cx - 40} 560 ${cx - pc(rx, 25)} ${cy + ry - 10}L${cx - pc(rx, 35)} ${cy - 30}z"`);
  }
  if (t.hair === HR_BRAID) {
    let d = "";
    for (let k = 0; k < 5; k++) d += `M${cx - rx - 10 - 6 * k} ${cy + 40 + 36 * k}a16 20 0 1 0 32 0a16 20 0 1 0-32 0z`;
    addB("path", `d="${d}"`);
  }
  if (t.hair === HR_BANGS || t.hair === HR_BUN || t.hair === HR_BRAID || t.hair === HR_WAVE) {
    addB("path", `d="${cap(t.hair === HR_BANGS ? 0 : 30)}"`);
  }
  if (t.hair === HR_BANGS) {
    let d = `M${cx - pc(rx, 20)} ${cy - pc(ry, 45)}`;
    for (let k = 0; k < 6; k++) d += k % 2 === 1 ? "l16-14" : "l16 22";
    addB("path", `d="${d}L${cx + pc(rx, 70)} ${cy - pc(ry, 70)}z"`);
  }
  if (t.hair === HR_BUN) addB("circle", `cx="${cx - pc(rx, 35)}" cy="${tY - 18}" r="${R.between(40, 52)}"`);
  if (t.hair === HR_CLOUD) {
    let d = "";
    for (let k = 0; k < 11; k++) {
      const a = 96 + 9 * k, rr = R.between(34, 46);
      const x = cx + div((rx + 6) * cs(a), 1024) - 10, y = cy + div((ry + 4) * sn(a), 1024) - 6;
      d += `M${x - rr} ${y}a${rr} ${rr} 0 1 0 ${2 * rr} 0a${rr} ${rr} 0 1 0-${2 * rr} 0z`;
    }
    addB("path", `d="${d}"`);
  }
  if (t.hair === HR_BOB) {
    addB("path", `d="M${cx - rx - 14} ${cy + pc(ry, 55)}V${cy - 20}C${cx - rx - 14} ${tY - 50} ${cx + rx + 10} ${tY - 50} ${cx + rx + 12} ${cy - pc(ry, 25)}` +
      `H${cx - pc(rx, 30)}V${cy + pc(ry, 55)}z"`);
  }
  if (t.hair === HR_QUIFF) {
    addB("path", `d="M${cx - rx - 4} ${cy + 10}C${cx - rx - 20} ${tY - 30} ${cx} ${tY - 110} ${cx + rx + 40} ${tY - 70}` +
      `Q${cx + pc(rx, 30)} ${tY - 50} ${cx + pc(rx, 90)} ${cy - pc(ry, 45)}Q${cx} ${cy - pc(ry, 60)} ${cx - pc(rx, 45)} ${cy + 10}z"`);
  }
  if (t.hair === HR_BUZZ) {
    texSkin += `<path d="${cap(-20)}" transform="${tr(oBx - oCx, oBy - oCy)}" fill="url(#hb)"/>`;
  }

  // --- accessory ---
  const acc = t.accessory;
  if (acc === AC_BERET) {
    addB("path", `d="M${cx - rx - 20} ${tY + 40}Q${cx - 40} ${tY - 70} ${cx + rx + 30} ${tY + 20}Q${cx} ${tY + 30} ${cx - rx - 20} ${tY + 40}z"`);
    addB("circle", `cx="${cx - 10}" cy="${tY - 28}" r="7"`);
  }
  if (acc === AC_CAP) {
    addB("path", `d="M${cx - rx - 8} ${tY + 60}C${cx - rx} ${tY - 40} ${cx + rx} ${tY - 40} ${cx + rx + 6} ${tY + 44}` +
      `Q${cx + rx + 80} ${tY + 40} ${cx + rx + 70} ${tY + 62}Q${cx} ${tY + 40} ${cx - rx - 8} ${tY + 60}z"`);
  }
  if (acc === AC_CROWN) {
    for (let k = 0; k < 6; k++) {
      const a = 150 + 16 * k;
      const x = cx + div((rx - 6) * cs(a), 1024), y = cy + div((ry - 10) * sn(a), 1024) - 6;
      addA("circle", `cx="${x}" cy="${y}" r="15"`);
      key += `M${x} ${y}h.1`;
    }
  }
  if (acc === AC_PHONES) {
    const l = cx - pc(rx, 60), rr = cx + pc(rx, 30);
    addA("path", `d="M${l} ${cy + 8}C${cx - pc(rx, 70)} ${tY - 60} ${cx + pc(rx, 50)} ${tY - 60} ${rr} ${tY + 20}` +
      `L${rr - 11} ${tY + 23}C${cx + pc(rx, 50) - 8} ${tY - 46} ${cx - pc(rx, 70) + 12} ${tY - 46} ${l + 12} ${cy + 8}z"`);
    addA("rect", `x="${cx - pc(rx, 55) - 24}" y="${cy - 20}" width="44" height="62" rx="16"`);
  }
  if (acc === AC_BANDANA) {
    addA("path", `d="M${cx - rx - 6} ${cy - pc(ry, 30)}Q${cx} ${cy - pc(ry, 75)} ${cx + rx + 6} ${cy - pc(ry, 55)}l2 26` +
      `Q${cx} ${cy - pc(ry, 50)} ${cx - rx - 2} ${cy - pc(ry, 5)}zM${cx - rx - 4} ${cy - pc(ry, 20)}l-40 30 10 10z"`);
  }

  // --- skin (C drum) ---
  const skin = `<path id="nk" d="${neckD}"/><path id="hd" d="${headD}"/><ellipse id="ea" cx="${earX}" cy="${cy + 12}" rx="15" ry="24"/>`;

  // --- face (key drum) ---
  const nose = pick(R, NOSES);
  const nl = R.between(44, 60), nt = R.between(26, 40);
  const n0x = fx + 4, n0y = ey - 26, tipX = fx + nt, tipY = ey + nl, bX = fx + 8, bY = ey + nl + 12;
  if (nose === 0) key += `M${n0x} ${n0y}L${tipX} ${tipY}L${bX} ${bY}`;
  else if (nose === 1) key += `M${n0x} ${n0y}Q${tipX + 14} ${n0y + 20} ${tipX} ${tipY + 6}L${bX} ${bY}`;
  else if (nose === 2) key += `M${n0x} ${n0y}L${tipX - 6} ${tipY - 10}l12-4L${bX} ${bY}`;
  else key += `M${n0x} ${n0y}L${tipX - 10} ${tipY - 14}a14 14 0 1 1-2 26L${bX} ${bY}`;

  // near eye (s = 100) left of the nose, far eye (s = 80) beyond it
  const eye = (x: number, y: number, s: number, kind: number) => {
    const m = (v: number) => div(v * s, 100);
    if (kind === EY_DOT) keyF += `<circle cx="${x}" cy="${y}" r="${m(6)}"/>`;
    else if (kind === EY_ALMOND) {
      key += `M${x - m(14)} ${y}q${m(14)} ${-m(12)} ${m(28)} 0q${-m(14)} ${m(10)} ${-m(28)} 0`;
      keyF += `<circle cx="${x + 2}" cy="${y - 1}" r="${m(5)}"/>`;
    } else if (kind === EY_SLEEPY) {
      key += `M${x - m(14)} ${y - 2}h${m(28)}M${x - m(11)} ${y + 6}q${m(11)} 6 ${m(22)} 0`;
      keyF += `<path d="M${x - m(8)} ${y - 2}a${m(8)} 7 0 0 0 ${m(16)} 0z"/>`;
    } else if (kind === EY_CLOSED) {
      key += `M${x - m(13)} ${y}q${m(13)} ${m(12)} ${m(26)} 0M${x - m(8)} ${y + 6}l-4 6M${x} ${y + 8}v7M${x + m(8)} ${y + 6}l4 6`;
    } else if (kind === EY_ROUND) {
      key += `M${x - m(12)} ${y}a${m(12)} ${m(12)} 0 1 0 ${m(24)} 0a${m(12)} ${m(12)} 0 1 0 ${-m(24)} 0`;
      keyF += `<circle cx="${x + 3}" cy="${y}" r="${m(4)}"/>`;
    } else {
      key += `M${x - m(12)} ${y + 4}l${m(12)}-10l${m(12)} 10`; // wink
    }
  };
  const e1x = fx - 36, e1y = ey + 2, e2x = fx + 38, e2y = ey;
  eye(e1x, e1y, 100, eyes);
  eye(e2x, e2y, 80, eyes === EY_WINK ? EY_DOT : eyes);
  const bl = R.between(-8, 8);
  const lift = t.expression === X_SURPRISED ? 10 : 0;
  key += `M${e1x - 16} ${e1y - 24 + bl - lift}l30 ${-bl - 4}M${e2x - 10} ${e2y - 22 - div(bl, 2) - lift}l20 ${div(bl, 2)}`;
  const mx = fx + 12, my = ey + nl + 40;
  if (mouth === MO_FLAT) key += `M${mx - 14} ${my}h30`;
  else if (mouth === MO_SMILE) key += `M${mx - 18} ${my - 4}q18 16 36-2`;
  else if (mouth === MO_O) key += `M${mx - 6} ${my}a7 9 0 1 0 14 0a7 9 0 1 0-14 0`;
  else if (mouth === MO_WHISTLE) {
    keyF += `<circle cx="${mx + 4}" cy="${my}" r="6"/>`;
    key += `M${mx + 26} ${my - 12}l10-8M${mx + 30} ${my}h12`;
  } else if (mouth === MO_GRIN) key += `M${mx - 22} ${my - 6}q22 26 44 0zM${mx - 18} ${my}h36`;
  else addA("path", `d="M${mx - 18} ${my}q9-12 18-4q9-8 18 4q-18 16-36 0z"`);
  key += `M${earX - 4} ${cy + 2}q10 8 2 22`;

  // --- small accessories ---
  if (acc === AC_HOOP) key += `M${earX - 9} ${cy + 40}a10 12 0 1 0 20 0a10 12 0 1 0-20 0`;
  if (acc === AC_EARFLOWER) {
    const x = cx - pc(rx, 62), y = cy - 22;
    for (let k = 0; k < 5; k++) addA("circle", `cx="${x + div(15 * cs(51 * k), 1024)}" cy="${y + div(15 * sn(51 * k), 1024)}" r="11"`);
    keyF += `<circle cx="${x}" cy="${y}" r="5"/>`;
  }
  if (acc === AC_PENCIL) {
    const x = cx - rx - 30, y = cy + 4;
    addA("path", `d="M${x} ${y}l95-31 5 14-95 31z"`);
    key += `M${x + 95} ${y - 31}l16 5-11 9`;
  }
  if (acc === AC_EVILEYE) {
    const x = cx - 80;
    addA("circle", `cx="${x}" cy="548" r="18"`);
    tex += `<circle cx="${x + oAx}" cy="${548 + oAy}" r="10" fill="${P}"/>`;
    keyF += `<circle cx="${x}" cy="548" r="5"/>`;
    key += `M${x - 18} 548a18 18 0 1 0 36 0a18 18 0 1 0-36 0`;
  }
  if (acc === AC_STAR) {
    const x = cx + 90;
    addA("path", `d="M${x} 532l6 13 14 2-10 10 2 14-12-7-12 7 2-14-10-10 14-2z"`);
  }
  if (acc === AC_BIRD) {
    const x = cx + sw - 30;
    addA("ellipse", `cx="${x}" cy="482" rx="26" ry="18"`);
    addA("circle", `cx="${x + 22}" cy="466" r="12"`);
    key += `M${x - 22} 478q20-18 36 2M${x + 32} 464l10 3-10 4`;
    keyF += `<circle cx="${x + 24}" cy="463" r="2.5"/>`;
  }

  // --- misprints ---
  if (t.print === PR_BLOT) {
    const x = R.between(80, 520), y = R.between(80, 520);
    addB("path", `d="M${x} ${y}q36-52 68-8q44 8 12 52q-12 40-56 20q-52 4-24-64z"`);
    addB("circle", `cx="${x + 96}" cy="${y - 18}" r="8"`);
    addB("circle", `cx="${x - 26}" cy="${y + 70}" r="5"`);
  }

  // --- shading (halftone dots, pre-multiplied with the skin ink they sit on) ---
  defs += dot("hb", BC, 7, "2.1", 45) + dot("ha", AC, 9, "2.7", 15);
  const shade =
    `<circle cx="${cx - pc(rx, 125) + oBx - oCx}" cy="${cy + 20 + oBy - oCy}" r="${pc(rx, 105)}" fill="url(#hb)"/>` +
    `<circle cx="${fx - 34 + oAx - oCx}" cy="${ey + 46 + oAy - oCy}" r="24" fill="url(#ha)"/>`;
  // the head's cast shadow on the neck: the head moved down, clipped to the neck and outside the head
  const neckShade = `<use href="#hd" transform="${tr(oBx - oCx + 6, oBy - oCy + 28)}" fill="url(#hb)"/>`;

  // --- assemble ---
  const fa = "url(#ik)", fb = t.print === PR_STARVED ? "url(#is)" : "url(#ik)";
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><defs>` + defs +
    `<clipPath id="cc"><use href="#nk"/><use href="#hd"/><use href="#ea"/></clipPath>` +
    `<clipPath id="cn"><use href="#nk"/></clipPath><clipPath id="co"><path clip-rule="evenodd" d="M-50-50h700v700h-700z${headD}"/></clipPath>` +
    `<clipPath id="ca">` +
    aIds.map((id) => `<use href="#${id}"/>`).join("") + `</clipPath>` +
    `<g id="rm" fill="none" stroke-width="2"><circle cx="560" cy="40" r="10"/><path d="M542 40h36M560 22v36"/></g>` +
    `<filter id="ik" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="1.1" ` +
    `numOctaves="1" seed="${inkSeed}" result="n"/><feColorMatrix in="n" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -14 11.4" ` +
    `result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter>`;
  if (t.print === PR_STARVED) {
    out += `<filter id="is" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".9" ` +
      `numOctaves="2" seed="${inkSeed}" result="n"/><feColorMatrix in="n" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -9 5.6" ` +
      `result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter>`;
  }
  out += `<filter id="pp" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".6" ` +
    `numOctaves="2" seed="${paperSeed}"/><feColorMatrix values="0 0 0 0 .4 0 0 0 0 .32 0 0 0 0 .22 0 0 0 -1.5 .8"/></filter>` +
    `</defs><rect width="600" height="600" fill="${P}"/>`;
  out += left ? `<g transform="matrix(-1 0 0 1 600 0)">` : "<g>";
  if (bg) {
    out += `<g filter="${fa}">${bg}</g>`;
    // knock-out: no backdrop ink under the figure (the A plate's own offset)
    out += `<g transform="${tr(oAx, oAy)}" fill="${P}"><use href="#C"/><use href="#A"/><use href="#B"/></g>`;
  }
  if (t.print === PR_GHOST) {
    const gx = R.between(50, 90) * (R.intn(2) === 1 ? -1 : 1), gy = R.between(-20, 20);
    out += `<g transform="${tr(oBx + gx, oBy + gy)}" fill="${B}" opacity=".22"><use href="#B"/></g>`;
  }
  // single plates
  out += `<g transform="${tr(oCx, oCy)}" fill="${C}" filter="${fa}"><g id="C">${skin}</g></g>`;
  out += `<g transform="${tr(oAx, oAy)}" fill="${A}" filter="${fa}"><g id="A">${aEls}</g></g>`;
  out += `<g transform="${tr(oBx, oBy)}" fill="${B}" filter="${fb}"><g id="B">${bEls}</g></g>`;
  // overprint: each overlap gets the product of its inks
  out += `<g transform="${tr(oCx, oCy)}" clip-path="url(#cc)">` +
    `<g transform="${tr(oAx - oCx, oAy - oCy)}" fill="${AC}" filter="${fa}"><use href="#A"/></g>` +
    `<g transform="${tr(oBx - oCx, oBy - oCy)}" fill="${BC}" filter="${fb}"><use href="#B"/></g></g>`;
  if (aIds.length > 0) {
    out += `<g transform="${tr(oAx, oAy)}" clip-path="url(#ca)">` +
      `<g transform="${tr(oBx - oAx, oBy - oAy)}" fill="${AB}" filter="${fb}"><use href="#B"/></g></g>` +
      `<g transform="${tr(oCx, oCy)}" clip-path="url(#cc)"><g transform="${tr(oAx - oCx, oAy - oCy)}" clip-path="url(#ca)">` +
      `<g transform="${tr(oBx - oAx, oBy - oAy)}" fill="${ABC}" filter="${fb}"><use href="#B"/></g></g></g>`;
  }
  // halftone shading and textures
  out += `<g transform="${tr(oCx, oCy)}" clip-path="url(#cc)" filter="${fb}">${shade}${texSkin}</g>` +
    `<g transform="${tr(oCx, oCy)}" clip-path="url(#cn)"><g clip-path="url(#co)" filter="${fb}">${neckShade}</g></g>`;
  if (tex) out += `<g filter="${fb}">${tex}</g>`;
  // key plate
  out += `<g id="K" transform="${tr(oKx, oKy)}"><path d="${key}" fill="none" stroke="${K}" stroke-width="4" ` +
    `stroke-linecap="round" stroke-linejoin="round"/><g fill="${K}">${keyF}</g></g>`;
  if (t.print === PR_DOUBLE) {
    out += `<use href="#K" transform="${tr(R.between(5, 9), R.between(-7, 7))}" opacity=".45"/>`;
  }
  // registration marks, one per plate
  out += `<use href="#rm" stroke="${C}" transform="${tr(oCx, oCy)}"/><use href="#rm" stroke="${A}" transform="${tr(oAx, oAy)}"/>` +
    `<use href="#rm" stroke="${B}" transform="${tr(oBx, oBy)}"/><use href="#rm" stroke="${K}" transform="${tr(oKx, oKy)}"/>`;
  out += `</g><rect width="600" height="600" filter="url(#pp)" opacity=".3"/></svg>`;
  return out;
}

export interface SimaTrait {
  trait_type: SimaTraitType;
  value: string;
}

export function simaTraitList(seed: string, params = ""): SimaTrait[] {
  const t = simaTraits(seed, params);
  return SIMA_TRAIT_TYPES.map((k) => ({ trait_type: k, value: t[k] }));
}

/** Same output as the chain: Render(Input{Seed, Params}) and Traits(...). */
export function render(seedHex: string, params = ""): { svg: string; traits: SimaTrait[] } {
  return { svg: simaSvg(seedHex, params), traits: simaTraitList(seedHex, params) };
}
