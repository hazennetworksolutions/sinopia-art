/**
 * LOCAL PREVIEW ONLY — a TypeScript port of the genesis engine
 * (prototype gen1 engine → p/<ns>/<platform>/art/genesis/v1).
 *
 * Studio uses this to draw 100 previews instantly while an artist explores.
 * It is never shown as "the token": token pages read art from the chain and
 * the Verify flow compares the two. Arithmetic is uint64 (BigInt) so the
 * output is byte-identical with the Gno engine; golden vectors in
 * genesis.test.ts were produced by a Go transcription of gen1.gno.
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
  intn(n: number): number {
    return n <= 0 ? 0 : Number(this.next() % BigInt(n));
  }
}

interface Option {
  name: string;
  weight: number;
  score: number;
}

interface Palette extends Option {
  bg: string;
  ink: string;
  c1: string;
  c2: string;
  c3: string;
}

const opt = (name: string, weight: number, score: number): Option => ({ name, weight, score });
const pal = (name: string, weight: number, score: number, bg: string, ink: string, c1: string, c2: string, c3: string): Palette => ({
  name, weight, score, bg, ink, c1, c2, c3,
});

const PALETTES: Palette[] = [
  pal("Emerald", 18, 0, "#04140f", "#7cf2c4", "#10b981", "#34d399", "#065f46"),
  pal("Amethyst", 18, 0, "#0b0713", "#e9d5ff", "#8b5cf6", "#c084fc", "#4c1d95"),
  pal("Abyss", 16, 0, "#02101c", "#bae6fd", "#0ea5e9", "#38bdf8", "#0c4a6e"),
  pal("Ember", 14, 0, "#160806", "#fecaca", "#f97316", "#fb923c", "#7c2d12"),
  pal("Bone", 12, 0, "#f5f5f4", "#1c1917", "#78716c", "#a8a29e", "#292524"),
  pal("Solar", 10, 0, "#1a1403", "#fef08a", "#eab308", "#facc15", "#713f12"),
  pal("Obsidian", 8, 2, "#050505", "#e5e5e5", "#404040", "#737373", "#171717"),
  pal("Prism", 4, 4, "#0a0a12", "#fdf4ff", "#22d3ee", "#f472b6", "#a78bfa"),
];
const SHAPES = [opt("Orbit", 20, 0), opt("Lattice", 18, 0), opt("Bloom", 18, 0), opt("Shard", 16, 0), opt("Spiral", 14, 0), opt("Weave", 9, 2), opt("Rift", 5, 4)];
const GROUNDS = [opt("Flat", 30, 0), opt("Halo", 25, 0), opt("Grid", 22, 0), opt("Rings", 14, 1), opt("Scatter", 9, 2)];
const FRAMES = [opt("None", 55, 0), opt("Thin", 25, 1), opt("Double", 14, 2), opt("Ornate", 6, 4)];
const FINISHES = [opt("Matte", 50, 0), opt("Gloss", 28, 1), opt("Glow", 16, 2), opt("Foil", 6, 4)];
const AURAS = [opt("None", 78, 0), opt("Soft", 14, 2), opt("Bright", 6, 4), opt("Nova", 2, 7)];

function pick<T extends Option>(r: Rng, table: T[]): T {
  const total = table.reduce((s, o) => s + o.weight, 0);
  const roll = r.intn(total);
  let acc = 0;
  for (const o of table) {
    acc += o.weight;
    if (roll < acc) return o;
  }
  return table[table.length - 1]!;
}

export const GENESIS_TRAIT_TYPES = ["Palette", "Shape", "Ground", "Frame", "Finish", "Aura", "Elements", "Symmetry", "Rarity"] as const;
export const RARITY_TIERS = ["Common", "Uncommon", "Rare", "Legendary", "Mythic"] as const;
export type Rarity = (typeof RARITY_TIERS)[number];

export interface GenesisTraits {
  Palette: string;
  Shape: string;
  Ground: string;
  Frame: string;
  Finish: string;
  Aura: string;
  Elements: number;
  Symmetry: number;
  Score: number;
  Rarity: Rarity;
}

function derive(seed: string): { t: GenesisTraits; p: Palette } {
  const r = new Rng(seed);
  // Draw order is part of the contract with the Gno engine.
  const p = pick(r, PALETTES);
  const shape = pick(r, SHAPES);
  const ground = pick(r, GROUNDS);
  const frame = pick(r, FRAMES);
  const finish = pick(r, FINISHES);
  const aura = pick(r, AURAS);
  const elements = 5 + r.intn(10);
  const symmetry = 2 + r.intn(7);

  let score = p.score + shape.score + ground.score + frame.score + finish.score + aura.score;
  if (elements >= 13) score++;
  if (symmetry >= 7) score++;
  const rarity: Rarity =
    score >= 12 ? "Mythic" : score >= 8 ? "Legendary" : score >= 5 ? "Rare" : score >= 2 ? "Uncommon" : "Common";

  return {
    t: {
      Palette: p.name, Shape: shape.name, Ground: ground.name, Frame: frame.name, Finish: finish.name, Aura: aura.name,
      Elements: elements, Symmetry: symmetry, Score: score, Rarity: rarity,
    },
    p,
  };
}

export function genesisTraits(seed: string): GenesisTraits {
  return derive(seed).t;
}

/** Same "k=v;k=v" string the Gno engine returns from TraitString. */
export function genesisTraitString(seed: string): string {
  const t = genesisTraits(seed);
  return GENESIS_TRAIT_TYPES.map((k) => `${k}=${t[k]}`).join(";");
}

const FINISH_STROKE: Record<string, number> = { Gloss: 4, Glow: 5, Foil: 6 };
const AURA_RING: Record<string, [number, number]> = { Soft: [4, 22], Bright: [8, 38], Nova: [14, 60] };

export function genesisSvg(seed: string): string {
  const { t, p } = derive(seed);
  const r = new Rng(`${seed}|art`);
  const out: string[] = [];
  const w = (s: string) => out.push(s);

  w(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">`);
  w(`<rect width="512" height="512" fill="${p.bg}"/>`);

  switch (t.Ground) {
    case "Halo":
      w(`<circle cx="256" cy="256" r="200" fill="none" stroke="${p.c3}" stroke-width="1" opacity="0.35"/>`);
      break;
    case "Grid":
      for (let i = 64; i < 512; i += 64) {
        w(`<line x1="${i}" y1="0" x2="${i}" y2="512" stroke="${p.c3}" stroke-width="1" opacity="0.18"/>`);
        w(`<line x1="0" y1="${i}" x2="512" y2="${i}" stroke="${p.c3}" stroke-width="1" opacity="0.18"/>`);
      }
      break;
    case "Rings":
      for (let rad = 60; rad <= 240; rad += 45) {
        w(`<circle cx="256" cy="256" r="${rad}" fill="none" stroke="${p.c3}" stroke-width="1" opacity="0.22"/>`);
      }
      break;
    case "Scatter":
      for (let i = 0; i < 40; i++) {
        const cx = 16 + r.intn(480);
        const cy = 16 + r.intn(480);
        w(`<circle cx="${cx}" cy="${cy}" r="2" fill="${p.c3}" opacity="0.30"/>`);
      }
      break;
  }

  const ring = AURA_RING[t.Aura];
  if (ring) {
    w(`<circle cx="256" cy="256" r="230" fill="none" stroke="${p.ink}" stroke-width="${ring[0]}" opacity="0.${ring[1]}"/>`);
  }

  const stroke = FINISH_STROKE[t.Finish] ?? 3;
  const step = Math.trunc(360 / t.Symmetry);
  for (let s = 0; s < t.Symmetry; s++) {
    w(`<g transform="rotate(${s * step} 256 256)">`);
    for (let e = 0; e < t.Elements; e++) {
      const pick3 = r.intn(3);
      const color = pick3 === 1 ? p.c2 : pick3 === 2 ? p.ink : p.c1;
      const x = 96 + r.intn(320);
      const y = 96 + r.intn(320);
      const size = 12 + r.intn(70);
      let opacity = 40 + r.intn(55);
      if (t.Finish === "Glow" || t.Finish === "Foil") opacity = 55 + r.intn(40);
      const o = `opacity="0.${opacity}"`;
      const sz2 = Math.trunc(size / 2);
      const sz3 = Math.trunc(size / 3);
      switch (t.Shape) {
        case "Orbit":
          w(`<circle cx="${x}" cy="${y}" r="${size}" fill="none" stroke="${color}" stroke-width="${stroke}" ${o}/>`);
          break;
        case "Lattice":
          w(`<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="${stroke - 1}" ${o}/>`);
          break;
        case "Bloom":
          w(`<circle cx="${x}" cy="${y}" r="${sz2}" fill="${color}" ${o}/>`);
          break;
        case "Shard":
          w(`<polygon points="${x},${y} ${x + size},${y + sz2} ${x + sz3},${y + size}" fill="${color}" ${o}/>`);
          break;
        case "Weave":
          w(`<line x1="${x}" y1="${y}" x2="${x + size}" y2="${y + sz3}" stroke="${color}" stroke-width="${stroke}" ${o}/>`);
          w(`<line x1="${x + size}" y1="${y}" x2="${x}" y2="${y + sz3}" stroke="${color}" stroke-width="${stroke}" ${o}/>`);
          break;
        case "Rift":
          w(`<path d="M${x} ${y} l ${sz2} ${-sz3} l ${sz3} ${size} l ${sz2} ${-sz2}" fill="none" stroke="${color}" stroke-width="${stroke}" ${o}/>`);
          break;
        default:
          w(`<path d="M${x} ${y} q ${size} ${-size} ${size * 2} 0" fill="none" stroke="${color}" stroke-width="${stroke}" ${o}/>`);
      }
    }
    w(`</g>`);
  }

  switch (t.Frame) {
    case "Thin":
      w(`<rect x="12" y="12" width="488" height="488" fill="none" stroke="${p.ink}" stroke-width="2" opacity="0.55"/>`);
      break;
    case "Double":
      w(`<rect x="10" y="10" width="492" height="492" fill="none" stroke="${p.ink}" stroke-width="3" opacity="0.60"/>`);
      w(`<rect x="24" y="24" width="464" height="464" fill="none" stroke="${p.c2}" stroke-width="1" opacity="0.45"/>`);
      break;
    case "Ornate":
      w(`<rect x="8" y="8" width="496" height="496" fill="none" stroke="${p.ink}" stroke-width="4" opacity="0.70"/>`);
      w(`<rect x="22" y="22" width="468" height="468" fill="none" stroke="${p.c2}" stroke-width="2" opacity="0.55"/>`);
      for (const [cx, cy] of [[8, 8], [504, 8], [8, 504], [504, 504]] as const) {
        w(`<circle cx="${cx}" cy="${cy}" r="10" fill="none" stroke="${p.c1}" stroke-width="3" opacity="0.80"/>`);
      }
      break;
  }
  w(`</svg>`);
  return out.join("");
}
