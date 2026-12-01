// Reference port of safe/v1 AssertSVG (realms/p/safe/v1/svg.gno) for the WP-A differential test:
// the string-based TypeScript port that shipped in frontend/src/chain/assertSvg.ts until v2, with
// one fix so it matches Go: Go's strings.ToLower maps U+0130 to "i" (JS: "i̇"), which matters
// for the url(#id) check. Not used by the site; only by scripts/gen-svg-vectors.mjs and the
// frontend twin test, which compare it with the v2 twin case by case.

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
const ATTRIBUTES = new Set([
  "id", "class", "version", "viewBox", "preserveAspectRatio",
  "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "fx", "fy", "fr",
  "width", "height", "d", "points", "pathLength", "transform", "href", "xlink:href",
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
  "xmlns", "xmlns:xlink",
]);
const ENTITIES = ["&amp;", "&lt;", "&gt;", "&quot;", "&apos;"];

class SvgError extends Error {
  constructor(message) {
    super(`svg: ${message}`);
  }
}
const isSpace = (c) => c === " " || c === "\t" || c === "\n" || c === "\r";
const utf8Len = (s) => new TextEncoder().encode(s).length;
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
// Go's unicode.ToLower is a per-rune simple mapping; JS toLowerCase only differs for U+0130.
const goLower = (s) => s.replace(/İ/g, "i").toLowerCase();

function checkChars(s, isText) {
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const code = s.charCodeAt(i);
    if (c === "&") {
      if (!ENTITIES.some((e) => s.startsWith(e, i))) throw new SvgError("only &amp; &lt; &gt; &quot; &apos; entities are allowed");
    } else if (code === 0x7f || (code < 0x20 && !(isText && isSpace(c)))) {
      throw new SvgError("control characters are not allowed");
    } else if (c === ">" && !isText) {
      throw new SvgError("'>' in an attribute value");
    }
  }
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0x80 && code <= 0x9f) throw new SvgError("control characters are not allowed");
  }
}
const isFragment = (v) => v.length >= 2 && v[0] === "#" && /^[A-Za-z0-9_.-]+$/.test(v.slice(1));

function checkAttr(attr, val) {
  if (!ATTRIBUTES.has(attr)) throw new SvgError(`attribute ${attr} is not allowed`);
  if (attr === "xmlns") {
    if (val !== SVG_NS) throw new SvgError(`xmlns must be ${SVG_NS}`);
    return;
  }
  if (attr === "xmlns:xlink") {
    if (val !== XLINK_NS) throw new SvgError(`xmlns:xlink must be ${XLINK_NS}`);
    return;
  }
  try {
    checkChars(val, false);
  } catch (e) {
    throw new SvgError(`attribute ${attr}: ${e.message}`);
  }
  if (/[:\\<]/.test(val)) throw new SvgError(`attribute ${attr} contains a forbidden character (':', '\\' or '<')`);
  if (attr === "href" || attr === "xlink:href") {
    if (!isFragment(val)) throw new SvgError("references must stay inside the document (#id)");
    return;
  }
  let low = goLower(val);
  for (;;) {
    const k = low.indexOf("url");
    if (k < 0) return;
    let rest = low.slice(k + 3).replace(/^ +/, "");
    if (!rest.startsWith("(")) {
      low = low.slice(k + 3);
      continue;
    }
    rest = rest.slice(1).replace(/^ +/, "");
    const end = rest.indexOf(")");
    if (end < 0 || !isFragment(rest.slice(0, end).replace(/ +$/, ""))) {
      throw new SvgError("references must stay inside the document (url(#id))");
    }
    low = rest.slice(end);
  }
}

class Parser {
  constructor(s) {
    this.s = s;
    this.i = 0;
    this.stack = [];
  }
  run() {
    const s = this.s;
    let rootDone = false;
    while (this.i < s.length) {
      if (rootDone) throw new SvgError("content after the root element");
      if (s[this.i] !== "<") {
        this.text();
        continue;
      }
      if (this.i + 1 >= s.length) throw new SvgError("unterminated tag");
      const c = s[this.i + 1];
      if (c === "!") throw new SvgError("comments, CDATA, doctype and entity declarations are not allowed");
      if (c === "?") throw new SvgError("processing instructions are not allowed");
      if (c === "/") {
        this.closeTag();
        if (this.stack.length === 0) rootDone = true;
      } else {
        const first = this.stack.length === 0;
        const [name, selfClosed] = this.openTag();
        if (first && name !== "svg") throw new SvgError("the root element must be <svg>");
        if (selfClosed && this.stack.length === 0) rootDone = true;
      }
    }
    if (this.stack.length !== 0) throw new SvgError(`unclosed element <${this.stack.at(-1)}>`);
    if (!rootDone) throw new SvgError("no root element");
  }
  text() {
    if (this.stack.length === 0) throw new SvgError("text outside the root element");
    const start = this.i;
    while (this.i < this.s.length && this.s[this.i] !== "<") this.i++;
    checkChars(this.s.slice(start, this.i), true);
  }
  openTag() {
    const s = this.s;
    this.i++;
    const name = this.name();
    if (name === "") throw new SvgError("malformed tag");
    if (name.includes(":") || !ELEMENTS.has(name)) throw new SvgError(`element <${name}> is not allowed`);
    const seen = new Set();
    for (;;) {
      const sp = this.spaces();
      if (this.i >= s.length) throw new SvgError(`unterminated tag <${name}>`);
      if (s[this.i] === ">") {
        this.i++;
        this.stack.push(name);
        return [name, false];
      }
      if (s[this.i] === "/") {
        if (this.i + 1 >= s.length || s[this.i + 1] !== ">") throw new SvgError(`malformed tag <${name}>`);
        this.i += 2;
        return [name, true];
      }
      if (!sp) throw new SvgError(`attributes must be separated by whitespace in <${name}>`);
      const attr = this.name();
      if (attr === "") throw new SvgError(`malformed attribute in <${name}>`);
      if (seen.has(attr)) throw new SvgError(`duplicate attribute ${attr}`);
      seen.add(attr);
      this.spaces();
      if (this.i >= s.length || s[this.i] !== "=") throw new SvgError(`attribute ${attr} needs a value`);
      this.i++;
      this.spaces();
      if (this.i >= s.length || (s[this.i] !== '"' && s[this.i] !== "'")) throw new SvgError(`attribute ${attr} must be quoted`);
      const q = s[this.i];
      this.i++;
      const start = this.i;
      while (this.i < s.length && s[this.i] !== q) this.i++;
      if (this.i >= s.length) throw new SvgError(`unterminated value of ${attr}`);
      const val = s.slice(start, this.i);
      this.i++;
      checkAttr(attr, val);
    }
  }
  closeTag() {
    this.i += 2;
    const name = this.name();
    this.spaces();
    if (this.i >= this.s.length || this.s[this.i] !== ">") throw new SvgError("malformed closing tag");
    this.i++;
    if (this.stack.length === 0 || this.stack.at(-1) !== name) throw new SvgError(`mismatched closing tag </${name}>`);
    this.stack.pop();
  }
  name() {
    const start = this.i;
    while (this.i < this.s.length) {
      const c = this.s[this.i];
      const letter = (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_" || c === ":";
      const tail = this.i > start && ((c >= "0" && c <= "9") || c === "-" || c === ".");
      if (!letter && !tail) break;
      this.i++;
    }
    return this.s.slice(start, this.i);
  }
  spaces() {
    const start = this.i;
    while (this.i < this.s.length && isSpace(this.s[this.i])) this.i++;
    return this.i > start;
  }
}

/** The v1 error text, or null when v1 accepts. Input: string or UTF-8 bytes. */
export function svgProblemV1(svg, maxBytes) {
  let text;
  let size;
  if (typeof svg === "string") {
    size = utf8Len(svg);
    text = LONE_SURROGATE.test(svg) ? null : svg;
  } else {
    size = svg.length;
    try {
      text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(svg);
    } catch {
      text = null;
    }
  }
  try {
    if (size === 0) throw new SvgError("empty");
    if (size > maxBytes) throw new SvgError(`larger than ${maxBytes} bytes`);
    if (text === null) throw new SvgError("invalid UTF-8");
    if (!text.startsWith("<svg") || !text.endsWith("</svg>")) throw new SvgError("must start with <svg and end with </svg>");
    new Parser(text).run();
    return null;
  } catch (e) {
    if (e instanceof SvgError) return e.message;
    throw e;
  }
}
