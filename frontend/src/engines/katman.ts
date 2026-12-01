/**
 * LOCAL PREVIEW ONLY — a TypeScript port of the Katman engine
 * (realms/p/<ns>/sinopia/art/katman/v1, katman.gno + demo.gno) and of what its
 * adapter (realms/r/<ns>/sinopia/engines/katman) does with a store kit.
 *
 * Katman is Sinopia's open PFP tool engine: an artist uploads trait layers
 * (SVG parts with rarity weights) to a sealed assets/v1 store; at reveal the
 * chain draws one part per layer from each token's seed (by weight) and stacks
 * them. A palette can ink every layer (`currentColor`) per token over a paper.
 * Params `{"store":0,…}` (and "") is the built-in demo kit — the jug characters.
 *
 * Byte-identical with the Gno engine: the RNG is uint64 (BigInt), everything
 * else is string concatenation. Golden vectors in katman.test.ts are asserted
 * by katman_test.gno as well. `render(seed, params)` covers the demo kit only;
 * a store kit needs its parts (`kitSvg` / `kitTraits` with a `KatmanKit`
 * loaded from assets/v1, see docs/engines/katman.md "Integration").
 */

export interface KitPart {
  name: string;
  weight: number;
  /** Inner SVG (between the root tag and the final </svg>); "" = the layer stays empty. */
  inner: string;
}
export interface KitLayer {
  name: string;
  parts: readonly KitPart[];
}
interface Palette {
  name: string;
  /** "" = no paper rect. */
  paper: string;
  /** Eight inks; none for Kit Colours. */
  inks: readonly string[];
}

/** katman.gno limits. */
export const KATMAN_LIMITS = {
  maxLayers: 8,
  maxPartsPerLayer: 64,
  maxParts: 128,
  maxKitBytes: 262_144,
  maxSvgBytes: 28_672,
  maxCanvas: 4096,
  maxStore: 999_999_999,
  demoCanvas: 400,
} as const;

/** katman.gno ParamsSchema, byte for byte. */
export const KATMAN_PARAMS_SCHEMA =
  `{"type":"object","properties":{` +
  `"store":{"type":"integer","title":"Part store (0 = demo kit)","minimum":0,"maximum":999999999,"default":0},` +
  `"palette":{"type":"string","title":"Palette","enum":["Terracotta","Riso","Iznik","Sea Glass","Dusk",` +
  `"Sinopia","Mono","Kit Colours"],"default":"Terracotta"}}}`;

/** Canonical form of the defaults; renders exactly like "". */
export const KATMAN_DEFAULT_PARAMS = `{"store":0,"palette":"Terracotta"}`;

/** Index of "Kit Colours" (no paper, no inks). */
export const PALETTE_KIT = 7;

// --- generated from the Katman kit source; katman.gno's demo.gno holds the same literals ---
const DEMO_LAYERS: readonly KitLayer[] = [
  { name: "Ground", parts: [
    { name: "Sun Disc", weight: 30, inner: "<circle cx=\"200\" cy=\"200\" r=\"152\" fill=\"currentColor\"/><circle cx=\"200\" cy=\"200\" r=\"136\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".3\" stroke-width=\"3\" stroke-dasharray=\"2 9\" stroke-linecap=\"round\"/>" },
    { name: "Bands", weight: 25, inner: "<path d=\"M0 58h400v40H0zM0 168h400v40H0zM0 278h400v40H0z\" fill=\"currentColor\"/><path d=\"M0 116h400M0 226h400M0 336h400\" stroke=\"currentColor\" stroke-width=\"3\" stroke-opacity=\".5\"/>" },
    { name: "Arch", weight: 25, inner: "<path d=\"M64 400V214a136 136 0 0 1 272 0v186z\" fill=\"currentColor\"/><path d=\"M88 400V218a112 112 0 0 1 224 0v182\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".3\" stroke-width=\"3\"/>" },
    { name: "Polka", weight: 12, inner: "<g fill=\"currentColor\"><circle cx=\"50\" cy=\"50\" r=\"10\"/><circle cx=\"150\" cy=\"50\" r=\"10\"/><circle cx=\"250\" cy=\"50\" r=\"10\"/><circle cx=\"350\" cy=\"50\" r=\"10\"/><circle cx=\"50\" cy=\"150\" r=\"10\"/><circle cx=\"150\" cy=\"150\" r=\"10\"/><circle cx=\"250\" cy=\"150\" r=\"10\"/><circle cx=\"350\" cy=\"150\" r=\"10\"/><circle cx=\"50\" cy=\"250\" r=\"10\"/><circle cx=\"150\" cy=\"250\" r=\"10\"/><circle cx=\"250\" cy=\"250\" r=\"10\"/><circle cx=\"350\" cy=\"250\" r=\"10\"/><circle cx=\"50\" cy=\"350\" r=\"10\"/><circle cx=\"150\" cy=\"350\" r=\"10\"/><circle cx=\"250\" cy=\"350\" r=\"10\"/><circle cx=\"350\" cy=\"350\" r=\"10\"/><circle cx=\"100\" cy=\"100\" r=\"6\"/><circle cx=\"200\" cy=\"100\" r=\"6\"/><circle cx=\"300\" cy=\"100\" r=\"6\"/><circle cx=\"100\" cy=\"200\" r=\"6\"/><circle cx=\"200\" cy=\"200\" r=\"6\"/><circle cx=\"300\" cy=\"200\" r=\"6\"/><circle cx=\"100\" cy=\"300\" r=\"6\"/><circle cx=\"200\" cy=\"300\" r=\"6\"/><circle cx=\"300\" cy=\"300\" r=\"6\"/></g>" },
    { name: "Plain", weight: 8, inner: "" },
  ] },
  { name: "Body", parts: [
    { name: "Jar", weight: 35, inner: "<ellipse cx=\"200\" cy=\"374\" rx=\"112\" ry=\"11\" fill=\"#2a1d17\" fill-opacity=\".16\"/><path d=\"M150 130h100v26q72 36 64 124q-8 84-114 84T86 280q-8-88 64-124z\" fill=\"currentColor\" stroke=\"#2a1d17\" stroke-width=\"6\" stroke-linejoin=\"round\"/><path d=\"M150 156h100\" stroke=\"#2a1d17\" stroke-width=\"5\"/><path d=\"M112 262q4-56 50-86\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".45\" stroke-width=\"10\" stroke-linecap=\"round\"/>" },
    { name: "Amphora", weight: 25, inner: "<ellipse cx=\"200\" cy=\"392\" rx=\"64\" ry=\"11\" fill=\"#2a1d17\" fill-opacity=\".16\"/><path d=\"M170 96h60v42q64 40 54 140q-8 72-84 112q-76-40-84-112q-10-100 54-140z\" fill=\"currentColor\" stroke=\"#2a1d17\" stroke-width=\"6\" stroke-linejoin=\"round\"/><path d=\"M170 138h60\" stroke=\"#2a1d17\" stroke-width=\"5\"/><path d=\"M138 268q0-62 40-102\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".45\" stroke-width=\"10\" stroke-linecap=\"round\"/>" },
    { name: "Pot", weight: 25, inner: "<ellipse cx=\"200\" cy=\"366\" rx=\"116\" ry=\"11\" fill=\"#2a1d17\" fill-opacity=\".16\"/><path d=\"M130 160h140q66 54 46 140q-18 58-116 58T84 300q-20-86 46-140z\" fill=\"currentColor\" stroke=\"#2a1d17\" stroke-width=\"6\" stroke-linejoin=\"round\"/><ellipse cx=\"200\" cy=\"160\" rx=\"74\" ry=\"9\" fill=\"currentColor\" stroke=\"#2a1d17\" stroke-width=\"5\"/><path d=\"M106 286q-2-58 40-104\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".45\" stroke-width=\"10\" stroke-linecap=\"round\"/>" },
    { name: "Pitcher", weight: 15, inner: "<ellipse cx=\"200\" cy=\"374\" rx=\"104\" ry=\"11\" fill=\"#2a1d17\" fill-opacity=\".16\"/><path d=\"M242 120l30-16-10 34\" fill=\"currentColor\" stroke=\"#2a1d17\" stroke-width=\"6\" stroke-linejoin=\"round\"/><path d=\"M158 118h84l-8 34q78 38 72 128q-6 84-106 86q-100-2-106-86q-6-90 72-128z\" fill=\"currentColor\" stroke=\"#2a1d17\" stroke-width=\"6\" stroke-linejoin=\"round\"/><path d=\"M114 270q0-60 48-100\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".45\" stroke-width=\"10\" stroke-linecap=\"round\"/>" },
  ] },
  { name: "Glaze", parts: [
    { name: "Zigzag", weight: 30, inner: "<path d=\"M136 302l22-16 22 16 22-16 22 16 22-16 22 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"8\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>" },
    { name: "Dots", weight: 28, inner: "<path d=\"M148 300h.1M174 316h.1M200 300h.1M226 316h.1M252 300h.1\" stroke=\"currentColor\" stroke-width=\"16\" stroke-linecap=\"round\"/>" },
    { name: "Wave", weight: 22, inner: "<path d=\"M136 306q16-18 32 0t32 0 32 0 32 0\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"9\" stroke-linecap=\"round\"/>" },
    { name: "Twin Bands", weight: 12, inner: "<path d=\"M140 292h120M140 320h120\" stroke=\"currentColor\" stroke-width=\"7\" stroke-linecap=\"round\"/>" },
    { name: "Bare", weight: 8, inner: "" },
  ] },
  { name: "Face", parts: [
    { name: "Happy", weight: 30, inner: "<g fill=\"#e07a5f\" fill-opacity=\".45\"><ellipse cx=\"154\" cy=\"244\" rx=\"12\" ry=\"7\"/><ellipse cx=\"246\" cy=\"244\" rx=\"12\" ry=\"7\"/></g><g fill=\"#2a1d17\"><circle cx=\"172\" cy=\"220\" r=\"8\"/><circle cx=\"228\" cy=\"220\" r=\"8\"/></g><path d=\"M178 248q22 20 44 0\" fill=\"none\" stroke=\"#2a1d17\" stroke-width=\"6\" stroke-linecap=\"round\"/>" },
    { name: "Sleepy", weight: 25, inner: "<path d=\"M160 222q12 8 24 0M216 222q12 8 24 0\" fill=\"none\" stroke=\"#2a1d17\" stroke-width=\"6\" stroke-linecap=\"round\"/><circle cx=\"200\" cy=\"252\" r=\"7\" fill=\"#2a1d17\"/>" },
    { name: "Surprised", weight: 18, inner: "<g fill=\"#fff\" stroke=\"#2a1d17\" stroke-width=\"5\"><circle cx=\"172\" cy=\"218\" r=\"14\"/><circle cx=\"228\" cy=\"218\" r=\"14\"/></g><g fill=\"#2a1d17\"><circle cx=\"175\" cy=\"220\" r=\"5\"/><circle cx=\"231\" cy=\"220\" r=\"5\"/><ellipse cx=\"200\" cy=\"256\" rx=\"9\" ry=\"12\"/></g>" },
    { name: "Wink", weight: 15, inner: "<g fill=\"#e07a5f\" fill-opacity=\".45\"><ellipse cx=\"154\" cy=\"244\" rx=\"12\" ry=\"7\"/><ellipse cx=\"246\" cy=\"244\" rx=\"12\" ry=\"7\"/></g><path d=\"M160 222q12-10 24 0M176 246q24 22 48 0\" fill=\"none\" stroke=\"#2a1d17\" stroke-width=\"6\" stroke-linecap=\"round\"/><circle cx=\"228\" cy=\"220\" r=\"8\" fill=\"#2a1d17\"/>" },
    { name: "Grumpy", weight: 12, inner: "<path d=\"M158 204l26 8M242 204l-26 8M180 258h40\" fill=\"none\" stroke=\"#2a1d17\" stroke-width=\"6\" stroke-linecap=\"round\"/><g fill=\"#2a1d17\"><circle cx=\"172\" cy=\"224\" r=\"7\"/><circle cx=\"228\" cy=\"224\" r=\"7\"/></g>" },
  ] },
  { name: "Handle", parts: [
    { name: "Single", weight: 35, inner: "<path d=\"M286 176q78 8 44 100\" fill=\"none\" stroke=\"#2a1d17\" stroke-width=\"18\" stroke-linecap=\"round\"/><path d=\"M286 176q78 8 44 100\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"8\" stroke-linecap=\"round\"/>" },
    { name: "Pair", weight: 30, inner: "<path d=\"M114 176q-78 8-44 100M286 176q78 8 44 100\" fill=\"none\" stroke=\"#2a1d17\" stroke-width=\"18\" stroke-linecap=\"round\"/><path d=\"M114 176q-78 8-44 100M286 176q78 8 44 100\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"8\" stroke-linecap=\"round\"/>" },
    { name: "Ears", weight: 10, inner: "<path d=\"M152 150q-42-8-36 30M248 150q42-8 36 30\" fill=\"none\" stroke=\"#2a1d17\" stroke-width=\"14\" stroke-linecap=\"round\"/><path d=\"M152 150q-42-8-36 30M248 150q42-8 36 30\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6\" stroke-linecap=\"round\"/>" },
    { name: "None", weight: 25, inner: "" },
  ] },
  { name: "Crown", parts: [
    { name: "Flower", weight: 25, inner: "<path d=\"M200 130V70\" stroke=\"#4f7a3a\" stroke-width=\"6\"/><g fill=\"currentColor\" stroke=\"#2a1d17\" stroke-width=\"4\"><circle cx=\"200\" cy=\"52\" r=\"14\"/><circle cx=\"182\" cy=\"68\" r=\"14\"/><circle cx=\"218\" cy=\"68\" r=\"14\"/></g><circle cx=\"200\" cy=\"64\" r=\"7\" fill=\"#f2cc8f\"/>" },
    { name: "Lid", weight: 25, inner: "<ellipse cx=\"200\" cy=\"124\" rx=\"62\" ry=\"14\" fill=\"currentColor\" stroke=\"#2a1d17\" stroke-width=\"5\"/><circle cx=\"200\" cy=\"104\" r=\"11\" fill=\"currentColor\" stroke=\"#2a1d17\" stroke-width=\"5\"/>" },
    { name: "Steam", weight: 20, inner: "<path d=\"M180 110q-16-20 0-40t0-40M220 110q-16-20 0-40t0-40\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"7\" stroke-linecap=\"round\"/>" },
    { name: "Sprout", weight: 18, inner: "<path d=\"M200 128V84\" stroke=\"#4f7a3a\" stroke-width=\"6\" stroke-linecap=\"round\"/><path d=\"M200 100q-32-2-38-30q32-2 38 30zM200 92q30-4 36-30q-32 0-36 30z\" fill=\"currentColor\" stroke=\"#2a1d17\" stroke-width=\"4\" stroke-linejoin=\"round\"/>" },
    { name: "Bird", weight: 12, inner: "<path d=\"M176 120q4-34 40-30q18-14 26 4l-14 6q4 20-26 22z\" fill=\"currentColor\" stroke=\"#2a1d17\" stroke-width=\"5\" stroke-linejoin=\"round\"/><path d=\"M194 104q10 8 22 0\" fill=\"none\" stroke=\"#2a1d17\" stroke-width=\"4\" stroke-linecap=\"round\"/><circle cx=\"226\" cy=\"98\" r=\"3\" fill=\"#2a1d17\"/>" },
  ] },
];

const PALETTES: readonly Palette[] = [
  { name: "Terracotta", paper: "#f6efe3", inks: ["#e07a5f", "#3d405b", "#81b29a", "#f2cc8f", "#6d597a", "#b56576", "#5e8c9a", "#c9a227"] },
  { name: "Riso", paper: "#f4ede0", inks: ["#ff48b0", "#0078bf", "#ffe14a", "#00a95c", "#ff6c2f", "#765ba7", "#5ec8e5", "#f15060"] },
  { name: "Iznik", paper: "#f7f3ea", inks: ["#1f5fa8", "#2a9d8f", "#c8102e", "#e9c46a", "#264653", "#6fb7d6", "#b5432c", "#3a7d44"] },
  { name: "Sea Glass", paper: "#eef3ef", inks: ["#7fb7be", "#bc4b51", "#5b8e7d", "#f4e285", "#8cb369", "#3c6e71", "#e7b7a3", "#d3a588"] },
  { name: "Dusk", paper: "#262338", inks: ["#f2a65a", "#e85d75", "#8d5a97", "#5bc0be", "#f9dc5c", "#c3bef7", "#ee6c4d", "#6c91c2"] },
  { name: "Sinopia", paper: "#efe4cc", inks: ["#b5432c", "#2e4a3a", "#d9a441", "#7a2e1f", "#4a6670", "#c97b5a", "#8c6d46", "#e3c08d"] },
  { name: "Mono", paper: "#f2f0eb", inks: ["#1c1c1c", "#4a4a4a", "#7a7a7a", "#a8a8a8", "#d0d0d0", "#2f2f2f", "#5e5e5e", "#8f8f8f"] },
  { name: "Kit Colours", paper: "", inks: [] },
];
// --- end generated ---

export const KATMAN_TRAIT_TYPES: readonly string[] = DEMO_LAYERS.map((l) => l.name);
export const KATMAN_PALETTE_NAMES: readonly string[] = PALETTES.map((p) => p.name);

export interface KatmanConfig {
  /** assets/v1 store id; 0 = the demo kit. */
  store: number;
  /** Index into the palettes. */
  palette: number;
}

const PARAMS_ERROR = `katman: params must be "" or {"store":<0..999999999>,"palette":<enum>} without spaces`;

/** katman.gno ParseParams: "" or the canonical JSON Studio sends, nothing else. */
export function parseKatmanParams(params: string): KatmanConfig {
  const cfg: KatmanConfig = { store: 0, palette: 0 };
  if (params === "") return cfg;
  const pre = `{"store":`, mid = `,"palette":"`, post = `"}`;
  if (!params.startsWith(pre) || !params.endsWith(post) || params.length < pre.length + post.length) throw new Error(PARAMS_ERROR);
  const rest = params.slice(pre.length, params.length - post.length);
  const k = rest.indexOf(mid);
  if (k < 1 || k > 9) throw new Error(PARAMS_ERROR);
  const digits = rest.slice(0, k), name = rest.slice(k + mid.length);
  if (!/^(0|[1-9][0-9]*)$/.test(digits)) throw new Error(PARAMS_ERROR);
  const i = PALETTES.findIndex((p) => p.name === name);
  if (i < 0) throw new Error(PARAMS_ERROR);
  return { store: Number(digits), palette: i };
}

/** katman.gno ValidateParams (syntax only; whether a store kit is usable is the adapter's call). */
export function validateKatmanParams(params: string): boolean {
  try {
    parseKatmanParams(params);
    return true;
  } catch {
    return false;
  }
}

/** The canonical params string for a store and palette (what Studio / the wizard sends). */
export function katmanParams(store: number, palette: string): string {
  return JSON.stringify({ store, palette });
}

// ---------------------------------------------------------------------------
// RNG: FNV-1a + splitmix64, the stream of every Sinopia engine.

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
}

/** katman.gno Draw: per layer a point 0..totals[k]-1 on its weight line (one draw per layer). */
export function draw(seed: string, totals: readonly number[]): number[] {
  const r = new Rng(seed + "|katman|parts");
  return totals.map((t) => {
    const v = r.next();
    return t > 0 ? Number(v % BigInt(t)) : 0;
  });
}

/** katman.gno Pick: the drawn part index of every layer, by weight. */
export function pick(seed: string, weights: readonly (readonly number[])[]): number[] {
  const at = draw(seed, weights.map((ws) => ws.reduce((s, w) => s + w, 0)));
  return weights.map((ws, k) => {
    let x = at[k]!;
    for (let i = 0; i < ws.length; i++) {
      if (x < ws[i]!) return i;
      x -= ws[i]!;
    }
    return ws.length - 1;
  });
}

/** katman.gno Inks: the palette's inks shuffled per token; layer k takes the (k mod 8)-th. null for Kit Colours. */
export function inks(seed: string, palette: number, n: number): string[] | null {
  const p = PALETTES[palette]!;
  const m = p.inks.length;
  if (m === 0) return null;
  const order = Array.from({ length: m }, (_, i) => i);
  const r = new Rng(seed + "|katman|inks");
  for (let i = m - 1; i > 0; i--) {
    const j = r.intn(i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return Array.from({ length: n }, (_, k) => p.inks[order[k % m]!]!);
}

const ROOT_PREFIX = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 `;

/** The one root tag of every part of a w x h kit, and of every composed token. */
export function kitRoot(w: number, h: number): string {
  return `${ROOT_PREFIX}${w} ${h}">`;
}

/** katman.gno ParseRoot: exactly kitRoot(w, h) with canonical decimals 1..4096, else null. */
export function parseKitRoot(svg: string): { root: string; w: number; h: number } | null {
  if (!svg.startsWith(ROOT_PREFIX)) return null;
  const m = /^([1-9][0-9]{0,3}) ([1-9][0-9]{0,3})">/.exec(svg.slice(ROOT_PREFIX.length));
  if (!m) return null;
  const w = Number(m[1]), h = Number(m[2]);
  if (w > KATMAN_LIMITS.maxCanvas || h > KATMAN_LIMITS.maxCanvas) return null;
  return { root: ROOT_PREFIX + m[0], w, h };
}

/** katman.gno Inner: the content between root and the final </svg>, or null. */
export function kitInner(svg: string, root: string): string | null {
  if (svg.length < root.length + 6 || !svg.startsWith(root) || !svg.endsWith("</svg>")) return null;
  return svg.slice(root.length, svg.length - 6);
}

function compose(root: string, w: number, h: number, palette: number, layerInks: string[] | null, inners: readonly string[]): string {
  let s = root;
  const paper = PALETTES[palette]!.paper;
  if (paper !== "") s += `<rect width="${w}" height="${h}" fill="${paper}"/>`;
  inners.forEach((inner, k) => {
    if (inner === "") return;
    s += layerInks ? `<g color="${layerInks[k]}">` : "<g>";
    s += inner + "</g>";
  });
  return s + "</svg>";
}

/** katman.gno ComposeParts: parts[k] = the whole file of layer k's drawn part ("" = none). */
export function composeParts(seed: string, palette: number, parts: readonly string[]): string {
  let canvas: { root: string; w: number; h: number } | null = null;
  for (const p of parts) {
    canvas = parseKitRoot(p);
    if (canvas) break;
  }
  const c = canvas ?? { root: kitRoot(KATMAN_LIMITS.demoCanvas, KATMAN_LIMITS.demoCanvas), w: KATMAN_LIMITS.demoCanvas, h: KATMAN_LIMITS.demoCanvas };
  const inners = parts.map((p) => kitInner(p, c.root) ?? "");
  return compose(c.root, c.w, c.h, palette, inks(seed, palette, parts.length), inners);
}

/** katman.gno WorstBytes: the largest token a kit composes; maxInner[k] = the largest inner part of layer k (bytes). */
export function worstBytes(root: string, w: number, h: number, palette: number, maxInner: readonly number[]): number {
  let n = byteLength(root) + 6;
  const p = PALETTES[palette]!;
  if (p.paper !== "") n += byteLength(`<rect width="${w}" height="${h}" fill="${p.paper}"/>`);
  const open = p.inks.length > 0 ? `<g color="#000000">`.length : 3;
  for (const m of maxInner) if (m > 0) n += open + m + 4;
  return n;
}

const byteLength = (s: string) => new TextEncoder().encode(s).length;

// ---------------------------------------------------------------------------
// Demo kit (params store 0).

const DEMO_WEIGHTS = DEMO_LAYERS.map((l) => l.parts.map((p) => p.weight));

/** The demo kit's token (katman.gno SVG). */
export function demoSvg(seed: string, palette = 0): string {
  const at = pick(seed, DEMO_WEIGHTS);
  const d = KATMAN_LIMITS.demoCanvas;
  return compose(kitRoot(d, d), d, d, palette, inks(seed, palette, DEMO_LAYERS.length), DEMO_LAYERS.map((l, k) => l.parts[at[k]!]!.inner));
}

export interface Trait {
  trait_type: string;
  value: string;
}

/** The demo kit's traits (katman.gno DemoTraits). */
export function demoTraits(seed: string): Trait[] {
  const at = pick(seed, DEMO_WEIGHTS);
  return DEMO_LAYERS.map((l, k) => ({ trait_type: l.name, value: l.parts[at[k]!]!.name }));
}

function demoConfig(params: string): KatmanConfig {
  const cfg = parseKatmanParams(params);
  if (cfg.store !== 0) throw new Error("katman: a store kit needs its parts (kitSvg / kitTraits)");
  return cfg;
}

/** Render(Input{Seed, Params}) for the demo kit; throws on refused params and on store kits. */
export function katmanSvg(seed: string, params = ""): string {
  return demoSvg(seed, demoConfig(params).palette);
}

/** Traits(Input{…}) for the demo kit, in layer order. */
export function katmanTraits(seed: string, params = ""): Trait[] {
  demoConfig(params);
  return demoTraits(seed);
}

/** "Layer=Part;…" (golden-vector form). */
export function katmanTraitString(seed: string, params = ""): string {
  return katmanTraits(seed, params).map((t) => `${t.trait_type}=${t.value}`).join(";");
}

export function render(seed: string, params = ""): { svg: string; traits: Trait[] } {
  return { svg: katmanSvg(seed, params), traits: katmanTraits(seed, params) };
}

// ---------------------------------------------------------------------------
// Store kits: what the adapter does with assets/v1 (store order = layer order,
// part weight = editions, so Draw's point is a slot and SlotArtwork its part).

export interface KatmanKitPart {
  /** The part's trait value in its layer (assets/v1 value). */
  name: string;
  /** Rarity weight (assets/v1 editions). */
  weight: number;
  /** The whole stored file: kitRoot(w, h) + inner + "</svg>". */
  svg: string;
}
export interface KatmanKit {
  /** Bottom first; layer names = trait types (= the store's tiers and trait types). */
  layers: readonly { name: string; parts: readonly KatmanKitPart[] }[];
}

/** The drawn part index of every layer of a store kit. */
export function kitPick(seed: string, kit: KatmanKit): number[] {
  return pick(seed, kit.layers.map((l) => l.parts.map((p) => p.weight)));
}

/** A store kit's token (adapter Render: Draw → SlotArtwork → ComposeParts). */
export function kitSvg(seed: string, kit: KatmanKit, params: string): string {
  const cfg = parseKatmanParams(params);
  const at = kitPick(seed, kit);
  return composeParts(seed, cfg.palette, kit.layers.map((l, k) => l.parts[at[k]!]?.svg ?? ""));
}

/** A store kit's traits (adapter Traits): layer name = trait type, part name = value. */
export function kitTraits(seed: string, kit: KatmanKit): Trait[] {
  const at = kitPick(seed, kit);
  return kit.layers.map((l, k) => ({ trait_type: l.name, value: l.parts[at[k]!]!.name }));
}
