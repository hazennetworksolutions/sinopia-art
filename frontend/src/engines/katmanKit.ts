import { svgProblem } from "@/chain/assertSvg";
import { sha256Hex } from "@/chain/provenance";
import { checkName, checkText, checkValue, LIMITS, uniqueIgnoringCase, type ArtworkLine } from "@/chain/uploadRules";
import { KATMAN_LIMITS, kitInner, kitRoot, parseKatmanParams, parseKitRoot, worstBytes, type KatmanKit } from "./katman";

/**
 * Katman Create-wizard helpers (docs/engines/katman.md "Create wizard"): turn
 * an artist's layer folders into a kit that the adapter accepts, check it
 * exactly as `katman.CheckKit` / the owner's CreateCollection will, and lay it
 * out as an assets/v1 store (NewStore + AddArtworks lines + AppendBytes files).
 * Pure: no realm reads, no wallet. The chain re-checks everything.
 */

/** One part as the artist dropped it: any SVG export (Illustrator, Figma, Inkscape…). */
export interface DraftPart {
  name: string;
  weight: number;
  svg: string;
}
export interface DraftLayer {
  name: string;
  parts: DraftPart[];
}

/** The id prefix of layer k (0-based): every id a part of that layer defines or references starts with it. */
export const layerPrefix = (k: number) => `k${k}-`;

const ROOT_RE = /^<svg\b[^>]*>/;

/**
 * Normalizes an exported SVG into a kit part of layer k: strips the XML
 * declaration, doctype and comments, replaces the root tag with
 * kitRoot(w, h) (from `viewBox="0 0 W H"`, else integer width/height), and
 * prefixes every id and every #reference with layerPrefix(k), so parts of
 * different layers can never resolve each other's gradients, clips or masks.
 * Returns the part file or the reason it cannot be one (allowlist, canvas).
 */
export function normalizePart(raw: string, k: number): { svg: string; w: number; h: number } | { error: string } {
  let s = raw
    .replace(/^﻿/, "")
    .replace(/<\?xml[\s\S]*?\?>/g, "")
    .replace(/<!DOCTYPE[\s\S]*?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
  const open = ROOT_RE.exec(s);
  if (!open || !s.endsWith("</svg>")) return { error: "not an SVG document (<svg …> … </svg>)" };
  const tag = open[0];
  let w = 0, h = 0;
  const vb = /\sviewBox\s*=\s*["']\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([-\d.]+)[\s,]+([-\d.]+)\s*["']/.exec(tag);
  if (vb) {
    if (Number(vb[1]) !== 0 || Number(vb[2]) !== 0) return { error: "the viewBox must start at 0 0 (move the art to the origin)" };
    w = Number(vb[3]);
    h = Number(vb[4]);
  } else {
    const ww = /\swidth\s*=\s*["'](\d+)(?:px)?["']/.exec(tag), hh = /\sheight\s*=\s*["'](\d+)(?:px)?["']/.exec(tag);
    if (ww && hh) {
      w = Number(ww[1]);
      h = Number(hh[1]);
    }
  }
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > KATMAN_LIMITS.maxCanvas || h > KATMAN_LIMITS.maxCanvas) {
    return { error: `the canvas must be whole pixels, 1..${KATMAN_LIMITS.maxCanvas} per side (viewBox="0 0 W H")` };
  }
  s = s.slice(tag.length, s.length - "</svg>".length);
  const p = layerPrefix(k);
  const pre = (id: string) => (id.startsWith(p) ? id : p + id);
  s = s
    .replace(/(\sid\s*=\s*)(["'])([^"']+)\2/g, (_m, a: string, q: string, id: string) => `${a}${q}${pre(id)}${q}`)
    .replace(/(\s(?:xlink:)?href\s*=\s*)(["'])#([^"']+)\2/g, (_m, a: string, q: string, id: string) => `${a}${q}#${pre(id)}${q}`)
    .replace(/url\(\s*#([^)\s]+)\s*\)/g, (_m, id: string) => `url(#${pre(id)})`);
  const svg = kitRoot(w, h) + s + "</svg>";
  const problem = svgProblem(svg, LIMITS.maxSvgBytes);
  return problem ? { error: problem } : { svg, w, h };
}

/** An empty part for layer k ("None"): unique bytes per layer (assets/v1 refuses two equal files). */
export function emptyPart(k: number, w: number, h: number): string {
  return kitRoot(w, h) + `<g id="${layerPrefix(k)}none"/>` + "</svg>";
}

/** Ids and #references of an inner run that do not start with the layer's prefix (wizard rule; the chain does not scan parts). */
export function foreignIds(inner: string, k: number): string[] {
  const p = layerPrefix(k), out: string[] = [];
  for (const m of inner.matchAll(/\sid\s*=\s*["']([^"']+)["']|href\s*=\s*["']#([^"']+)["']|url\(\s*#([^)\s]+)\s*\)/g)) {
    const id = m[1] ?? m[2] ?? m[3] ?? "";
    if (!id.startsWith(p)) out.push(id);
  }
  return out;
}

const enc = new TextEncoder();
const bytes = (s: string) => enc.encode(s).length;

/**
 * Every reason the chain would refuse this kit under params (katman.CheckKit
 * + assets/v1 limits), plus the wizard's id-namespace rule; [] when it is
 * ready to upload. Parts hold whole files (normalizePart output).
 */
export function kitProblems(kit: KatmanKit, params: string): string[] {
  const out: string[] = [];
  let palette = 0;
  try {
    palette = parseKatmanParams(params).palette;
  } catch (e) {
    return [(e as Error).message];
  }
  const L = kit.layers.length;
  if (L < 1 || L > KATMAN_LIMITS.maxLayers) out.push(`a kit has 1..${KATMAN_LIMITS.maxLayers} layers`);
  const names = kit.layers.map((l) => l.name);
  names.forEach((n) => {
    const e = checkName(n, LIMITS.maxTraitTypeLen, "layer name", { reserved: true });
    if (e) out.push(e);
  });
  if (!uniqueIgnoringCase(names)) out.push("layer names must differ (ignoring case)");
  let parts = 0, total = 0, kitBytes = 0, values = 0;
  let canvas: { root: string; w: number; h: number } | null = null;
  const maxInner = kit.layers.map(() => 0);
  const files = new Set<string>();
  kit.layers.forEach((l, k) => {
    const at = `layer ${l.name}: `;
    if (l.parts.length < 1) out.push(at + "needs at least one part");
    if (l.parts.length > KATMAN_LIMITS.maxPartsPerLayer) out.push(at + `at most ${KATMAN_LIMITS.maxPartsPerLayer} parts`);
    if (l.parts.length > LIMITS.maxDictValues) out.push(at + `at most ${LIMITS.maxDictValues} part names`);
    const seen = new Set<string>();
    for (const p of l.parts) {
      const pat = `${at}part ${p.name}: `;
      parts++;
      values++;
      if (p.name === "") out.push(at + "every part needs a name");
      const ve = checkValue(p.name);
      if (ve) out.push(pat + ve);
      if (seen.has(p.name)) out.push(pat + "two parts of a layer have this name");
      seen.add(p.name);
      if (!Number.isInteger(p.weight) || p.weight < 1 || p.weight > LIMITS.maxEditions) out.push(pat + `weight must be 1..${LIMITS.maxEditions}`);
      else total += p.weight;
      const size = bytes(p.svg);
      kitBytes += size;
      if (size > LIMITS.maxSvgBytes) out.push(pat + `at most ${LIMITS.maxSvgBytes} bytes`);
      if (files.has(p.svg)) out.push(pat + "the same file twice (use the weight instead)");
      files.add(p.svg);
      canvas ??= parseKitRoot(p.svg);
      const inner = canvas ? kitInner(p.svg, canvas.root) : null;
      if (inner === null) {
        out.push(pat + "must be kitRoot(W, H) + … + </svg> on the kit's one canvas (run normalizePart)");
        continue;
      }
      const sp = svgProblem(p.svg, LIMITS.maxSvgBytes);
      if (sp) out.push(pat + sp);
      const foreign = foreignIds(inner, k);
      if (foreign.length) out.push(pat + `ids must start with ${layerPrefix(k)} (found ${foreign.slice(0, 3).join(", ")})`);
      maxInner[k] = Math.max(maxInner[k]!, bytes(inner));
    }
  });
  if (parts > KATMAN_LIMITS.maxParts) out.push(`a kit has at most ${KATMAN_LIMITS.maxParts} parts`);
  if (values > LIMITS.maxStoreValues - 1) out.push(`a kit has at most ${LIMITS.maxStoreValues - 1} part names`);
  if (total > LIMITS.maxSlots) out.push(`the weights add up to ${total}; at most ${LIMITS.maxSlots} in all`);
  if (kitBytes > KATMAN_LIMITS.maxKitBytes) out.push(`the parts hold ${kitBytes} bytes; at most ${KATMAN_LIMITS.maxKitBytes}`);
  const c = canvas as { root: string; w: number; h: number } | null;
  if (c) {
    const worst = worstBytes(c.root, c.w, c.h, palette, maxInner);
    if (worst > KATMAN_LIMITS.maxSvgBytes) out.push(`the largest token would be ${worst} bytes; at most ${KATMAN_LIMITS.maxSvgBytes} (make the largest part of some layer smaller)`);
  }
  return out;
}

/**
 * The assets/v1 store of a kit: NewStore(label, traitTypes, tiers) with
 * tiers = trait types = layer names, then one AddArtworks line per part in
 * layer order (tier = layer, the part's name in its layer's column,
 * editions = weight) and the files for AppendBytes, index for index.
 */
export async function kitStore(kit: KatmanKit, label: string): Promise<{ label: string; traitTypes: string; tiers: string; lines: ArtworkLine[]; files: string[] }> {
  const lt = checkText(label, LIMITS.maxLabelLen);
  if (lt) throw new Error(`label: ${lt}`);
  const names = kit.layers.map((l) => l.name);
  const lines: ArtworkLine[] = [];
  const files: string[] = [];
  for (const [k, l] of kit.layers.entries()) {
    for (const p of l.parts) {
      lines.push({
        kind: "chain", mime: "svg", size: bytes(p.svg), sha256: await sha256Hex(p.svg), cid: "",
        editions: p.weight, tier: l.name, title: p.name, values: names.map((_, j) => (j === k ? p.name : "")),
      });
      files.push(p.svg);
    }
  }
  return { label, traitTypes: names.join("|"), tiers: names.join("|"), lines, files };
}

/**
 * Collector-facing numbers for the wizard: distinct combinations, the
 * chance two given tokens are identical (Σ over combinations of p², =
 * Π over layers of Σ (w/W)²), the expected number of identical pairs in a
 * supply and the chance of at least one (Poisson approximation). Katman does
 * not re-roll duplicates (a token never sees the others), so the wizard warns
 * when duplicates are likely.
 */
export function kitStats(kit: KatmanKit, supply: number): { combinations: number; pairChance: number; expectedPairs: number; anyDuplicate: number } {
  let combinations = 1, pairChance = 1;
  for (const l of kit.layers) {
    combinations *= l.parts.length;
    const W = l.parts.reduce((s, p) => s + p.weight, 0);
    pairChance *= l.parts.reduce((s, p) => s + (p.weight / W) ** 2, 0);
  }
  const expectedPairs = ((supply * (supply - 1)) / 2) * pairChance;
  return { combinations, pairChance, expectedPairs, anyDuplicate: 1 - Math.exp(-expectedPairs) };
}
