/**
 * LOCAL PREVIEW ONLY — a TypeScript port of the Kilim engine
 * (realms/p/<ns>/sinopia/art/kilim/v1, kilim.gno).
 *
 * Byte-identical with the Gno engine: the RNG is uint64 (BigInt), every
 * other value is a small integer. Go's `/` and `%` truncate, so they are
 * `Math.trunc` / JS `%` here; the lattice's Python-style floor operations are
 * floorDiv / floorMod in both ports. Golden vectors in kilim.test.ts come from
 * the Gno test (kilim_test.gno TestGoldenVectors) and the Python reference.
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

const DYES: readonly Option[] = [
  ["Madder & Indigo", 22, 0], ["Saffron", 15, 0], ["Walnut & Bone", 15, 0], ["Pomegranate", 14, 0],
  ["Night Indigo", 12, 1], ["Steppe", 10, 1], ["Undyed", 7, 2], ["Sinopia Earth", 5, 3],
];
/** 0 ground, 1..3 motif dyes, 4 dark outline, 5 light. */
const PALETTES: readonly (readonly string[])[] = [
  ["#9e2a22", "#1f2f5a", "#d9a441", "#4a7a6a", "#2a1712", "#ecdfc2"],
  ["#d6962a", "#7a1f1f", "#2c3d5c", "#4f6b3a", "#3a2416", "#f1e4c6"],
  ["#5a4030", "#a0806a", "#c49a5a", "#2b211b", "#1d1611", "#e9dfc8"],
  ["#b2343b", "#3d5a4a", "#e0a35a", "#5a2a4a", "#2e1c22", "#f0e2cc"],
  ["#1c2848", "#c23b2e", "#6b8fb0", "#d9a441", "#0b1020", "#e5d8b8"],
  ["#4f6b3a", "#d9b45a", "#8c2f23", "#2c3d5c", "#1f2618", "#efe6cf"],
  ["#e2d8c3", "#8a7c66", "#b8ab94", "#5e5346", "#3a332b", "#f3ede0"],
  ["#8f3a26", "#c5643f", "#e8c49a", "#5e2a1a", "#3a150e", "#f4e6cf"],
];
const FIELDS: readonly Option[] = [["Medallion", 22, 0], ["Triple", 22, 0], ["Lattice", 26, 0], ["Banded", 18, 0], ["Ladder", 12, 1]];
const MOTIFS: readonly Option[] = [["Diamond", 26, 0], ["Hooked", 24, 0], ["Star", 20, 0], ["Comb", 18, 0], ["Eye", 12, 1]];
const BORDERS: readonly Option[] = [
  ["Sawtooth", 32, 0], ["Running Diamonds", 26, 0], ["Stripes", 24, 0], ["Double", 12, 1], ["Open Field", 6, 3],
];
const ABRASH: readonly Option[] = [["None", 40, 0], ["Faint", 40, 0], ["Strong", 20, 1]];
const SYMMETRY: readonly Option[] = [["Mirrored", 82, 0], ["Weaver's Flaw", 18, 2]];
const FRINGES: readonly Option[] = [["Loose", 50, 0], ["Knotted", 38, 0], ["Bound", 12, 1]];

const F_MEDALLION = 0, F_TRIPLE = 1, F_LATTICE = 2, F_BANDED = 3, F_LADDER = 4;
const M_HOOKED = 1, M_STAR = 2, M_COMB = 3, M_EYE = 4;
const B_SAWTOOTH = 0, B_DIAMONDS = 1, B_STRIPES = 2, B_DOUBLE = 3, B_OPEN = 4;
const A_NONE = 0, A_FAINT = 1, A_STRONG = 2;
const FR_LOOSE = 0, FR_KNOTTED = 1, FR_BOUND = 2;

export const KILIM_TRAIT_TYPES = ["Dyes", "Field", "Motif", "Border", "Abrash", "Symmetry", "Fringe", "Rarity"] as const;
export type KilimTraitType = (typeof KILIM_TRAIT_TYPES)[number];
export const KILIM_RARITY_TIERS = ["Common", "Uncommon", "Rare", "Legendary", "Mythic"] as const;

/** kilim.gno ParamsSchema, byte for byte. */
export const KILIM_PARAMS_SCHEMA =
  `{"type":"object","properties":{` +
  `"dyes":{"type":"string","title":"Dyes","enum":["Seeded","Madder & Indigo","Saffron","Walnut & Bone",` +
  `"Pomegranate","Night Indigo","Steppe","Undyed","Sinopia Earth"],"default":"Seeded"},` +
  `"field":{"type":"string","title":"Field","enum":["Seeded","Medallion","Triple","Lattice","Banded","Ladder"],` +
  `"default":"Seeded"},` +
  `"loom":{"type":"string","title":"Loom","enum":["Fine","Coarse"],"default":"Fine"},` +
  `"abrash":{"type":"boolean","title":"Abrash dye lots","default":true}}}`;

/** Canonical form of the defaults; renders exactly like "". */
export const KILIM_DEFAULT_PARAMS = `{"dyes":"Seeded","field":"Seeded","loom":"Fine","abrash":true}`;

export interface KilimConfig {
  dyes: number; // -1: seeded
  field: number; // -1: seeded
  coarse: boolean;
  abrash: boolean;
}

const enumIndex = (v: string, table: readonly Option[]): number | null =>
  v === "Seeded" ? -1 : ((i) => (i < 0 ? null : i))(table.findIndex((o) => o[0] === v));

/** kilim.gno ParseParams: "" or the canonical JSON Studio sends, nothing else. */
export function parseKilimParams(params: string): KilimConfig | null {
  if (params === "") return { dyes: -1, field: -1, coarse: false, abrash: true };
  const m = /^\{"dyes":"([^"]*)","field":"([^"]*)","loom":"([^"]*)","abrash":(true|false)\}$/.exec(params);
  if (!m) return null;
  const dyes = enumIndex(m[1]!, DYES);
  const field = enumIndex(m[2]!, FIELDS);
  if (dyes === null || field === null || (m[3] !== "Fine" && m[3] !== "Coarse")) return null;
  return { dyes, field, coarse: m[3] === "Coarse", abrash: m[4] === "true" };
}

export function validateKilimParams(params: string): boolean {
  return parseKilimParams(params) !== null;
}

function config(params: string): KilimConfig {
  const cfg = parseKilimParams(params);
  if (!cfg) throw new Error(`kilim: params must be "" or the canonical JSON`);
  return cfg;
}

interface Draw {
  dyes: number;
  field: number;
  motif: number;
  border: number;
  abrash: number;
  flaw: number;
  fringe: number;
  score: number;
  rarity: string;
}

function derive(seed: string, cfg: KilimConfig): Draw {
  const r = new Rng(seed + "|traits");
  const d: Draw = { dyes: 0, field: 0, motif: 0, border: 0, abrash: 0, flaw: 0, fringe: 0, score: 0, rarity: "" };
  d.dyes = pick(r, DYES);
  d.field = pick(r, FIELDS);
  d.motif = pick(r, MOTIFS);
  d.border = pick(r, BORDERS);
  d.abrash = pick(r, ABRASH);
  d.flaw = pick(r, SYMMETRY);
  d.fringe = pick(r, FRINGES);
  let score = MOTIFS[d.motif]![2] + BORDERS[d.border]![2] + SYMMETRY[d.flaw]![2] + FRINGES[d.fringe]![2];
  if (cfg.dyes >= 0) d.dyes = cfg.dyes;
  else score += DYES[d.dyes]![2];
  if (cfg.field >= 0) d.field = cfg.field;
  else score += FIELDS[d.field]![2];
  if (!cfg.abrash) d.abrash = A_NONE;
  else score += ABRASH[d.abrash]![2];
  d.score = score;
  d.rarity = score >= 7 ? "Mythic" : score >= 5 ? "Legendary" : score >= 3 ? "Rare" : score >= 1 ? "Uncommon" : "Common";
  return d;
}

export type KilimTraits = Record<KilimTraitType, string> & { Score: number };

export function kilimTraits(seed: string, params = ""): KilimTraits {
  const d = derive(seed, config(params));
  return {
    Dyes: DYES[d.dyes]![0],
    Field: FIELDS[d.field]![0],
    Motif: MOTIFS[d.motif]![0],
    Border: BORDERS[d.border]![0],
    Abrash: ABRASH[d.abrash]![0],
    Symmetry: SYMMETRY[d.flaw]![0],
    Fringe: FRINGES[d.fringe]![0],
    Rarity: d.rarity,
    Score: d.score,
  };
}

/** "Dyes=…;Field=…;…;Rarity=…" in manifest order (the golden-vector form). */
export function kilimTraitString(seed: string, params = ""): string {
  const t = kilimTraits(seed, params);
  return KILIM_TRAIT_TYPES.map((k) => `${k}=${t[k]}`).join(";");
}

// --- integer helpers (Go semantics unless named floor*) ----------------------

const div = (a: number, b: number) => Math.trunc(a / b);
const floorDiv = (a: number, b: number) => Math.floor(a / b);
const floorMod = (a: number, b: number) => ((a % b) + b) % b;

function dist(motif: number, du: number, dv: number): number {
  const au = Math.abs(du), av = Math.abs(dv);
  if (motif === M_STAR) return Math.min(au + av, div(Math.max(au, av) * 3, 2));
  if (motif === M_EYE) return div(au * 3, 2) + av;
  return au + av;
}

function medallion(motif: number, ringw: number, du: number, dv: number, size: number, s: number[]): number {
  const d = dist(motif, du, dv);
  if (d > size) return -1;
  if (d === size) return 4;
  const k = div(size - d, ringw);
  if (motif === M_HOOKED && d >= size - 2 && Math.abs(du) % 3 === 0) return 0;
  if (motif === M_COMB && d >= size - 3 && Math.abs(dv) % 2 === 0 && Math.abs(du) > 1) return 0;
  return s[k % s.length]!;
}

const flawed = (s: number[]) => s.map((c) => (c % 5) + 1);

function shade(col: string, d: number): string {
  let out = "#";
  for (let i = 1; i < 7; i += 2) {
    const v = Math.min(255, Math.max(0, parseInt(col.slice(i, i + 2), 16) + d));
    out += v.toString(16).padStart(2, "0");
  }
  return out;
}

const OX = 30, OY = 80;

export function kilimSvg(seed: string, params = ""): string {
  const cfg = config(params);
  const t = derive(seed, cfg);
  const [C, R, cell] = cfg.coarse ? [27, 41, 26] : [37, 55, 20];
  const W = C * cell + 2 * OX, H = R * cell + 2 * OY;
  const r = new Rng(seed + "|art");
  const pal = PALETTES[t.dyes]!;

  let bw = 0;
  if (t.border === B_DOUBLE) bw = 6;
  else if (t.border !== B_OPEN) bw = r.between(4, 5);
  const fw = C - 2 * bw, fh = R - 2 * bw;
  const seq: number[] = new Array<number>(r.between(3, 5)).fill(0);
  for (let i = 0; i < seq.length; i++) seq[i] = r.between(1, 5);
  const seq2: number[] = new Array<number>(seq.length).fill(0);
  for (let i = 0; i < seq2.length; i++) seq2[i] = r.between(1, 5);
  const ringw = r.between(1, 2);
  const grid = new Array<number>(R * C).fill(0);

  const cu: number[] = [], cv: number[] = [], cs: number[] = [];
  if (t.field === F_MEDALLION) {
    cu.push(div(fw, 2)); cv.push(div(fh, 2)); cs.push(Math.min(div(fw, 2) - 1, div(fh, 2) - 1));
  } else if (t.field === F_TRIPLE) {
    const sz = Math.min(div(fw, 2) - 1, div(fh, 6));
    for (let k = 1; k <= 5; k += 2) { cu.push(div(fw, 2)); cv.push(div(fh * k, 6)); cs.push(sz); }
  } else if (t.field === F_LADDER) {
    const sz = r.between(4, 6);
    const step = 2 * sz + 2;
    const n = div(fh, step);
    const off = div(fh - n * step, 2) + sz + 1;
    for (let k = 0; k < n; k++) { cu.push(div(fw, 2)); cv.push(off + k * step); cs.push(sz); }
  }
  let flaw = -1;
  if (t.flaw === 1) flaw = t.field === F_LATTICE || t.field === F_BANDED ? r.intn(3) : r.intn(Math.max(1, cu.length));
  const lat = r.between(5, 7);
  const filler = r.between(5, 7);
  const band = r.between(7, 10);
  const nbands = div(fh + band - 1, band);
  const seqF = flawed(seq), seq2F = flawed(seq2);
  const motif = t.motif;

  for (let v = 0; v < fh; v++) {
    const row = (v + bw) * C;
    for (let u = 0; u < fw; u++) {
      let c = 0;
      if (t.field === F_MEDALLION || t.field === F_TRIPLE || t.field === F_LADDER) {
        for (let i = 0; i < cu.length; i++) {
          const odd = t.field === F_MEDALLION ? flaw >= 0 && u > cu[i]! && v < cv[i]! : i === flaw;
          const m = medallion(motif, ringw, u - cu[i]!, v - cv[i]!, cs[i]!, odd ? seq2 : seq);
          if (m >= 0) { c = m; break; }
        }
        if (c === 0 && t.field !== F_LADDER) {
          const fu = (u % filler) - div(filler, 2), fv = (v % filler) - div(filler, 2);
          if (Math.abs(fu) + Math.abs(fv) <= 1) {
            let near = false;
            for (let i = 0; i < cu.length; i++) {
              if (dist(motif, u - cu[i]!, v - cv[i]!) - cs[i]! <= 2) { near = true; break; }
            }
            if (!near) c = seq[seq.length - 1]!;
          }
        }
        if (t.field === F_LADDER && c === 0 && (u < 3 || u >= fw - 3) && u % 2 === 0) c = seq[div(v, 2) % seq.length]!;
      } else if (t.field === F_LATTICE) {
        const p = 2 * lat;
        const x = u - div(fw, 2), y = v - div(fh, 2);
        const du = floorMod(x, p) - lat, dv = floorMod(y, p) - lat;
        const odd = floorMod(floorDiv(x + lat, p) + floorDiv(y + lat, p), 2) !== 0;
        const isFlaw = flaw >= 0 && floorDiv(x, p) === 0 && floorDiv(y, p) === flaw - 1;
        const s = isFlaw ? (odd ? seq2F : seqF) : odd ? seq2 : seq;
        const m = medallion(motif, ringw, du, dv, lat - 1, s);
        if (m >= 0) c = m;
        else if (floorMod(du + dv, 2) === 0 && Math.abs(du) === Math.abs(dv)) c = 4;
      } else {
        const bi = div(v, band);
        const dv = (v % band) - div(band, 2);
        if (dv === -div(band, 2)) c = 4;
        else {
          const per = band - 1;
          const du = ((u + (bi % 2) * div(per, 2)) % per) - div(per, 2);
          const odd = bi % 2 !== 0;
          const isFlaw = flaw >= 0 && bi === div(nbands, 2) - 1 + flaw;
          const s = isFlaw ? (odd ? seq2F : seqF) : odd ? seq2 : seq;
          const m = medallion(motif, ringw, du, dv, div(band, 2) - 1, s);
          if (m >= 0) c = m;
          else if (bi % 3 === 2) c = 5;
        }
      }
      grid[row + u + bw] = c;
    }
  }

  if (bw > 0) {
    const bc0 = r.between(1, 3);
    const bc2 = r.between(1, 3);
    const bc = [bc0, 5, bc2];
    for (let v = 0; v < R; v++) {
      for (let u = 0; u < C; u++) {
        const s = Math.min(u, v, C - 1 - u, R - 1 - v);
        if (s >= bw) continue;
        const along = s === v || s === R - 1 - v ? u : v;
        let c: number;
        if (s === 0 || s === bw - 1) c = 4;
        else if (t.border === B_STRIPES) c = bc[s % 3]!;
        else if (t.border === B_SAWTOOTH || (t.border === B_DOUBLE && s >= 3)) {
          const [span, ss] = t.border === B_DOUBLE ? [2, s - 3] : [bw - 2, s - 1];
          c = ss < Math.abs((along % (2 * span)) - span) ? bc[0]! : 5;
        } else if (t.border === B_DIAMONDS) {
          const p = 2 * (bw - 2);
          const e = bw % 2 === 0 ? 1 : 0;
          c = Math.abs((along % p) - div(p, 2)) + Math.abs(s - div(bw - 1, 2) - e) <= div(bw - 2, 2) ? bc[2]! : 5;
        } else c = bc[s % 2]!;
        grid[v * C + u] = c;
      }
    }
  }

  // abrash: both counts are always drawn
  const nFaint = r.between(1, 2);
  const nStrong = r.between(2, 3);
  let nab = 0, amt = 30;
  if (t.abrash === A_FAINT) { nab = nFaint; amt = 14; } else if (t.abrash === A_STRONG) nab = nStrong;
  const lots: [number, number, number, number][] = [];
  for (let k = 0; k < nab; k++) {
    const y0 = r.between(bw, R - bw - 4);
    const y1 = y0 + r.between(2, 8);
    const ci = r.between(0, 3);
    lots.push([y0, y1, ci, r.intn(2) !== 0 ? amt : -amt]);
  }

  const cols: string[] = [], counts: number[] = [];
  const runs: [number, number, number, number][] = []; // u, v, n, colour index
  for (let v = 0; v < R; v++) {
    let u = 0;
    while (u < C) {
      const c = grid[v * C + u]!;
      let col = pal[c]!;
      for (const [a, b, ci, d] of lots) if (a <= v && v < b && ci === c) col = shade(col, d);
      let e = u + 1;
      while (e < C && grid[v * C + e] === c) e++;
      let ci = cols.indexOf(col);
      if (ci < 0) { ci = cols.length; cols.push(col); counts.push(0); }
      counts[ci]!++;
      runs.push([u, v, e - u, ci]);
      u = e;
    }
  }
  let bg = 0;
  for (let k = 1; k < counts.length; k++) if (counts[k]! > counts[bg]!) bg = k;

  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`);
  out.push(
    `<defs><pattern id="w" width="4" height="2" patternUnits="userSpaceOnUse">` +
      `<path d="M0 1.6L4 .4" stroke="#000" stroke-width=".7" opacity=".22"/></pattern>` +
      `<pattern id="k" width="1" height="1" patternUnits="userSpaceOnUse">` +
      `<path d="M0 0h1" stroke="#fff" stroke-width=".12" opacity=".2"/></pattern><path id="f" d="`,
  );
  const loose = t.fringe === FR_LOOSE;
  for (let u = 0; u < C; u++) {
    const x = OX + u * cell + div(cell, 2);
    for (let side = 0; side < 2; side++) {
      let ln = 50, sway = 0;
      if (loose) { ln = r.between(46, 62); sway = r.between(-6, 6); }
      out.push(side === 0 ? `M${x} ${OY}l${sway} ${-ln}` : `M${x} ${OY + R * cell}l${sway} ${ln}`);
    }
  }
  out.push(`"/></defs><rect width="${W}" height="${H}" fill="#e9e4da"/>`);
  out.push(
    `<use href="#f" stroke="#e7dcc4" stroke-width="5" stroke-linecap="round"/>` +
      `<use href="#f" stroke="#b9ab8e" stroke-width="1.2" opacity=".6"/>`,
  );
  if (t.fringe === FR_KNOTTED) {
    out.push(`<g fill="#d8cbb0">`);
    const kw = 4 * cell - 16;
    for (let u = 1; u < C - 3; u += 4) {
      const x = OX + u * cell - 2;
      out.push(`<rect x="${x}" y="${OY - 22}" width="${kw}" height="10" rx="5"/>`);
      out.push(`<rect x="${x}" y="${OY + R * cell + 12}" width="${kw}" height="10" rx="5"/>`);
    }
    out.push(`</g>`);
  } else if (t.fringe === FR_BOUND) {
    out.push(`<path d="M${OX} ${OY - 6}h${C * cell}M${OX} ${OY + R * cell + 6}h${C * cell}" stroke="${pal[4]}" stroke-width="12"/>`);
  }
  out.push(
    `<g transform="translate(${OX} ${OY}) scale(${cell})" shape-rendering="crispEdges">` +
      `<rect width="${C}" height="${R}" fill="${cols[bg]}"/><g transform="translate(0 .5)">`,
  );
  for (let k = 0; k < cols.length; k++) {
    if (k === bg) continue;
    out.push(`<path d="`);
    let lastV = -1, lastE = 0;
    for (const [u, v, n, ci] of runs) {
      if (ci !== k) continue;
      out.push(v === lastV ? `m${u - lastE} 0h${n}` : `M${u} ${v}h${n}`);
      lastV = v;
      lastE = u + n;
    }
    out.push(`" stroke="${cols[k]}"/>`);
  }
  out.push(`</g><rect width="${C}" height="${R}" fill="url(#k)"/></g>`);
  out.push(`<rect x="${OX}" y="${OY}" width="${C * cell}" height="${R * cell}" fill="url(#w)"/></svg>`);
  return out.join("");
}

export interface KilimTrait {
  trait_type: KilimTraitType;
  value: string;
}

export function kilimTraitList(seed: string, params = ""): KilimTrait[] {
  const t = kilimTraits(seed, params);
  return KILIM_TRAIT_TYPES.map((k) => ({ trait_type: k, value: t[k] }));
}

/** Same output as the chain: Render(Input{Seed, Params}) and Traits(...). */
export function render(seedHex: string, params = ""): { svg: string; traits: KilimTrait[] } {
  return { svg: kilimSvg(seedHex, params), traits: kilimTraitList(seedHex, params) };
}
