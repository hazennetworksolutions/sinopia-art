/**
 * Parser for the text format returned by `vm/qeval`.
 *
 * Realms on this platform return primitives or JSON strings, so only the
 * primitive shapes need to be understood here. Measured on onyx-1:
 *   ("moul" string)
 *   ("a\nb\t\"q\" \\ 5" string)     <- Go-quoted, escapes must be decoded
 *   (5 int64)  (true bool)  ("g1…" .uverse.address)
 *   (nil *gno.land/r/sys/users.UserData)
 *   (&(struct{("g1…" .uverse.address),("moul" string),(false bool)} pkg.UserData) *pkg.UserData)
 * Multiple return values arrive as one "(…)" group per line.
 */

export type GnoScalar = string | number | bigint | boolean | null;
export type GnoValue = GnoScalar | GnoValue[];

export interface GnoParsed {
  type: string;
  value: GnoValue;
}

export class GnoParseError extends Error {
  override name = "GnoParseError";
}

const SIMPLE_ESCAPES: Record<string, string> = {
  a: "\x07",
  b: "\b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
  v: "\v",
  "\\": "\\",
  '"': '"',
  "'": "'",
};

/**
 * Decodes a Go double-quoted string literal (strconv.Quote output) in one
 * pass. The old frontend replaced `\\(.)` with `$1`, turning `\n` into "n";
 * a single left-to-right scan is the only correct way to handle `\\n`
 * (backslash + n) versus `\n` (newline).
 */
export function unquoteGo(literal: string): string {
  if (literal.length < 2 || literal[0] !== '"' || literal[literal.length - 1] !== '"') {
    throw new GnoParseError("not a quoted string");
  }
  const s = literal.slice(1, -1);
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  const pushText = (t: string) => bytes.push(...encoder.encode(t));

  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c !== "\\") {
      const cp = s.codePointAt(i)!;
      pushText(String.fromCodePoint(cp));
      if (cp > 0xffff) i++;
      continue;
    }
    const e = s[++i];
    if (e === undefined) throw new GnoParseError("dangling backslash");
    const simple = SIMPLE_ESCAPES[e];
    if (simple !== undefined) {
      pushText(simple);
    } else if (e === "x") {
      // \xNN is a raw byte, not a code point (Go strings are byte strings).
      bytes.push(parseHex(s.slice(i + 1, i + 3), 2));
      i += 2;
    } else if (e === "u" || e === "U") {
      const n = e === "u" ? 4 : 8;
      pushText(String.fromCodePoint(parseHex(s.slice(i + 1, i + 1 + n), n)));
      i += n;
    } else if (e >= "0" && e <= "7") {
      const oct = s.slice(i, i + 3);
      if (!/^[0-7]{3}$/.test(oct)) throw new GnoParseError("bad octal escape");
      bytes.push(parseInt(oct, 8));
      i += 2;
    } else {
      throw new GnoParseError(`unknown escape \\${e}`);
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

function parseHex(h: string, len: number): number {
  if (h.length !== len || !/^[0-9a-fA-F]+$/.test(h)) throw new GnoParseError("bad hex escape");
  return parseInt(h, 16);
}

/** Index of the matching close bracket for the opener at `start`, string-aware. */
function scan(s: string, visit: (c: string, i: number, depth: number) => boolean | void): void {
  let depth = 0;
  let inString = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    if (visit(c, i, depth)) return;
  }
}

function splitTopLevel(s: string, sep: string): string[] {
  const out: string[] = [];
  let start = 0;
  scan(s, (c, i, depth) => {
    if (depth === 0 && c === sep) {
      out.push(s.slice(start, i));
      start = i + 1;
    }
  });
  out.push(s.slice(start));
  return out.map((x) => x.trim()).filter(Boolean);
}

function lastTopLevelSpace(s: string): number {
  let last = -1;
  scan(s, (c, i, depth) => {
    if (depth === 0 && c === " ") last = i;
  });
  return last;
}

const INT_TYPES = /^u?int(8|16|32|64)?$/;

function parseLiteral(literal: string, type: string): GnoValue {
  const t = literal.trim();
  if (t.startsWith('"')) return unquoteGo(t);
  if (t === "true") return true;
  if (t === "false") return false;
  if (t === "nil" || t === "undefined") return type.startsWith("[]") ? [] : null;
  if (/^-?\d+$/.test(t)) {
    // int64/uint64 can exceed 2^53; keep exactness, the caller chooses.
    const big = BigInt(t);
    return INT_TYPES.test(type) && (big > BigInt(Number.MAX_SAFE_INTEGER) || big < -BigInt(Number.MAX_SAFE_INTEGER))
      ? big
      : Number(t);
  }
  const ref = t.startsWith("&") ? t.slice(1) : t;
  if (ref.startsWith("(") && ref.endsWith(")")) return parseOne(ref).value;
  for (const prefix of ["slice[", "struct{"]) {
    if (ref.startsWith(prefix)) {
      return splitTopLevel(ref.slice(prefix.length, -1), ",").map((el) => parseOne(el).value);
    }
  }
  throw new GnoParseError(`unsupported qeval literal: ${t.slice(0, 40)}`);
}

/** Parses one "(<value> <type>)" group. */
export function parseOne(group: string): GnoParsed {
  const g = group.trim();
  if (g === "(undefined)") return { type: "undefined", value: null };
  if (!g.startsWith("(") || !g.endsWith(")")) throw new GnoParseError("expected (value type)");
  const inner = g.slice(1, -1);
  const at = lastTopLevelSpace(inner);
  if (at === -1) throw new GnoParseError("missing type");
  const type = inner.slice(at + 1);
  return { type, value: parseLiteral(inner.slice(0, at), type) };
}

/** Parses a full qeval response (one group per return value). */
export function parseQEval(raw: string): GnoParsed[] {
  const groups: string[] = [];
  let start = -1;
  scan(raw, (c, i, depth) => {
    if (c === "(" && depth === 1 && start === -1) start = i;
    if (c === ")" && depth === 0 && start !== -1) {
      groups.push(raw.slice(start, i + 1));
      start = -1;
    }
  });
  return groups.map(parseOne);
}

/** First return value as a string; throws if the realm returned another type. */
export function expectString(raw: string): string {
  const [first] = parseQEval(raw);
  if (!first || typeof first.value !== "string") throw new GnoParseError("expected a string result");
  return first.value;
}

export function expectNumber(raw: string): number {
  const [first] = parseQEval(raw);
  if (!first) throw new GnoParseError("empty result");
  if (typeof first.value === "number") return first.value;
  if (typeof first.value === "bigint") throw new GnoParseError("integer exceeds safe range");
  throw new GnoParseError("expected an integer result");
}

/** Quotes `s` as a Gno string literal for a qeval expression. */
export function gnoString(s: string): string {
  // Control characters never belong in ids, addresses or params, and a raw
  // newline would split the query payload, so they are rejected outright.
  if (/[\u0000-\u001f\u007f]/.test(s)) throw new GnoParseError("control character in argument");
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** Integer literal for a qeval expression; rejects anything but a safe integer. */
export function gnoInt(n: number): string {
  if (!Number.isSafeInteger(n)) throw new GnoParseError("not a safe integer");
  return String(n);
}

const ADDRESS_RE = /^g1[02-9ac-hj-np-z]{38}$/;

export function isAddress(s: string): boolean {
  return ADDRESS_RE.test(s);
}

export function gnoAddress(addr: string): string {
  if (!isAddress(addr)) throw new GnoParseError("invalid address");
  return `address("${addr}")`;
}
