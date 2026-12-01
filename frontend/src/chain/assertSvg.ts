/**
 * Exact TypeScript twin of `safe.AssertSVG` (realms/p/safe/v2/svg.gno; same
 * accept/reject set and error texts as safe/v1, first audit M3).
 *
 * The chain runs this check in core (TokenURI, RenderWith, Register, media)
 * and when an on-chain SVG artwork completes, so the wizard runs the same
 * parser before any upload and can give a fix-it hint instead of a reverted
 * transaction. Rules:
 *
 *   - only allowlisted elements and attributes, no namespace prefixes except
 *     xlink:href and the two fixed xmlns declarations;
 *   - attribute values: no control characters, '\', '<', '>' or ':'; href
 *     must be "#id"; url() must be url(#id);
 *   - (v2 only, WP-J J-4) no image(, image-set(, cross-fade( or element( in
 *     any value (Go lower-casing), and mask is exactly "none" or "url(#id)";
 *   - text: printable characters, whitespace and the five XML entities;
 *   - no comments, CDATA, doctype, entities or processing instructions.
 *
 * Like the Gno code it works on UTF-8 bytes: a single table-driven pass
 * (the v2 scanner) that proves ordinary tokens clean, and the v1 checks
 * verbatim for every token it cannot prove clean, so the first error and its
 * text are the chain's; the J-4 check runs on a value after the v1 checks
 * passed it. Golden vectors: docs/test-vectors/svg-v2/ (checked by the Gno
 * test zz_svg_corpus_test.gno against safe/v2, and against safe/v1 with the
 * listed J-4 exceptions).
 *
 * Display does NOT rely on this: art is always rebuilt by sanitizeSvg and
 * shown through <img>. This is for parity with the chain.
 */

/** D4: on-chain SVG cap (media.CheckImage, adapter Manifest.MaxSVGBytes). */
export const MAX_ONCHAIN_SVG_BYTES = 16_384;

const SVG_NS = "http://www.w3.org/2000/svg";
const XLINK_NS = "http://www.w3.org/1999/xlink";

const ELEMENTS = new Set([
  "svg", "g", "defs", "symbol", "use", "title", "desc",
  "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan",
  "linearGradient", "radialGradient", "stop", "clipPath", "mask", "pattern",
  "filter", "feGaussianBlur", "feOffset", "feBlend", "feColorMatrix", "feComposite", "feFlood", "feMerge",
  "feMergeNode", "feMorphology", "feTurbulence", "feDisplacementMap", "feComponentTransfer",
  "feFuncR", "feFuncG", "feFuncB", "feFuncA",
]);

/** The allowlist in svg.gno's svgAttributeList order: the index + 1 is the attribute id. */
const ATTRIBUTE_LIST = [
  "xmlns", "xmlns:xlink", "href", "xlink:href", "d", "points",
  "id", "class", "version", "viewBox", "preserveAspectRatio",
  "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "fx", "fy", "fr",
  "width", "height", "pathLength", "transform",
  "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap",
  "stroke-linejoin", "stroke-dasharray", "stroke-dashoffset", "stroke-miterlimit",
  "opacity", "color", "visibility", "display", "clip-path", "clip-rule", "mask", "filter",
  "shape-rendering", "vector-effect", "paint-order", "mix-blend-mode",
  "font-family", "font-size", "font-weight", "font-style", "text-anchor", "dominant-baseline", "letter-spacing",
  "textLength", "lengthAdjust", "dx", "dy", "rotate", "gradientUnits", "gradientTransform", "spreadMethod",
  "offset", "stop-color", "stop-opacity", "patternUnits", "patternContentUnits", "patternTransform",
  "clipPathUnits", "maskUnits", "maskContentUnits", "filterUnits", "primitiveUnits", "result", "in", "in2",
  "stdDeviation", "mode", "type", "values", "operator", "k1", "k2", "k3", "k4", "radius",
  "flood-color", "flood-opacity", "baseFrequency", "numOctaves", "seed", "stitchTiles", "scale",
  "xChannelSelector", "yChannelSelector", "tableValues", "slope", "intercept", "amplitude", "exponent",
];
const ATTR_ID = new Map(ATTRIBUTE_LIST.map((a, i) => [a, i + 1]));
const ID_XMLNS_XLINK = 2;
const ID_XLINK_HREF = 4;
const ID_MASK = ATTR_ID.get("mask")!;

export class SvgError extends Error {
  constructor(message: string) {
    super(`svg: ${message}`);
    this.name = "SvgError";
  }
}

// --- byte classes (the tables of svg.gno) -----------------------------------------

const LT = 0x3c, GT = 0x3e, AMP = 0x26, SLASH = 0x2f, EQ = 0x3d, DQ = 0x22, SQ = 0x27, SP = 0x20, HASH = 0x23;
const isWs = (c: number) => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d;
const isLetter = (c: number) => (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a);
const isDigit = (c: number) => c >= 0x30 && c <= 0x39;

function table(f: (c: number) => number): Uint8Array {
  const t = new Uint8Array(256);
  for (let c = 0; c < 256; c++) t[c] = f(c);
  return t;
}
/** text: 0 plain, 1 '<', 2 '&', 3 byte >= 0x80, 4 control or DEL (not \t \n \r) */
const TEXT = table((c) => (c === LT ? 1 : c === AMP ? 2 : c >= 0x80 ? 3 : isWs(c) ? 0 : c < 0x20 || c === 0x7f ? 4 : 0));
/** value: 0 plain, 1 '"', 2 "'", 3 'u'/'U'/'(', 4 '&', 5 byte >= 0x80, 6 '<' '>' ':' '\' control DEL */
const VALUE = table((c) =>
  c === DQ ? 1 : c === SQ ? 2 : c === 0x75 || c === 0x55 || c === 0x28 ? 3 : c === AMP ? 4 : c >= 0x80 ? 5
    : c < 0x20 || c === 0x7f || c === LT || c === GT || c === 0x3a || c === 0x5c ? 6 : 0,
);
const NAME_FIRST = table((c) => (isLetter(c) || c === 0x5f || c === 0x3a ? 1 : 0));
const NAME_REST = table((c) => (isLetter(c) || isDigit(c) || c === 0x5f || c === 0x3a || c === 0x2d || c === 0x2e ? 1 : 0));
const SPACE = table((c) => (isWs(c) ? 1 : 0));

const ENTITIES = ["&amp;", "&lt;", "&gt;", "&quot;", "&apos;"].map((e) => Uint8Array.from(e, (ch) => ch.charCodeAt(0)));

function hasAt(b: Uint8Array, i: number, end: number, w: Uint8Array): boolean {
  if (i + w.length > end) return false;
  for (let k = 0; k < w.length; k++) if (b[i + k] !== w[k]) return false;
  return true;
}
const entityAt = (b: Uint8Array, i: number, end: number) => ENTITIES.some((e) => hasAt(b, i, end, e));
const ascii = (b: Uint8Array, start: number, end: number) => String.fromCharCode(...b.subarray(start, end));

// --- the v1 checks, on bytes ------------------------------------------------------

/** v1 checkChars: entities, control characters and (attribute values) '>' in byte order, then C1 controls. */
function checkChars(b: Uint8Array, start: number, end: number, isText: boolean): void {
  for (let i = start; i < end; i++) {
    const c = b[i]!;
    if (c === AMP) {
      if (!entityAt(b, i, end)) throw new SvgError("only &amp; &lt; &gt; &quot; &apos; entities are allowed");
    } else if (c === 0x7f || (c < 0x20 && !(isText && isWs(c)))) {
      throw new SvgError("control characters are not allowed");
    } else if (c === GT && !isText) {
      throw new SvgError("'>' in an attribute value");
    }
  }
  // U+0080..U+009F are C2 80..C2 9F in (valid) UTF-8
  for (let i = start; i + 1 < end; i++) {
    if (b[i] === 0xc2 && b[i + 1]! < 0xa0) throw new SvgError("control characters are not allowed");
  }
}

function isFragment(v: ArrayLike<number>, start: number, end: number): boolean {
  if (end - start < 2 || v[start] !== HASH) return false;
  for (let i = start + 1; i < end; i++) {
    const c = v[i]!;
    if (!(isLetter(c) || isDigit(c) || c === 0x5f || c === 0x2d || c === 0x2e)) return false;
  }
  return true;
}

/**
 * v1's url() rule on Go's strings.ToLower of the value: ASCII lowercases, and
 * the only non-ASCII runes Go lowercases to ASCII are U+0130 → 'i' and
 * U+212A → 'k' (every other rune stays non-ASCII and can only fail a match,
 * so it is kept as a one-unit placeholder).
 */
function urlRefs(b: Uint8Array, start: number, end: number): void {
  const low: number[] = [];
  for (let i = start; i < end; ) {
    const c = b[i]!;
    if (c < 0x80) {
      low.push(c >= 0x41 && c <= 0x5a ? c + 0x20 : c);
      i++;
      continue;
    }
    const len = c >= 0xf0 ? 4 : c >= 0xe0 ? 3 : 2;
    let cp = c & (len === 2 ? 0x1f : len === 3 ? 0x0f : 0x07);
    for (let k = 1; k < len; k++) cp = (cp << 6) | (b[i + k]! & 0x3f);
    low.push(cp === 0x130 ? 0x69 : cp === 0x212a ? 0x6b : 0x80);
    i += len;
  }
  let p = 0;
  for (;;) {
    let k = -1;
    for (let j = p; j + 2 < low.length; j++) {
      if (low[j] === 0x75 && low[j + 1] === 0x72 && low[j + 2] === 0x6c) {
        k = j;
        break;
      }
    }
    if (k < 0) return;
    let r = k + 3;
    while (low[r] === SP) r++;
    if (low[r] !== 0x28) {
      p = k + 3;
      continue;
    }
    r++;
    while (low[r] === SP) r++;
    const e = low.indexOf(0x29, r);
    if (e < 0) throw new SvgError("references must stay inside the document (url(#id))");
    let t = e;
    while (t > r && low[t - 1] === SP) t--;
    if (!isFragment(low, r, t)) throw new SvgError("references must stay inside the document (url(#id))");
    p = e;
  }
}

function bytesEqual(b: Uint8Array, start: number, end: number, s: string): boolean {
  if (end - start !== s.length) return false;
  for (let i = 0; i < s.length; i++) if (b[start + i] !== s.charCodeAt(i)) return false;
  return true;
}

/** v1 checkAttr, unchanged order: allowlist, xmlns values, characters, ':' '\' '<', href, url(). */
function checkAttr(attr: string, b: Uint8Array, start: number, end: number): void {
  if (!ATTR_ID.has(attr)) throw new SvgError(`attribute ${attr} is not allowed`);
  if (attr === "xmlns") {
    if (!bytesEqual(b, start, end, SVG_NS)) throw new SvgError(`xmlns must be ${SVG_NS}`);
    return;
  }
  if (attr === "xmlns:xlink") {
    if (!bytesEqual(b, start, end, XLINK_NS)) throw new SvgError(`xmlns:xlink must be ${XLINK_NS}`);
    return;
  }
  try {
    checkChars(b, start, end, false);
  } catch (e) {
    throw new SvgError(`attribute ${attr}: ${(e as Error).message}`);
  }
  for (let i = start; i < end; i++) {
    const c = b[i];
    if (c === 0x3a || c === 0x5c || c === LT) throw new SvgError(`attribute ${attr} contains a forbidden character (':', '\\' or '<')`);
  }
  if (attr === "href" || attr === "xlink:href") {
    if (!isFragment(b, start, end)) throw new SvgError("references must stay inside the document (#id)");
    return;
  }
  urlRefs(b, start, end);
}

// --- J-4 (v2 only) ------------------------------------------------------------------

/** CSS functions that take an image URL as a string (J-4). */
const CSS_IMAGE_FUNCS = ["image", "image-set", "cross-fade", "element"];

/**
 * svg.gno cssImageFuncBefore: b[start:p] (b[p] is '(') ends with one of
 * CSS_IMAGE_FUNCS after Go's strings.ToLower (ASCII letters fold, U+0130 is 'i').
 */
function cssImageFuncBefore(b: Uint8Array, start: number, p: number): boolean {
  for (const w of CSS_IMAGE_FUNCS) {
    let j = p;
    let k = w.length - 1;
    for (; k >= 0; k--) {
      const c = w.charCodeAt(k);
      if (j > start && (b[j - 1] === c || (c >= 0x61 && c <= 0x7a && (b[j - 1]! | 0x20) === c))) {
        j--;
        continue;
      }
      if (c === 0x69 && j - 1 > start && b[j - 2] === 0xc4 && b[j - 1] === 0xb0) {
        j -= 2;
        continue;
      }
      break;
    }
    if (k < 0) return true;
  }
  return false;
}

/** svg.gno's inline prefilter: every word ends in "ge", "de", "et" or "nt" (ASCII-folded). */
function cssPrefilter(b: Uint8Array, i: number): boolean {
  const e = b[i - 1]! | 0x20, p = b[i - 2]! | 0x20;
  return (e === 0x65 && (p === 0x67 || p === 0x64)) || (e === 0x74 && (p === 0x65 || p === 0x6e));
}

/** svg.gno checkCSSValue: run on a value the v1 checks passed. */
function checkCSSValue(id: number, attr: string, b: Uint8Array, start: number, end: number): void {
  for (let i = start; i < end; i++) {
    if (b[i] === 0x28 && cssImageFuncBefore(b, start, i)) {
      throw new SvgError(`attribute ${attr} uses a CSS image function (image, image-set, cross-fade, element)`);
    }
  }
  if (
    id === ID_MASK &&
    !bytesEqual(b, start, end, "none") &&
    !(end - start >= 7 && bytesEqual(b, start, start + 5, "url(#") && b[end - 1] === 0x29 && isFragment(b, start + 4, end - 1))
  ) {
    throw new SvgError("mask must be none or url(#id)");
  }
}

// --- the v2 scanner ---------------------------------------------------------------

function scan(b: Uint8Array): void {
  const n = b.length;
  const stack: string[] = [];
  let i = 0;
  let rootDone = false;
  while (i < n) {
    if (rootDone) throw new SvgError("content after the root element");
    if (b[i] !== LT) {
      if (stack.length === 0) throw new SvgError("text outside the root element");
      const start = i;
      for (;;) {
        while (TEXT[b[i]!] === 0) i++;
        const k = TEXT[b[i]!];
        if (k === 1) break;
        if (k === 2 && entityAt(b, i, n)) {
          i++;
          continue;
        }
        if (k === 3 && !(b[i] === 0xc2 && b[i + 1]! < 0xa0)) {
          i++;
          continue;
        }
        while (i < n && b[i] !== LT) i++;
        checkChars(b, start, i, true);
        break;
      }
      continue;
    }
    const c = b[i + 1];
    if (c === 0x21) throw new SvgError("comments, CDATA, doctype and entity declarations are not allowed");
    if (c === 0x3f) throw new SvgError("processing instructions are not allowed");
    if (c === SLASH) {
      i += 2;
      const start = i;
      if (NAME_FIRST[b[i]!]) {
        i++;
        while (NAME_REST[b[i]!]) i++;
      }
      const name = ascii(b, start, i);
      while (SPACE[b[i]!]) i++;
      if (b[i] !== GT) throw new SvgError("malformed closing tag");
      i++;
      if (stack.length === 0 || stack.at(-1) !== name) throw new SvgError(`mismatched closing tag </${name}>`);
      stack.pop();
      if (stack.length === 0) rootDone = true;
      continue;
    }
    // open tag
    i++;
    const start = i;
    if (NAME_FIRST[b[i]!]) {
      i++;
      while (NAME_REST[b[i]!]) i++;
    }
    const name = ascii(b, start, i);
    if (name === "") throw new SvgError("malformed tag");
    if (!ELEMENTS.has(name)) throw new SvgError(`element <${name}> is not allowed`);
    const first = stack.length === 0;
    let selfClosed = false;
    const seen = new Set<number>();
    for (;;) {
      let sp = false;
      if (SPACE[b[i]!]) {
        sp = true;
        i++;
        while (SPACE[b[i]!]) i++;
      }
      const c = b[i];
      if (c === GT) {
        i++;
        stack.push(name);
        break;
      }
      if (c === SLASH) {
        if (b[i + 1] !== GT) throw new SvgError(`malformed tag <${name}>`);
        i += 2;
        selfClosed = true;
        break;
      }
      if (!sp) throw new SvgError(`attributes must be separated by whitespace in <${name}>`);
      const astart = i;
      if (NAME_FIRST[b[i]!]) {
        i++;
        while (NAME_REST[b[i]!]) i++;
      }
      const attr = ascii(b, astart, i);
      if (attr === "") throw new SvgError(`malformed attribute in <${name}>`);
      const id = ATTR_ID.get(attr) ?? 0;
      if (id > 0) {
        if (seen.has(id)) throw new SvgError(`duplicate attribute ${attr}`);
        seen.add(id);
      }
      while (SPACE[b[i]!]) i++;
      if (b[i] !== EQ) throw new SvgError(`attribute ${attr} needs a value`);
      i++;
      while (SPACE[b[i]!]) i++;
      const q = b[i];
      if (q !== DQ && q !== SQ) throw new SvgError(`attribute ${attr} must be quoted`);
      const qk = q === DQ ? 1 : 2;
      i++;
      const vstart = i;
      let slow = false;
      let urlCheck = false;
      let fnHit = false;
      for (;;) {
        while (VALUE[b[i]!] === 0) i++;
        const k = VALUE[b[i]!]!;
        if (k === qk) break;
        if (k <= 2) {
          i++;
          continue;
        }
        if (k === 3) {
          if (b[i] !== 0x28) urlCheck = true;
          else if (cssPrefilter(b, i) && cssImageFuncBefore(b, vstart, i)) fnHit = true;
          i++;
          continue;
        }
        if (k === 4 && entityAt(b, i, n)) {
          i++;
          continue;
        }
        if (k === 5 && !(b[i] === 0xc2 && b[i + 1]! < 0xa0)) {
          i++; // not a C1 control; "url" is spelled with ASCII only
          continue;
        }
        slow = true;
        break;
      }
      if (slow) {
        while (i < n && b[i] !== q) i++;
        if (i >= n) throw new SvgError(`unterminated value of ${attr}`);
        const vend = i;
        i++;
        checkAttr(attr, b, vstart, vend);
        checkCSSValue(id, attr, b, vstart, vend);
        continue;
      }
      const vend = i;
      i++;
      if (id === 0) throw new SvgError(`attribute ${attr} is not allowed`);
      if (id <= ID_XLINK_HREF) {
        // a clean value holds no ':' and so never equals a namespace URI
        if (id <= ID_XMLNS_XLINK) checkAttr(attr, b, vstart, vend);
        if (!isFragment(b, vstart, vend)) throw new SvgError("references must stay inside the document (#id)");
        continue;
      }
      if (urlCheck) urlRefs(b, vstart, vend);
      if (fnHit || id === ID_MASK) checkCSSValue(id, attr, b, vstart, vend);
    }
    if (first && name !== "svg") throw new SvgError("the root element must be <svg>");
    if (selfClosed && stack.length === 0) rootDone = true;
  }
  if (stack.length !== 0) throw new SvgError(`unclosed element <${stack.at(-1)}>`);
  if (!rootDone) throw new SvgError("no root element");
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const PREFIX = Uint8Array.from("<svg", (ch) => ch.charCodeAt(0));
const SUFFIX = Uint8Array.from("</svg>", (ch) => ch.charCodeAt(0));

/** Throws SvgError exactly when `safe.AssertSVG(svg, maxBytes)` returns an error, with the same text. */
export function assertSvg(svg: string | Uint8Array, maxBytes: number = MAX_ONCHAIN_SVG_BYTES): void {
  let bytes: Uint8Array;
  let valid: boolean;
  if (typeof svg === "string") {
    bytes = new TextEncoder().encode(svg);
    valid = !LONE_SURROGATE.test(svg); // a JS string is valid UTF-8 unless it holds a lone surrogate
  } else {
    bytes = svg;
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(svg);
      valid = true;
    } catch {
      valid = false;
    }
  }
  // Same order as Go: empty, size, UTF-8, prefix/suffix, then the scanner.
  const n = bytes.length;
  if (n === 0) throw new SvgError("empty");
  if (n > maxBytes) throw new SvgError(`larger than ${maxBytes} bytes`);
  if (!valid) throw new SvgError("invalid UTF-8");
  if (!hasAt(bytes, 0, n, PREFIX) || n < SUFFIX.length || !hasAt(bytes, n - SUFFIX.length, n, SUFFIX)) {
    throw new SvgError("must start with <svg and end with </svg>");
  }
  scan(bytes);
}

/** The error text, or null when the SVG passes. */
export function svgProblem(svg: string | Uint8Array, maxBytes: number = MAX_ONCHAIN_SVG_BYTES): string | null {
  try {
    assertSvg(svg, maxBytes);
    return null;
  } catch (e) {
    if (e instanceof SvgError) return e.message;
    throw e;
  }
}

/** One-line fix-it hint for the most common rejections (wizard, §12.5). */
export function svgFixHint(problem: string): string | null {
  if (/attribute style /.test(problem)) return "Move inline style= rules into presentation attributes (fill=, stroke=, …); most editors have an “export as presentation attributes” option.";
  if (/element <image>/.test(problem)) return "Embedded bitmaps (<image>) are not allowed on chain; upload the bitmap as a PNG/WebP artwork instead.";
  if (/comments, CDATA/.test(problem)) return "Remove comments, <!DOCTYPE> and CDATA blocks (an SVG optimizer such as SVGO does this).";
  if (/processing instructions/.test(problem)) return "Remove the <?xml …?> declaration at the top of the file.";
  if (/element <style>/.test(problem)) return "Replace the <style> block with presentation attributes on each element.";
  if (/element <[a-z]+:/.test(problem) || /contains a forbidden character/.test(problem)) return "Remove editor metadata (inkscape:, sodipodi:, xml:space) and any URLs from attribute values.";
  if (/larger than/.test(problem)) return "Simplify the drawing (fewer points, shorter numbers) or store the file on IPFS instead.";
  return null;
}
