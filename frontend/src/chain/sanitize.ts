/**
 * Sanitizers for chain-supplied content.
 *
 * Artwork is engine output written by arbitrary artists, so it is treated
 * as hostile: it is parsed, rebuilt from an element/attribute whitelist,
 * and only then shown — and even then only inside `<img>` (no script can
 * run there). Anything that is not a well-formed SVG under the size cap is
 * rejected and the UI shows a neutral placeholder.
 */

export const MAX_SVG_BYTES = 64 * 1024;

const SVG_NS = "http://www.w3.org/2000/svg";

const ELEMENTS = new Set([
  "svg", "g", "defs", "title", "desc", "symbol", "use",
  "rect", "circle", "ellipse", "line", "polyline", "polygon", "path", "text", "tspan",
  "lineargradient", "radialgradient", "stop", "clippath", "mask", "pattern",
  "filter", "fegaussianblur", "feoffset", "feblend", "fecolormatrix", "femerge", "femergenode",
  "feturbulence", "fedisplacementmap", "fecomposite", "feflood",
]);

const ATTRIBUTES = new Set([
  "xmlns", "viewbox", "width", "height", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry",
  "d", "points", "transform", "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width",
  "stroke-opacity", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "stroke-dashoffset",
  "opacity", "id", "offset", "stop-color", "stop-opacity", "gradientunits", "gradienttransform",
  "spreadmethod", "fx", "fy", "clip-path", "clip-rule", "mask", "filter", "preserveaspectratio",
  "patternunits", "patterntransform", "font-size", "font-family", "font-weight", "text-anchor",
  "dominant-baseline", "letter-spacing", "stddeviation", "dx", "dy", "in", "in2", "result", "mode",
  "type", "values", "basefrequency", "numoctaves", "seed", "scale", "xchannelselector",
  "ychannelselector", "operator", "k1", "k2", "k3", "k4", "flood-color", "flood-opacity",
  "href", "xlink:href", "mix-blend-mode", "vector-effect", "paint-order", "shape-rendering",
]);

/** `url(#id)` is the only url() form allowed; anything external leaks the viewer's IP. */
const URL_REF = /url\(\s*['"]?([^)'"]*)['"]?\s*\)/gi;
const LOCAL_REF = /^#[A-Za-z_][\w.-]*$/;

function attrIsSafe(name: string, value: string): boolean {
  if (!ATTRIBUTES.has(name)) return false;
  if (/[<>]/.test(value)) return false;
  if (name === "href" || name === "xlink:href") return LOCAL_REF.test(value.trim());
  for (const m of value.matchAll(URL_REF)) {
    if (!LOCAL_REF.test((m[1] ?? "").trim())) return false;
  }
  // CSS image functions load bare URLs without url() (review J-4): image(), image-set(), cross-fade(), element().
  if (/\b(image-set|image|cross-fade|element)\s*\(/i.test(value)) return false;
  return !/(javascript|vbscript|data)\s*:/i.test(value) && !/expression\s*\(/i.test(value);
}

export type SanitizeResult = { ok: true; svg: string; removed: number } | { ok: false; reason: string };

/** Rebuilds `svgText` keeping only whitelisted elements and attributes. */
export function sanitizeSvg(svgText: string): SanitizeResult {
  if (new TextEncoder().encode(svgText).length > MAX_SVG_BYTES) return { ok: false, reason: "too large" };
  if (/<!DOCTYPE|<!ENTITY/i.test(svgText)) return { ok: false, reason: "doctype/entities are not allowed" };

  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const root = doc.documentElement;
  if (doc.getElementsByTagName("parsererror").length > 0 || root.localName !== "svg" || root.namespaceURI !== SVG_NS) {
    return { ok: false, reason: "not a well-formed SVG document" };
  }

  let removed = 0;
  const clean = (el: Element): Element | null => {
    if (el.namespaceURI !== SVG_NS || !ELEMENTS.has(el.localName.toLowerCase())) {
      removed++;
      return null;
    }
    const out = doc.createElementNS(SVG_NS, el.localName);
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (attrIsSafe(name, attr.value)) out.setAttribute(attr.name, attr.value);
      else removed++;
    }
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 1) {
        const c = clean(child as Element);
        if (c) out.appendChild(c);
      } else if (child.nodeType === 3) {
        out.appendChild(doc.createTextNode(child.textContent ?? ""));
      }
      // comments, CDATA and processing instructions are dropped
    }
    return out;
  };

  const cleaned = clean(root);
  if (!cleaned) return { ok: false, reason: "root element rejected" };
  const over = renderBudgetIssue(cleaned);
  if (over) return { ok: false, reason: over };
  cleaned.setAttribute("xmlns", SVG_NS);
  return { ok: true, svg: new XMLSerializer().serializeToString(cleaned), removed };
}

/**
 * Render budget. A small file can still ask the browser for a huge amount of
 * work: `<use>` chains double per level (30 levels of two `<use>` each in
 * ~1.6 KB ask for 2^30 shapes), and filters can be given huge regions or many
 * octaves. Every page that shows art would hang, so such art is refused and
 * shown as the neutral placeholder. The limits sit far above what any
 * platform engine draws (sanitize.test.ts checks every engine's samples).
 */
export const MAX_RENDER_NODES = 20_000;
export const MAX_USE_DEPTH = 8;
export const MAX_FILTER_PRIMITIVES = 64;
export const MAX_NUM_OCTAVES = 10;
/** Filter region bounds (fractions of the bounding box; filterUnits is not allowed, so always objectBoundingBox). */
const MAX_FILTER_OFFSET = 1;
const MAX_FILTER_SIZE = 3;

function fraction(v: string | null): number | null {
  if (v === null) return null;
  const t = v.trim();
  const n = Number.parseFloat(t);
  if (!Number.isFinite(n)) return null;
  return t.endsWith("%") ? n / 100 : n;
}

function hrefTarget(el: Element): string | null {
  const h = (el.getAttribute("href") ?? el.getAttribute("xlink:href") ?? "").trim();
  return h.startsWith("#") ? h.slice(1) : null;
}

/** Why this (already whitelisted) tree is too costly to render, or null. Exported for tests. */
export function renderBudgetIssue(root: Element): string | null {
  const all = [root, ...Array.from(root.getElementsByTagName("*"))];
  const byId = new Map<string, Element>();
  let primitives = 0;
  for (const el of all) {
    const id = el.getAttribute("id");
    if (id && !byId.has(id)) byId.set(id, el); // first one wins, as getElementById
    const name = el.localName.toLowerCase();
    if (name.startsWith("fe") && name !== "femergenode") primitives++;
    if (name === "filter") {
      const x = fraction(el.getAttribute("x"));
      const y = fraction(el.getAttribute("y"));
      const w = fraction(el.getAttribute("width"));
      const h = fraction(el.getAttribute("height"));
      if ((x !== null && Math.abs(x) > MAX_FILTER_OFFSET) || (y !== null && Math.abs(y) > MAX_FILTER_OFFSET)) return "filter region too large";
      if ((w !== null && w > MAX_FILTER_SIZE) || (h !== null && h > MAX_FILTER_SIZE)) return "filter region too large";
    }
    if (name === "feturbulence") {
      const o = Number.parseFloat(el.getAttribute("numOctaves") ?? el.getAttribute("numoctaves") ?? "1");
      if (Number.isFinite(o) && o > MAX_NUM_OCTAVES) return "too many turbulence octaves";
    }
  }
  if (primitives > MAX_FILTER_PRIMITIVES) return "too many filter primitives";
  const cost = renderCost(root, byId);
  if (cost.cycle) return "<use> reference cycle";
  if (cost.depth > MAX_USE_DEPTH) return "<use> nesting too deep";
  if (cost.nodes > MAX_RENDER_NODES) return "too many shapes to draw";
  return null;
}

/** Rendered nodes and <use> nesting of a tree (saturates just above MAX_RENDER_NODES). Exported for tests. */
export function renderCost(root: Element, ids?: Map<string, Element>): { nodes: number; depth: number; cycle: boolean } {
  let byId = ids;
  if (!byId) {
    byId = new Map();
    for (const el of [root, ...Array.from(root.getElementsByTagName("*"))]) {
      const id = el.getAttribute("id");
      if (id && !byId.has(id)) byId.set(id, el);
    }
  }
  const lookup = byId;
  // Rendered nodes: each element counts 1 plus its children; a <use> also counts its target's subtree.
  const CAP = MAX_RENDER_NODES + 1; // saturate, so chains never overflow
  const memo = new Map<Element, { nodes: number; depth: number }>();
  const active = new Set<Element>();
  let cycle = false;
  const visit = (el: Element): { nodes: number; depth: number } => {
    const hit = memo.get(el);
    if (hit) return hit;
    if (active.has(el)) {
      cycle = true;
      return { nodes: CAP, depth: MAX_USE_DEPTH + 1 };
    }
    active.add(el);
    let nodes = 1;
    let depth = 0;
    for (const child of Array.from(el.children)) {
      const c = visit(child);
      nodes = Math.min(CAP, nodes + c.nodes);
      depth = Math.max(depth, c.depth);
      if (cycle) break;
    }
    if (!cycle && el.localName.toLowerCase() === "use") {
      const id = hrefTarget(el);
      const target = id === null ? undefined : lookup.get(id);
      if (target) {
        const t = visit(target);
        nodes = Math.min(CAP, nodes + t.nodes);
        depth = Math.max(depth, t.depth + 1);
      }
    }
    active.delete(el);
    const out = { nodes, depth };
    memo.set(el, out);
    return out;
  };
  // Shapes inside <defs>/<symbol> render only through <use>; visiting from the root counts them once more, which errs on the safe side.
  const total = visit(root);
  return { ...total, cycle };
}

const SVG_DATA_URI = /^data:image\/svg\+xml;base64,([A-Za-z0-9+/]+={0,2})$/;

/** Decodes a `data:image/svg+xml;base64,` URI. Any other scheme is refused. */
export function decodeSvgDataUri(uri: string): string | null {
  const m = SVG_DATA_URI.exec(uri.trim());
  if (!m?.[1]) return null;
  try {
    const bin = atob(m[1]);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function svgToDataUri(svg: string): string {
  const bytes = new TextEncoder().encode(svg);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return `data:image/svg+xml;base64,${btoa(bin)}`;
}

/**
 * The same artwork appears on several screens (gallery, token, reveal grid);
 * sanitizing is deterministic, so results are memoized (bounded).
 */
const memo = new Map<string, string | null>();
const MEMO_MAX = 400;

function remember(key: string, compute: () => string | null): string | null {
  const hit = memo.get(key);
  if (hit !== undefined) return hit;
  const value = compute();
  if (memo.size >= MEMO_MAX) memo.delete(memo.keys().next().value!);
  memo.set(key, value);
  return value;
}

/** Sanitized, re-encoded image URI for chain art, or null when it must not be shown. */
export function safeArtUri(uri: string): string | null {
  return remember(uri, () => {
    const svg = decodeSvgDataUri(uri);
    if (svg === null) return null;
    const res = sanitizeSvg(svg);
    return res.ok ? svgToDataUri(res.svg) : null;
  });
}

// Bidi overrides/isolates and C0/C1 controls (tab and newline allowed).
const SUSPICIOUS = new RegExp(
  "[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f-\\u009f\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069\\u2028\\u2029]",
  "g",
);

/** Strips characters that can disguise text, and reports whether any were found. */
export function inspectText(s: string): { text: string; suspicious: boolean } {
  const text = s.replace(SUSPICIOUS, "");
  return { text, suspicious: text.length !== s.length };
}

/** Sanitized data URI for SVG text, or null when it fails the whitelist. */
export function safeSvgUri(svg: string): string | null {
  return remember(svg, () => {
    const res = sanitizeSvg(svg);
    return res.ok ? svgToDataUri(res.svg) : null;
  });
}
