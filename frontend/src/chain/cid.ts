/**
 * CIDv1 grammar shared with `p/<ns>/sinopia/safe/v2` `ParseCIDv1` (media/v2
 * delegates to it; design §5.1, §12.1). Vectors: docs/test-vectors/upload-v2.json.
 *
 * Accepted: multibase 'b' (base32, lower case, no padding), version 1, codec
 * 0x55 (raw) or 0x70 (dag-pb), multihash sha2-256 (0x12, length 0x20). That
 * is exactly 36 bytes, 58 base32 characters plus the 'b'. CIDv0 ("Qm…"),
 * upper case, other bases, codecs or hash functions are refused, like on
 * chain. `cidV0ToV1` is the only conversion the frontend offers (the wizard
 * turns a pasted CIDv0 into its v1 spelling before sending it).
 *
 * A raw CID's digest *is* the file's sha256, which assets/v1 checks on chain;
 * a dag-pb (UnixFS) CID's digest is the root node's hash, so the file bytes
 * are checked against the separately stored sha256 (T11).
 */

export const CODEC_RAW = 0x55;
export const CODEC_DAG_PB = 0x70;
export type Codec = typeof CODEC_RAW | typeof CODEC_DAG_PB;

const MH_SHA2_256 = 0x12;
const DIGEST_LEN = 32;
const CID_BYTES = 4 + DIGEST_LEN;
const B32 = "abcdefghijklmnopqrstuvwxyz234567";
const B32_CHARS = Math.ceil((CID_BYTES * 8) / 5); // 58

export class CidError extends Error {
  constructor(message: string) {
    super(`cid: ${message}`);
    this.name = "CidError";
  }
}

export function base32Encode(bytes: Uint8Array): string {
  let out = "";
  let buf = 0;
  let bits = 0;
  for (const b of bytes) {
    buf = (buf << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(buf >>> (bits - 5)) & 31];
      bits -= 5;
    }
    buf &= (1 << bits) - 1;
  }
  if (bits > 0) out += B32[(buf << (5 - bits)) & 31];
  return out;
}

/** Strict decoder: lower-case alphabet only, and the unused trailing bits must be zero (one spelling per CID). */
export function base32Decode(s: string): Uint8Array {
  const out: number[] = [];
  let buf = 0;
  let bits = 0;
  for (const ch of s) {
    const v = B32.indexOf(ch);
    if (v < 0) throw new CidError(`invalid base32 character ${JSON.stringify(ch)}`);
    buf = (buf << 5) | v;
    bits += 5;
    if (bits >= 8) {
      out.push((buf >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
    buf &= (1 << bits) - 1;
  }
  if (bits >= 5 || buf !== 0) throw new CidError("non-canonical base32 padding bits");
  return Uint8Array.from(out);
}

const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

function fromHex(hex: string): Uint8Array {
  if (!/^[0-9a-f]*$/.test(hex) || hex.length % 2) throw new CidError("digest must be lower-case hex");
  return Uint8Array.from({ length: hex.length / 2 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}

export interface ParsedCid {
  codec: Codec;
  /** sha2-256 digest, lower-case hex (64 chars). */
  digestHex: string;
}

/** Mirrors `media.ParseCIDv1`; throws CidError on anything it refuses. */
export function parseCidV1(s: string): ParsedCid {
  if (typeof s !== "string" || s.length === 0) throw new CidError("empty");
  if (s.startsWith("Qm")) throw new CidError("CIDv0 is not accepted; convert it to CIDv1");
  if (s[0] !== "b") throw new CidError("multibase must be 'b' (base32 lower case)");
  const body = s.slice(1);
  if (body.length !== B32_CHARS) throw new CidError(`expected ${B32_CHARS + 1} characters, got ${s.length}`);
  const bytes = base32Decode(body);
  if (bytes.length !== CID_BYTES) throw new CidError("wrong length");
  if (bytes[0] !== 1) throw new CidError("version must be 1");
  const codec = bytes[1];
  if (codec !== CODEC_RAW && codec !== CODEC_DAG_PB) throw new CidError("codec must be raw (0x55) or dag-pb (0x70)");
  if (bytes[2] !== MH_SHA2_256 || bytes[3] !== DIGEST_LEN) throw new CidError("multihash must be sha2-256");
  return { codec, digestHex: toHex(bytes.subarray(4)) };
}

export function isCidV1(s: string): boolean {
  try {
    parseCidV1(s);
    return true;
  } catch {
    return false;
  }
}

/** Mirrors `media.CIDFromDigest`. */
export function cidFromDigest(codec: Codec, digestHex: string): string {
  if (codec !== CODEC_RAW && codec !== CODEC_DAG_PB) throw new CidError("unsupported codec");
  const digest = fromHex(digestHex);
  if (digest.length !== DIGEST_LEN) throw new CidError("digest must be 32 bytes");
  const bytes = new Uint8Array(CID_BYTES);
  bytes.set([1, codec, MH_SHA2_256, DIGEST_LEN]);
  bytes.set(digest, 4);
  return `b${base32Encode(bytes)}`;
}

/** Raw-leaf CIDv1 of a file (≤ 1 MiB single block): its digest is the file's sha256. */
export async function rawCidOf(bytes: Uint8Array): Promise<{ cid: string; sha256: string }> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  const sha256 = toHex(d);
  return { cid: cidFromDigest(CODEC_RAW, sha256), sha256 };
}

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function base58Decode(s: string): Uint8Array {
  let n = 0n;
  for (const ch of s) {
    const v = B58.indexOf(ch);
    if (v < 0) throw new CidError("invalid base58 character");
    n = n * 58n + BigInt(v);
  }
  const out: number[] = [];
  while (n > 0n) {
    out.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  for (const ch of s) {
    if (ch !== "1") break;
    out.unshift(0);
  }
  return Uint8Array.from(out);
}

/** "Qm…" (CIDv0 = dag-pb sha2-256) → its CIDv1 spelling "bafybei…". */
export function cidV0ToV1(v0: string): string {
  if (!/^Qm[1-9A-HJ-NP-Za-km-z]{44}$/.test(v0)) throw new CidError("not a CIDv0");
  const mh = base58Decode(v0);
  if (mh.length !== 34 || mh[0] !== MH_SHA2_256 || mh[1] !== DIGEST_LEN) throw new CidError("CIDv0 multihash must be sha2-256");
  return cidFromDigest(CODEC_DAG_PB, toHex(mh.subarray(2)));
}
