/**
 * LOCAL PREVIEW ONLY: a TypeScript twin of the Strata engine
 * (p/<ns>/sinopia/art/strata/v1). Same RNG stream, tables, draw order and
 * string building, so the output is byte-identical with the Gno engine;
 * strata.test.ts pins golden vectors produced by the Gno test suite.
 *
 * Integer rules that keep the two in step: every division truncates toward
 * zero (Go `/`, here `Math.trunc`), the sine table index uses a Euclidean
 * modulo, and all numbers stay far below 2^53. The RNG is uint64 (BigInt).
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
  n(k: number): number {
    return k <= 0 ? 0 : Number(this.next() % BigInt(k));
  }
  rr(a: number, b: number): number {
    return a + this.n(b - a + 1);
  }
}

const div = (a: number, b: number): number => Math.trunc(a / b);

interface Option {
  name: string;
  weight: number;
  score: number;
  lo: number;
  hi: number;
}

const o = (name: string, weight: number, score: number, lo = 0, hi = 0): Option => ({ name, weight, score, lo, hi });

const ERAS = [
  o("Sinopia Redbeds", 22, 0), o("Ochre Coast", 18, 0), o("Painted Desert", 16, 0), o("Chalk Cliff", 14, 1),
  o("Terra Verde", 12, 1), o("Basalt Coast", 12, 1), o("Lapis Vein", 6, 3),
];
const ERA_COLS: string[][] = [
  ["#8e3b25", "#b4573a", "#d08a5c", "#e8c4a0", "#6e2a1c", "#c9a27a"],
  ["#c8962e", "#e3c27a", "#a8692e", "#f0dfb8", "#7a4a22", "#d6a85a"],
  ["#b5523b", "#e0a07a", "#efd8b8", "#8c5a7a", "#c97a4a", "#6a3a4a"],
  ["#efeadf", "#d8d2c4", "#bfb6a3", "#f7f4ec", "#8e8676", "#e4ddce"],
  ["#6f7a55", "#9aa27a", "#c4c39a", "#4e573c", "#d9d3b0", "#8a8458"],
  ["#2a2a2c", "#45403c", "#6a625a", "#8d8378", "#1a1a1b", "#b0a898"],
  ["#2c3340", "#3d4757", "#56657a", "#1f2430", "#7a8aa0", "#2b4fa8"],
];
const ERA_DARK = ["#2a2a2c", "#3a3a3a", "#2a2622", "#3a3a3a", "#2a2a2c", "#e8e2d4", "#e8d9a8"];
const SECTIONS = [o("Cliff", 45, 0), o("Outcrop", 35, 0), o("Cores", 20, 1)];
const FOLDINGS = [o("Flat", 22, 0, 0, 10), o("Gentle", 36, 0, 20, 60), o("Folded", 28, 1, 70, 130), o("Contorted", 14, 2, 140, 210)];
const FAULTS = [o("0", 38, 0, 0), o("1", 34, 0, 1), o("2", 20, 1, 2), o("3", 8, 2, 3)];
const INTRUSIONS = [o("None", 52, 0), o("Dike", 20, 1), o("Sill", 14, 1), o("Dike & Sill", 8, 2), o("Vein Swarm", 6, 3)];
const BEDDINGS = [o("Massive", 25, 0, 7, 10), o("Bedded", 50, 0, 12, 18), o("Laminated", 25, 1, 22, 30)];
const UNCONFS = [o("None", 84, 0), o("Angular", 16, 2)];
const FOSSILS = [o("None", 88, 0), o("Ammonite", 12, 2)];

export const STRATA_TRAIT_TYPES = [
  "Era", "Section", "Folding", "Faults", "Intrusion", "Bedding", "Unconformity", "Fossil", "Rarity",
] as const;
export type StrataTraitType = (typeof STRATA_TRAIT_TYPES)[number];
export const STRATA_RARITY_TIERS = ["Common", "Uncommon", "Rare", "Legendary", "Mythic"] as const;

/** Manifest.ParamsSchema, byte for byte. */
export const STRATA_PARAMS_SCHEMA =
  `{"type":"object","properties":{` +
  `"era":{"type":"string","title":"Era (palette)","enum":["Any","Sinopia Redbeds","Ochre Coast","Painted Desert","Chalk Cliff","Terra Verde","Basalt Coast","Lapis Vein"],"default":"Any"},` +
  `"section":{"type":"string","title":"Section","enum":["Any","Cliff","Outcrop","Cores"],"default":"Any"},` +
  `"bedding":{"type":"string","title":"Bedding","enum":["Any","Massive","Bedded","Laminated"],"default":"Any"},` +
  `"folding":{"type":"string","title":"Folding","enum":["Any","Flat","Gentle","Folded","Contorted"],"default":"Any"}}}`;

interface Params {
  era: number;
  section: number;
  bedding: number;
  folding: number;
}

const PARAM_KEYS = ["era", "section", "bedding", "folding"] as const;
const PARAM_TABLES = [ERAS, SECTIONS, BEDDINGS, FOLDINGS];

/** Same rules as ValidateParams: "" or the canonical JSON Studio sends. */
export function parseStrataParams(s: string): Params {
  const got = [-1, -1, -1, -1];
  if (s === "") return { era: -1, section: -1, bedding: -1, folding: -1 };
  let rest = s;
  PARAM_KEYS.forEach((k, i) => {
    const lead = `${i === 0 ? "{" : ","}"${k}":"`;
    if (!rest.startsWith(lead)) throw new Error(`strata params: want canonical JSON`);
    rest = rest.slice(lead.length);
    const j = rest.indexOf('"');
    if (j < 0) throw new Error(`strata params: unterminated value for ${k}`);
    const v = rest.slice(0, j);
    rest = rest.slice(j + 1);
    if (v === "Any") return;
    const idx = PARAM_TABLES[i]!.findIndex((t) => t.name === v);
    if (idx < 0) throw new Error(`strata params: unknown ${k} value`);
    got[i] = idx;
  });
  if (rest !== "}") throw new Error("strata params: trailing data");
  return { era: got[0]!, section: got[1]!, bedding: got[2]!, folding: got[3]! };
}

export function validateStrataParams(s: string): boolean {
  try {
    parseStrataParams(s);
    return true;
  } catch {
    return false;
  }
}

function pick(r: Rng, table: Option[]): number {
  const total = table.reduce((s, t) => s + t.weight, 0);
  let x = r.n(total);
  for (let i = 0; i < table.length; i++) {
    x -= table[i]!.weight;
    if (x < 0) return i;
  }
  return table.length - 1;
}

interface Derived {
  era: number;
  section: number;
  folding: number;
  faults: number;
  intrusion: number;
  bedding: number;
  unconf: number;
  fossil: number;
}

function derive(seed: string, p: Params): Derived {
  const r = new Rng(`${seed}|traits`);
  const d: Derived = {
    era: pick(r, ERAS),
    section: pick(r, SECTIONS),
    folding: pick(r, FOLDINGS),
    faults: pick(r, FAULTS),
    intrusion: pick(r, INTRUSIONS),
    bedding: pick(r, BEDDINGS),
    unconf: pick(r, UNCONFS),
    fossil: pick(r, FOSSILS),
  };
  if (p.era >= 0) d.era = p.era;
  if (p.section >= 0) d.section = p.section;
  if (p.bedding >= 0) d.bedding = p.bedding;
  if (p.folding >= 0) d.folding = p.folding;
  return d;
}

export type StrataTraits = Record<StrataTraitType, string> & { Score: number };

function traitSet(d: Derived): StrataTraits {
  const score =
    ERAS[d.era]!.score + SECTIONS[d.section]!.score + FOLDINGS[d.folding]!.score + FAULTS[d.faults]!.score +
    INTRUSIONS[d.intrusion]!.score + BEDDINGS[d.bedding]!.score + UNCONFS[d.unconf]!.score + FOSSILS[d.fossil]!.score;
  const rarity = score >= 9 ? "Mythic" : score >= 7 ? "Legendary" : score >= 5 ? "Rare" : score >= 3 ? "Uncommon" : "Common";
  return {
    Era: ERAS[d.era]!.name,
    Section: SECTIONS[d.section]!.name,
    Folding: FOLDINGS[d.folding]!.name,
    Faults: FAULTS[d.faults]!.name,
    Intrusion: INTRUSIONS[d.intrusion]!.name,
    Bedding: BEDDINGS[d.bedding]!.name,
    Unconformity: UNCONFS[d.unconf]!.name,
    Fossil: FOSSILS[d.fossil]!.name,
    Rarity: rarity,
    Score: score,
  };
}

export function strataTraits(seed: string, params = ""): StrataTraits {
  return traitSet(derive(seed, parseStrataParams(params)));
}

/** Same "Type=Value;..." string as the Gno TraitString. */
export function strataTraitString(seed: string, params = ""): string {
  const t = strataTraits(seed, params);
  return STRATA_TRAIT_TYPES.map((k) => `${k}=${t[k]}`).join(";");
}

// Integer sine: quarter-wave table, 256 steps per turn, x1024.
const QUARTER = [
  0, 25, 50, 75, 100, 125, 150, 175, 200, 224, 249, 273, 297, 321, 345, 369, 392, 415, 438, 460, 483, 505, 526, 548,
  569, 590, 610, 630, 650, 669, 688, 706, 724, 742, 759, 775, 792, 807, 822, 837, 851, 865, 878, 891, 903, 915, 926,
  936, 946, 955, 964, 972, 980, 987, 993, 999, 1004, 1009, 1013, 1016, 1019, 1021, 1023, 1024, 1024,
];

function isin(a: number): number {
  a %= 256;
  if (a < 0) a += 256;
  if (a < 64) return QUARTER[a]!;
  if (a < 128) return QUARTER[128 - a]!;
  if (a < 192) return -QUARTER[a - 128]!;
  return -QUARTER[256 - a]!;
}
const icos = (a: number) => isin(a + 64);

const CANVAS = 1000;
const STEP = 25;
const NPTS = CANVAS / STEP + 1;
const HEX = "0123456789abcdef";

function shade(c: string, d: number): string {
  let out = "#";
  for (let i = 0; i < 3; i++) {
    const v = Math.min(255, Math.max(0, parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16) + d));
    out += HEX[div(v, 16)]! + HEX[v % 16]!;
  }
  return out;
}

/** Relative pairs "dx dy dx dy..." after an `l`; a negative dy needs no separator. */
const rel = (ys: number[], dx: number) =>
  ys
    .slice(1)
    .map((y, i) => `${i ? " " : ""}${dx}${y - ys[i]! < 0 ? "" : " "}${y - ys[i]!}`)
    .join("");
/** A full curve from x = 0: absolute first point, then relative steps. */
const pts = (ys: number[]) => `0 ${ys[0]}l${rel(ys, STEP)}`;
const ribbon = (ys: number[]) => `M-400 2400L-400 ${ys[0]}L${pts(ys)}L1400 ${ys[ys.length - 1]}L1400 2400Z`;
const coreRects = () =>
  [0, 1, 2, 3].map((k) => `<rect x="${110 + 200 * k}" y="${120 + 30 * (k % 2)}" width="150" height="760" rx="75"/>`).join("");

function renderWith(seed: string, p: Params): string {
  const d = derive(seed, p);
  const r = new Rng(`${seed}|art`);
  const cols = ERA_COLS[d.era]!;
  const dark = ERA_DARK[d.era]!;
  const eraName = ERAS[d.era]!.name;
  const section = SECTIONS[d.section]!.name;

  const nb = r.rr(BEDDINGS[d.bedding]!.lo, BEDDINGS[d.bedding]!.hi);
  const amp = r.rr(FOLDINGS[d.folding]!.lo, FOLDINGS[d.folding]!.hi);
  const f1 = r.rr(2, 5);
  const f2 = r.rr(6, 14);
  const p1 = r.n(256);
  const p2 = r.n(256);
  const tilt = r.rr(-160, 160);
  const top = section === "Outcrop" ? 230 : -260;
  const span = 1300 - top;

  const curve = (base: number, a: number, ph: number, fr1: number, fr2: number): number[] => {
    const ys: number[] = [];
    const a3 = div(a, 3);
    for (let i = 0; i < NPTS; i++) {
      const x = i * STEP;
      let y = base + div(tilt * (x - 500), 1000);
      y += div(a * isin(div(fr1 * x * 256, 2000) + ph), 1024);
      y += div(a3 * isin(div(fr2 * x * 256, 2000) + p2), 1024);
      ys.push(y);
    }
    return ys;
  };

  const seqc: string[] = [];
  for (let k = 0; k <= nb; k++) {
    const m = r.rr(1, 3);
    seqc.push(cols[(k * m + r.n(2)) % cols.length]!);
  }
  const patt: number[] = [];
  for (let k = 0; k <= nb; k++) patt.push(r.n(5));
  const thick: number[] = [];
  let tsum = 0;
  for (let k = 0; k < nb; k++) {
    thick.push(r.rr(4, 14));
    tsum += thick[k]!;
  }
  const beds: number[][] = [];
  let acc = 0;
  for (let k = 0; k < nb; k++) {
    let base = top + div(span * acc, tsum);
    if (k === 0) base -= 300;
    acc += thick[k]!;
    const ak = amp + div(amp * k, nb * 2);
    beds.push(curve(base, ak, p1 + k * r.rr(0, 3), f1, f2));
  }

  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000"><defs>`,
    `<pattern id="s" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.4" fill="#000" opacity=".22"/><circle cx="9" cy="8" r="1" fill="#fff" opacity=".25"/></pattern>`,
    `<pattern id="h" width="40" height="7" patternUnits="userSpaceOnUse"><path d="M0 3.5H28" stroke="#000" stroke-width="1.2" opacity=".2"/></pattern>`,
    `<pattern id="c" width="34" height="30" patternUnits="userSpaceOnUse"><ellipse cx="9" cy="9" rx="7" ry="5" fill="#fff" opacity=".22"/><ellipse cx="25" cy="22" rx="5" ry="4" fill="#000" opacity=".18"/></pattern>`,
  ];

  let g = "";
  for (let k = 0; k < nb; k++) {
    const col = seqc[k]!;
    g += `<g fill="${col}"><path id="r${k}" d="${ribbon(beds[k]!)}" stroke="${shade(col, -45)}" stroke-width="2"/></g>`;
    if (patt[k]! >= 2) g += `<use href="#r${k}" fill="url(#${"shc"[patt[k]! - 2]})"/>`;
  }
  if (UNCONFS[d.unconf]!.name === "Angular") {
    const ey = top + div(span * r.rr(28, 42), 100);
    const ea = r.rr(8, 20);
    const eph = r.n(256);
    const er = curve(ey, ea, eph, 1, 3);
    out.push(`<clipPath id="u"><path d="${ribbon(er)}"/></clipPath>`);
    const ng = r.rr(3, 6);
    let flat = "";
    for (let k = 0; k < ng; k++) {
      const fy = k === 0 ? top - 300 : top + div((ey - top) * k, ng);
      const fc: number[] = [];
      for (let i = 0; i < 11; i++) fc.push(fy + div(tilt * (i * 100 - 500), 4000));
      const fp = fc.map((y, i) => `${i * 100} ${y}`).join("L");
      flat += `<path d="M-400 2400L-400 ${fc[0]}L${fp}L1400 ${fc[10]}L1400 2400Z" fill="${cols[(k * 2 + 1) % cols.length]}"/>`;
    }
    g = `${flat}<g clip-path="url(#u)">${g}</g><path d="M${pts(er)}" fill="none" stroke="${dark}" stroke-width="3" opacity=".6"/>`;
  }

  const intr = INTRUSIONS[d.intrusion]!.name;
  if (intr === "Sill" || intr === "Dike & Sill") {
    const k = r.rr(2, nb - 2);
    const c = beds[k]!;
    const th = r.rr(18, 40);
    const back = `L${CANVAS} ${c[NPTS - 1]! + th}l${rel([...c].reverse(), -STEP)}`;
    g += `<path d="M${pts(c)}${back}Z" fill="${dark}"/>`;
  }
  if (intr === "Dike" || intr === "Dike & Sill") {
    const x0 = r.rr(150, 850);
    const dx = r.rr(-200, 200);
    const w = r.rr(24, 60);
    g += `<path d="M${x0} -400L${x0 + w} -400L${x0 + w + dx} 1400L${x0 + dx} 1400Z" fill="${dark}"/>`;
  }
  if (intr === "Vein Swarm") {
    let dd = "";
    const nv = r.rr(10, 18);
    for (let v = 0; v < nv; v++) {
      const x = r.rr(0, CANVAS);
      const y = r.rr(0, CANVAS);
      const a1 = r.rr(-60, 60);
      const b1 = r.rr(-200, 200);
      const a2 = r.rr(-40, 40);
      const b2 = r.rr(-120, 120);
      dd += `M${x} ${y}l${a1} ${b1}l${a2} ${b2}`;
    }
    g += `<path d="${dd}" fill="none" stroke="${eraName === "Lapis Vein" ? cols[5] : "#f4efe4"}" stroke-width="3" opacity=".85"/>`;
  }
  if (FOSSILS[d.fossil]!.name === "Ammonite") {
    const k = r.rr(2, nb - 1);
    const c = beds[k]!;
    const i = r.rr(6, NPTS - 7);
    const fx = i * STEP;
    const fy = c[i]! + r.rr(30, 60);
    let path = `M${fx} ${fy}`;
    let ribs = "";
    let rad = 2;
    let ang = 0;
    while (rad < 46) {
      ang += 12;
      rad++;
      const px = fx + div(icos(ang) * rad, 1024);
      const py = fy + div(isin(ang) * rad, 1024);
      path += `L${px} ${py}`;
      if (ang % 24 === 0 && rad > 12) {
        ribs += `M${px} ${py}L${fx + div(icos(ang) * (rad - 9), 1024)} ${fy + div(isin(ang) * (rad - 9), 1024)}`;
      }
    }
    g += `<circle cx="${fx}" cy="${fy}" r="${rad}" fill="${cols[3]}" opacity=".9"/><path d="${path}${ribs}" fill="none" stroke="${dark}" stroke-width="2.5"/>`;
  }
  out.push(`<g id="b">${g}</g>`);

  const nf = FAULTS[d.faults]!.lo;
  const dv = Math.max(1, nf);
  const faults: [number, number][] = [];
  for (let k = 0; k < nf; k++) {
    const fx = r.rr(120 + div(760 * k, dv), 120 + div(760 * (k + 1), dv));
    const fd = r.rr(-180, 180);
    faults.push([fx, fd]);
  }
  faults.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const throws: number[] = [];
  let px0 = -10;
  let px1 = -10;
  let throwAcc = 0;
  for (let k = 0; k <= nf; k++) {
    let cx0 = CANVAS + 10;
    let cx1 = CANVAS + 10;
    if (k < nf) {
      cx0 = faults[k]![0] + faults[k]![1];
      cx1 = faults[k]![0] - faults[k]![1];
    }
    out.push(`<clipPath id="f${k}"><path d="M${px0} -10L${cx0} -10L${cx1} ${CANVAS + 10}L${px1} ${CANVAS + 10}Z"/></clipPath>`);
    throws.push(throwAcc);
    px0 = cx0;
    px1 = cx1;
    const m = r.rr(30, 140);
    throwAcc += r.n(2) !== 0 ? m : -m;
  }
  if (section === "Cores") out.push(`<clipPath id="k">${coreRects()}</clipPath>`);
  let surf: number[] = [];
  if (section === "Outcrop") {
    const sa = r.rr(30, 60);
    const sph = r.n(256);
    surf = curve(top + 20, sa, sph, 1, 2);
    out.push(`<clipPath id="o"><path d="${ribbon(surf)}"/></clipPath>`);
  }
  out.push(`</defs>`);
  if (section === "Cores") {
    let tk = "";
    for (let k = 0; k < 4; k++) {
      for (let y = 150; y < 880; y += 25) tk += `M${80 + 200 * k} ${y}h${y % 100 === 0 ? 14 : 7}`;
    }
    out.push(`<rect width="1000" height="1000" fill="#ece6da"/><path d="${tk}" stroke="#6a6258" stroke-width="2"/><g clip-path="url(#k)">`);
  } else if (section === "Outcrop") {
    const sky = eraName === "Basalt Coast" ? "#c9d3d8" : eraName === "Lapis Vein" ? "#d9dde6" : "#e9e1cf";
    const cx = r.rr(150, 850);
    const cy = r.rr(70, 150);
    const rr = r.rr(34, 60);
    out.push(`<rect width="1000" height="1000" fill="${sky}"/><circle cx="${cx}" cy="${cy}" r="${rr}" fill="#f4efe2"/><g clip-path="url(#o)">`);
  } else {
    out.push(`<g>`);
  }
  for (let k = 0; k <= nf; k++) out.push(`<g clip-path="url(#f${k})"><use href="#b" y="${throws[k]}"/></g>`);
  for (const [fx, fd] of faults) {
    out.push(`<path d="M${fx + fd} -10L${fx - fd} ${CANVAS + 10}" stroke="${dark}" stroke-width="4" opacity=".75"/>`);
  }
  out.push(`</g>`);
  if (section === "Outcrop") {
    out.push(`<path d="M${pts(surf)}" fill="none" stroke="#4a5a3a" stroke-width="7" stroke-linecap="round"/>`);
  }
  if (section === "Cores") out.push(`<g fill="none" stroke="#3a342c" stroke-width="3">${coreRects()}</g>`);
  out.push(`</svg>`);
  return out.join("");
}

/** Raw SVG for a seed under params ("" = the showcase defaults). Throws on invalid params. */
export function strataSvg(seed: string, params = ""): string {
  return renderWith(seed, parseStrataParams(params));
}

export interface StrataTrait {
  trait_type: string;
  value: string;
}

/** Traits as core returns them (Traits() order), without rendering. */
export function strataTraitList(seed: string, params = ""): StrataTrait[] {
  const t = strataTraits(seed, params);
  return STRATA_TRAIT_TYPES.map((k) => ({ trait_type: k, value: t[k] }));
}

/** The engine in one call: the SVG and its traits. */
export function render(seedHex: string, params = ""): { svg: string; traits: StrataTrait[] } {
  return { svg: strataSvg(seedHex, params), traits: strataTraitList(seedHex, params) };
}
