import { chain, type IpfsGateway } from "@/config/chain";
import { mulDivCeil, MAX_UNIT_PRICE_UGNOT } from "./amounts";
import { base32Decode, cidFromDigest, cidV0ToV1, CODEC_DAG_PB, CODEC_RAW, parseCidV1, type Codec } from "./cid";
import type { Spec } from "./msgs";
import { mintDeposit } from "./price";

/**
 * Creator-side rules for uploaded collections (docs/uploaded-collections.md
 * §0a, §5, §11): realm limits, text and record grammar, the cost and gas
 * model, and the creator half of the one transaction allowlist
 * (`CREATOR_SPECS`, merged into `chain/msgs.ts` SPECS). Pure: no realm reads,
 * no wallet, no import of msgs.ts at run time (msgs.ts imports this file).
 * Builders, planners and reads stay in `chain/uploadTx.ts`, which re-exports
 * everything here.
 */

// ---------------------------------------------------------------------------
// Limits (§0a D4, §4, WP0). Mirrors assets/v1 constants; the realm re-checks.

export const LIMITS = {
  maxSvgBytes: 16_384,
  maxRasterBytes: 262_144,
  maxStoreOnchainBytes: 4 * 1024 * 1024,
  maxArtworks: 10_000,
  maxSlots: 10_000,
  maxEditions: 10_000,
  maxTraitTypes: 8,
  maxTraitTypeLen: 20,
  maxTiers: 8,
  maxTierLen: 20,
  maxDictValues: 100,
  /** Distinct trait values over all trait types of one store (assets.MaxStoreValues). */
  maxStoreValues: 256,
  maxValueLen: 32,
  maxTitleLen: 64,
  maxLabelLen: 64,
  maxChunk: 262_144,
  maxBatch: 100,
  maxIpfsRawBytes: 1024 * 1024,
  maxIpfsBytes: 50 * 1024 * 1024,
  maxDim: 4096,
  segmentBytes: 32_768,
} as const;

/** core.gno constants used by the pre-flight checks. */
export const CORE = {
  maxSupply: 10_000,
  royaltyCapBps: 1_000,
  createFeeCap: 1_000_000_000n,
  maxSaleBlocks: 732_000,
  revealWindowMin: 1_017,
  revealWindowMax: 170_000,
  maxReserveBps: 1_000,
  maxMintPerTx: 10,
  maxNameLen: 64,
  maxDescriptionLen: 1_024,
  /** core.MaxParamsLen: a collection's engine params, bytes. */
  maxParamsLen: 1_024,
  maxPhases: 3,
  /** core.BeaconGraceBlocks: the platform beacon may reveal first (beacon-only) once height ≥ revealDeadline − this. */
  beaconGraceBlocks: 254,
} as const;

/**
 * Transaction packing. WP0: the RPC body (1,000,000 B) bounds a tx at
 * ≈ 749 KB, ≈ 540 KB raw bytes as base64 `[]byte` args (512 KiB measured OK,
 * 560 KiB too big). Adena's own payload limit is still a hypothesis (H-U3),
 * so the wizard stays well below: ≤ 480 KiB raw per tx, ≤ 4 messages (the
 * msgs.ts cap), ≤ 2.5B estimated gas (block MaxGas 3B).
 */
export const PACK = {
  txRawBudget: 480 * 1024,
  maxMsgsPerTx: 4,
  /** Estimated gas per tx; the estimates sit above the measured cost, so a tx stays well below the 3B block gas (upload review L1). */
  txGasBudget: 2_000_000_000,
  /** One AddArtworks call: lines are split so no single batch estimate exceeds this. */
  batchGasBudget: 1_200_000_000,
} as const;

/**
 * Phase heights must start at least this many blocks (~6 min) after the Launch tx is planned. Core refuses every
 * mint until the platform beacon has committed (scripts/beacon/ commits within ~1-3 blocks of seeing the launch,
 * polling every 20 s); the lead also absorbs the time the creator spends in the wallet before the tx lands, so a
 * sale does not open with buyers locked out.
 */
export const MIN_START_LEAD_BLOCKS = 100;

// ---------------------------------------------------------------------------
// Chain profile (deploy/chains/<id>.json, config/chain.ts).

export interface CreatorRealms {
  assets: string;
  upload: string;
  mint: string;
  core: string;
  safe: string;
}

/**
 * Realm paths for creator calls, from the chain profile only. A profile
 * without `realms.assets` / `realms.upload` yields "" for them, which no
 * message can carry, so every upload write is refused (fail closed).
 */
export function creatorRealms(): CreatorRealms {
  return {
    assets: chain.realms.assets ?? "",
    upload: chain.realms.upload ?? "",
    mint: chain.realms.mint,
    core: chain.realms.core,
    // sinopia4 ships safe/v2 (safe/v1 is sinopia3's); Commit() is the same formula in both.
    safe: `${chain.pkgNamespace}/safe/${chain.coreApi >= 4 ? "v2" : "v1"}`,
  };
}

/** The upload engine's id in core (= the adapter realm path, like every engine); "" when not configured. */
export function uploadEngineId(): string {
  return chain.uploadEngine ?? creatorRealms().upload;
}

/** vm storage_price, ugnot per byte (100 on onyx-1, WP0). */
export function storagePriceUgnot(): bigint {
  return BigInt(chain.storagePriceUgnot);
}

/** Ordered IPFS gateways from the profile (§12.2), never cloudflare-ipfs.com (OA S4). */
export function ipfsGateways(): IpfsGateway[] {
  return chain.ipfsGateways.filter((g) => !/cloudflare-ipfs\.com/i.test(g.url));
}

/** False until assets/v1 + engines/upload are deployed and registered (profile `uploadsDeployed`). */
export const uploadsDeployed = () => chain.uploadsDeployed;

// ---------------------------------------------------------------------------
// Text rules (p/safe/v1 CheckText / AssertSymbol, ported).

const enc = new TextEncoder();
export const byteLen = (s: string) => enc.encode(s).length;

function forbiddenRune(cp: number): boolean {
  return (
    cp < 0x20 ||
    cp === 0x7f ||
    (cp >= 0x80 && cp <= 0x9f) ||
    cp === 0x061c ||
    cp === 0xfeff ||
    (cp >= 0x200b && cp <= 0x200f) ||
    cp === 0x2028 ||
    cp === 0x2029 ||
    (cp >= 0x202a && cp <= 0x202e) ||
    (cp >= 0x2066 && cp <= 0x2069)
  );
}

/** safe.CheckText: null when `s` may be stored, else the reason. */
export function checkText(s: string, maxBytes: number): string | null {
  if (byteLen(s) > maxBytes) return `too long (max ${maxBytes} bytes)`;
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (cp >= 0xd800 && cp <= 0xdfff) return "invalid UTF-8";
    if (forbiddenRune(cp)) return `forbidden character U+${cp.toString(16).toUpperCase()}`;
  }
  return null;
}

/** The characters assets/v1 refuses in every text it stores (`assertPlain`): label, trait type and tier names, titles, values. */
export const PLAIN_FORBIDDEN = `<>&"\\`;

/**
 * assets/v1 assertPlain (sinopia4, WP-Z): null when `s` holds none of
 * `< > & " \`, else the chain's reason. Without them upload text is copied
 * as is by safe/v2's native JSON fast path, which keeps every per-token read
 * of an uploaded collection cheap (worst-store reader gas). Stricter than the
 * sinopia3 store, so it also holds on the live profile.
 */
export function checkPlain(s: string): string | null {
  return /[<>&"\\]/.test(s) ? `may not contain any of ${PLAIN_FORBIDDEN}` : null;
}

export function isSymbol(s: string): boolean {
  return /^[A-Za-z0-9_-]{1,11}$/.test(s);
}

/** Trait type names the adapter adds itself (assets/v1 reservedTraitTypes, case-insensitive). */
export const RESERVED_TRAIT_TYPES = ["tier", "edition", "storage", "status", "artwork"];

/**
 * A trait type or tier name (assets/v1 parseNames): 1..20 bytes of text, no
 * '|' (separator) or ':', none of `< > & " \`, no leading/trailing space;
 * trait types also not a reserved name.
 */
export function checkName(s: string, maxBytes: number, what: string, opts: { reserved?: boolean } = {}): string | null {
  if (s === "") return `${what} must not be empty`;
  if (/[|:]/.test(s)) return `${what} must not contain "|" or ":"`;
  if (s !== s.trim()) return `${what} must not start or end with spaces`;
  if (opts.reserved && RESERVED_TRAIT_TYPES.includes(s.toLowerCase())) return `${what} “${s}” is reserved (the platform adds Tier, Edition, Storage, Status and Artwork itself)`;
  const t = checkText(s, maxBytes) ?? checkPlain(s);
  return t ? `${what}: ${t}` : null;
}

/** A trait value (assets/v1 dictIndex): ≤ 32 bytes of text, none of `< > & " \`, no leading/trailing space, no '|' (the record separator). */
export function checkValue(s: string): string | null {
  if (s === "") return null;
  if (s.includes("|")) return 'trait values must not contain "|"';
  if (s !== s.trim()) return "trait values must not start or end with spaces";
  const t = checkText(s, LIMITS.maxValueLen) ?? checkPlain(s);
  return t ? `trait value: ${t}` : null;
}

export const uniqueIgnoringCase = (xs: string[]) => new Set(xs.map((x) => x.toLowerCase())).size === xs.length;

// ---------------------------------------------------------------------------
// CIDs: grammar and conversions from chain/cid.ts (= media.ParseCIDv1).

export { CODEC_DAG_PB, CODEC_RAW };

export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export interface ParsedCidFull {
  cid: string;
  codec: Codec;
  digestHex: string;
  /** Binary CID (36 bytes), e.g. for a CAR header. */
  bytes: Uint8Array;
}

/** media.ParseCIDv1 without throwing: null for anything the realm refuses. */
export function tryParseCid(s: string): ParsedCidFull | null {
  try {
    const p = parseCidV1(s);
    return { cid: s, codec: p.codec, digestHex: p.digestHex, bytes: base32Decode(s.slice(1)) };
  } catch {
    return null;
  }
}

/** Raw-leaf CIDv1 of a file ≤ 1 MiB: its digest is the file's sha256 (§12.1). */
export const rawCidFromSha256 = (sha256: string) => cidFromDigest(CODEC_RAW, sha256);

/**
 * What the artist pasted, as a CIDv1 the realm accepts: CIDv1 base32 as is,
 * CIDv0 ("Qm…", dag-pb sha2-256) converted (§12.1). Returns a reason on failure.
 */
export function normalizeCid(input: string): ParsedCidFull | { error: string } {
  const s = input.trim().replace(/^ipfs:\/\//, "").replace(/^\/ipfs\//, "").replace(/\/$/, "");
  if (/^Qm[1-9A-HJ-NP-Za-km-z]{44}$/.test(s)) {
    try {
      return tryParseCid(cidV0ToV1(s)) ?? { error: "This CIDv0 could not be converted." };
    } catch {
      return { error: "This CIDv0 is not a sha2-256 multihash." };
    }
  }
  if (/^B[A-Z2-7]+$/.test(s)) return { error: "Use the lower-case base32 form of the CID (starts with “b”)." };
  const p = tryParseCid(s);
  if (p) return p;
  if (/^b[a-z2-7]+$/.test(s)) return { error: "Only CIDv1 with sha2-256 and the raw or dag-pb codec is accepted (bafkrei… / bafybei…)." };
  return { error: "This is not an IPFS CID." };
}

// ---------------------------------------------------------------------------
// Base64 for `[]byte` args: the keeper decodes MsgCall args for a []byte
// parameter natively (WP0 §2, gno.land/pkg/sdk/vm/convert.go).

export function bytesToBase64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

const B64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/** Decoded length of a canonical base64 string, or -1. */
export function base64Len(s: string): number {
  if (s.length === 0 || !B64_RE.test(s)) return -1;
  const pad = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0;
  return (s.length / 4) * 3 - pad;
}

/**
 * Whether an AppendBytes chunk can complete an on-chain SVG (the expensive
 * case: the completing call runs sha256 + AssertSVG, ≈ 30k gas per SVG byte).
 * An SVG is text that starts with "<" and is at most 16 KiB, so it always
 * fits one chunk; a chunk at offset 0 is an SVG when its first byte is "<"
 * (PNG, WebP and JPEG start with 0x89, "R", 0xFF), a later chunk only when the
 * file can still be an SVG (offset + length ≤ 16 KiB, another tool's resume).
 */
export function maybeSvgChunk(offset: number, chunkB64: string): boolean {
  const len = base64Len(chunkB64);
  if (len < 1) return false;
  if (offset === 0) return chunkB64.startsWith("P"); // base64 of 0x3C "<" starts with "P"
  return offset + len <= LIMITS.maxSvgBytes;
}

// ---------------------------------------------------------------------------
// Artwork records (AddArtworks batch lines, §5.2).

export type StorageKind = "chain" | "ipfs";
export type MimeKey = "svg" | "png" | "webp" | "jpeg";
export const MIME_TYPES: Record<MimeKey, string> = {
  svg: "image/svg+xml",
  png: "image/png",
  webp: "image/webp",
  jpeg: "image/jpeg",
};

export interface ArtworkLine {
  kind: StorageKind;
  mime: MimeKey;
  size: number;
  sha256: string;
  /** "" for chain; CIDv1 for ipfs (raw ⇒ digest must equal sha256). */
  cid: string;
  editions: number;
  /** "" or one of the store's tiers. */
  tier: string;
  title: string;
  /** One value per trait type, "" = none. */
  values: string[];
}

export function lineOf(a: ArtworkLine): string {
  return [a.kind, a.mime, String(a.size), a.sha256, a.cid, String(a.editions), a.tier, a.title, ...a.values].join("|");
}

/** Why a record would be refused (this file's mirror of assets/v1 AddArtworks), or null. */
export function checkLine(a: ArtworkLine, ctx?: { traitTypes: string[]; tiers: string[] }): string | null {
  if (a.kind !== "chain" && a.kind !== "ipfs") return "storage must be on-chain or IPFS";
  if (!(a.mime in MIME_TYPES)) return "file type must be SVG, PNG, WebP or JPEG";
  if (!Number.isSafeInteger(a.size) || a.size < 1) return "empty file";
  if (a.kind === "chain") {
    const cap = a.mime === "svg" ? LIMITS.maxSvgBytes : LIMITS.maxRasterBytes;
    if (a.size > cap) return `${a.mime === "svg" ? "SVG" : "raster"} files on chain are at most ${cap.toLocaleString("en-US")} bytes`;
    if (a.cid !== "") return "an on-chain artwork has no CID";
  } else {
    if (a.size > LIMITS.maxIpfsBytes) return `IPFS files are at most ${LIMITS.maxIpfsBytes / 1024 / 1024} MiB`;
    const p = tryParseCid(a.cid);
    if (!p) return "IPFS artworks need a CIDv1 (bafkrei… or bafybei…)";
    if (p.codec === CODEC_RAW && p.digestHex !== a.sha256) return "this raw CID does not match the file's sha256";
    if (p.codec === CODEC_RAW && a.size > LIMITS.maxIpfsRawBytes) return "a raw-block CID holds at most 1 MiB";
  }
  if (!/^[0-9a-f]{64}$/.test(a.sha256)) return "sha256 must be 64 lower-case hex characters";
  if (!Number.isSafeInteger(a.editions) || a.editions < 1 || a.editions > LIMITS.maxEditions) return `editions must be 1..${LIMITS.maxEditions}`;
  const t = checkText(a.title, LIMITS.maxTitleLen) ?? checkPlain(a.title);
  if (t) return `title: ${t}`;
  if (/[|]/.test(a.title)) return 'title must not contain "|"';
  if (a.tier !== "") {
    const e = checkName(a.tier, LIMITS.maxTierLen, "tier");
    if (e) return e;
    if (ctx && !ctx.tiers.includes(a.tier)) return `tier “${a.tier}” is not in the store's tier list`;
  }
  if (a.values.length > LIMITS.maxTraitTypes) return `at most ${LIMITS.maxTraitTypes} trait values`;
  if (ctx && a.values.length !== ctx.traitTypes.length) return `needs exactly ${ctx.traitTypes.length} trait values`;
  for (const v of a.values) {
    const e = checkValue(v);
    if (e) return e;
  }
  return null;
}

/** Parses one batch line back (allowlist side). */
export function parseLine(line: string): ArtworkLine | null {
  const f = line.split("|");
  if (f.length < 8 || f.length > 8 + LIMITS.maxTraitTypes) return null;
  const [kind, mime, size, sha256, cid, editions, tier, title, ...values] = f as [string, string, string, string, string, string, string, string, ...string[]];
  if (!/^[1-9]\d{0,8}$/.test(size) || !/^[1-9]\d{0,4}$/.test(editions)) return null;
  return { kind: kind as StorageKind, mime: mime as MimeKey, size: Number(size), sha256, cid, editions: Number(editions), tier, title, values };
}

// ---------------------------------------------------------------------------
// Allowlist entries for the integrator (same shape as msgs.ts Spec).

type Check = (v: string) => boolean;
export type CreatorRealmKey = keyof Omit<CreatorRealms, "safe">;
/** One creator entry of the msgs.ts allowlist (same shape as every other entry). */
export type CreatorSpec = Spec & { realm: CreatorRealmKey; doc: string };

const isCid: Check = (v) => /^[1-9]\d{0,8}$/.test(v);
/** Store ids: itoa(n), n ≥ 1 (hypothesis until assets/v1 lands; see §0b). */
const isStoreId: Check = (v) => /^[1-9]\d{0,9}$/.test(v);
const isIdx: Check = (v) => /^(?:0|[1-9]\d{0,4})$/.test(v) && Number(v) < LIMITS.maxArtworks;
const isKeep: Check = (v) => /^(?:0|[1-9]\d{0,4})$/.test(v) && Number(v) <= LIMITS.maxArtworks;
const isOffset: Check = (v) => /^(?:0|[1-9]\d{0,8})$/.test(v) && Number(v) < LIMITS.maxRasterBytes;
const isChunk: Check = (v) => {
  const n = base64Len(v);
  return n >= 1 && n <= LIMITS.maxChunk;
};
const isLabel: Check = (v) => v.trim() !== "" && checkText(v, LIMITS.maxLabelLen) === null && checkPlain(v) === null && !/[|]/.test(v);
const nameList = (max: number, maxLen: number, what: string, reserved: boolean): Check => (v) => {
  if (v === "") return true;
  const parts = v.split("|");
  if (parts.length > max || !uniqueIgnoringCase(parts)) return false;
  return parts.every((p) => checkName(p, maxLen, what, { reserved }) === null);
};
const isTraitTypes = nameList(LIMITS.maxTraitTypes, LIMITS.maxTraitTypeLen, "trait type", true);
const isTiers = nameList(LIMITS.maxTiers, LIMITS.maxTierLen, "tier", false);
const isBatch: Check = (v) => {
  const lines = v.split("\n");
  if (lines.length < 1 || lines.length > LIMITS.maxBatch) return false;
  return lines.every((l) => {
    const a = parseLine(l);
    return a !== null && checkLine(a) === null;
  });
};
const isName: Check = (v) => v.trim() !== "" && checkText(v, CORE.maxNameLen) === null;
const isDescription: Check = (v) => checkText(v, CORE.maxDescriptionLen) === null;
/** The upload adapter, or a generative engine realm (core checks that it is registered and usable). */
export const isEnginePath = (v: string): boolean => /^gno\.land\/r\/[a-z0-9_/.-]{1,240}$/.test(v) && !v.includes("//") && !v.endsWith("/");
const isEngine: Check = (v) => v === uploadEngineId() || isEnginePath(v);
export const isStoreParams = (v: string): boolean => /^store:[1-9]\d{0,9}$/.test(v);
/** Generative params: "" or the engine's JSON, as core stores them (safe.AssertText, MaxParamsLen); never the upload form. */
export const isGenerativeParams = (v: string): boolean => !v.startsWith("store:") && checkText(v, CORE.maxParamsLen) === null;
const isCreateParams: Check = (v) => isStoreParams(v) || isGenerativeParams(v);
/**
 * Cross-argument rule of mint Create/CreateSoulbound (msgs.ts assertAllowed):
 * the upload adapter takes exactly "store:<id>", any other engine never does.
 */
export function createEngineParamsOk(engineID: string, params: string): boolean {
  return engineID === uploadEngineId() ? isStoreParams(params) : isEnginePath(engineID) && isGenerativeParams(params);
}
const isSupply: Check = (v) => /^[1-9]\d{0,4}$/.test(v) && Number(v) <= CORE.maxSupply;
const isRoyalty: Check = (v) => /^(?:0|[1-9]\d{0,3})$/.test(v) && Number(v) <= CORE.royaltyCapBps;
/** A non-transferable collection has no secondary sales, so core requires royalty 0 (I-20). */
const isZero: Check = (v) => v === "0";
/** The wizard offers no payee splits: "" = 100% to the creator (mint.Create default). */
const isEmpty: Check = (v) => v === "";
const isPhaseKind: Check = (v) => v === "public" || v === "allow";
const SET_TERM = "(?:users|validators|holders:[1-9]\\d{0,8}|merkle:[0-9a-f]{64})";
export const SET_RE = new RegExp(`^(?:${SET_TERM}(?:,${SET_TERM}){0,3})?$`);
const isSet: Check = (v) => SET_RE.test(v);
const isHeight: Check = (v) => /^[1-9]\d{0,11}$/.test(v);
const isPriceOrZero: Check = (v) => /^(?:0|[1-9]\d{0,15})$/.test(v) && BigInt(v) <= MAX_UNIT_PRICE_UGNOT;
const isNonNeg: Check = (v) => /^(?:0|[1-9]\d{0,11})$/.test(v);
export const isCommit: Check = (v) => /^[0-9a-f]{64}$/.test(v);
const isRevealWindow: Check = (v) => /^[1-9]\d{3,5}$/.test(v) && Number(v) >= CORE.revealWindowMin && Number(v) <= CORE.revealWindowMax;
const isBool: Check = (v) => v === "true" || v === "false";
const isBeaconSource: Check = (v) => v === "" || v === "committed";
const isReserveCount: Check = (v) => /^(?:[1-9]|10)$/.test(v);
/** mint.Launch argument checks for the profile's core (sinopia4 adds `mode`; the wizard sends "" = reveal). */
export function launchArgChecks(coreApi: number = chain.coreApi): Check[] {
  const base = [isCid, isCommit, isRevealWindow, isBool, isBeaconSource];
  return coreApi >= 4 ? [...base, isEmpty] : base;
}
/** Creator secrets this site generates: 32 random bytes as hex (core MinSecretLen 32). */
export const isSecret: Check = (v) => /^[0-9a-f]{64}$/.test(v);

// Storage model (§11; measured by the realm's z_bytes_upload_* filetests and
// zz_gas_test, docs/upload-implementation-notes.md "Measurements"):
// NewStore 7,200 B (2 trait types, 2 tiers) – 9,425 B (8, 8) since the
// upload review M1 fix (names escaped once + composition counters); a record is 95 B +
// 32 B in the sha index + its title, 64 records per bucket key (~2.1 KB per
// new key; 100 IPFS lines incl. their new trait values = 23,259 B ≈ 233
// B/record); bytes on
// chain 1.057 B per byte with 32 KiB segments (256 KiB PNG = 277,101 B);
// Bind 2,967 B; Settle ≈ 196 B. Create of an upload collection is not
// measured separately (generative Create 2,341,400 ugnot, hypothesis).
export const AVL_KEY_BYTES = 2_100;
export const RECORD_BYTES = 95 + 32 + 40; // record + sha index + share of dictionary/counter growth (233 B/record measured incl. new values)
export const ugnotOf = (bytes: number) => BigInt(Math.ceil(bytes)) * storagePriceUgnot();
const fixed = (n: bigint) => () => n;
export const capOf = (estimate: bigint) => mulDivCeil(estimate, 3n, 2n); // ×1.5, like the trade calls

export function newStoreBytes(label: string, traitTypes: string, tiers: string): number {
  const names = (traitTypes ? traitTypes.split("|").length : 0) + (tiers ? tiers.split("|").length : 0);
  return 7_000 + byteLen(label) + byteLen(traitTypes) + byteLen(tiers) + 150 * names;
}

/** Upper-bound bytes one AddArtworks batch stores: records, sha index, titles, possibly-new dict values, new bucket keys. */
export function batchBytes(batch: string): number {
  const lines = batch.split("\n");
  let b = 400;
  for (const l of lines) {
    const a = parseLine(l);
    if (!a) continue;
    b += RECORD_BYTES + 1 + byteLen(a.title);
    for (const v of a.values) if (v) b += byteLen(v) + 8;
  }
  return b + (Math.ceil(lines.length / 64) + 1) * AVL_KEY_BYTES;
}

/** Gas of one AddArtworks batch, by content (upload review L1; see GAS). */
export function addArtworksGas(batch: string): number {
  const lines = batch.split("\n");
  let values = 0;
  const distinct = new Set<string>();
  for (const l of lines) {
    const f = l.split("|");
    for (let k = 8; k < f.length; k++) {
      if (f[k]) {
        values++;
        distinct.add(`${k}|${f[k]}`);
      }
    }
  }
  return GAS.addArtworksBase + lines.length * GAS.addArtworksPerLine + values * GAS.addArtworksPerValue + distinct.size * GAS.addArtworksPerDistinctValue;
}

/** Bytes stored by appending `len` raw bytes (segment overhead ≈ 6%, measured 1.057, plus one possibly-new key). */
export const appendBytesStored = (len: number) => Math.ceil(len * 1.065) + AVL_KEY_BYTES;

// Gas wanted per message: realm test-VM gas (zz_gas_test.gno) + ≈ 20M
// cold-load offset per tx (WP0) + margin, as the realm notes recommend
// ("Wizard gas-wanted", hypothesis until measured on Onyx). Onyx charges the
// whole declared fee, so these are kept close: NewStore 30M; AddArtworks by
// content (addArtworksGas: measured after the upload review L1 fix, r/reader
// zz_worst_gas_test: 100 lines × 8 values of 32 B, dag-pb CIDs, 64 B
// titles = 0.72B when every value is known, 0.96B when the batch brings all
// 248 values in; estimate 30M + 4.8M/line + 0.35M/value + 1.2M/distinct
// value = 1.09B for both, ≥ measured + 13%); AppendBytes raster
// chunk ≈ 50M (13.2M measured for 256 KiB); the chunk that completes an
// on-chain SVG runs sha256 + AssertSVG (490M measured at 16 KiB) → 40M +
// 34k per SVG byte (≈ 600M at 16 KiB); Seal 30M; Bind 50M; Settle 40M.
// Not measured by the realm side: Create with store params, AddPhase,
// Launch, Reserve, Reveal, Finalize (generative numbers + margin).
export const GAS = {
  newStore: 30_000_000,
  addArtworksBase: 30_000_000,
  addArtworksPerLine: 4_800_000,
  addArtworksPerValue: 350_000,
  /** Every distinct value in a batch is priced as new to the store (the realm checks, escapes and stores it once). */
  addArtworksPerDistinctValue: 1_200_000,
  appendBase: 30_000_000,
  appendPerByte: 80,
  appendSvgBase: 40_000_000,
  appendSvgPerByte: 34_000,
  truncate: 40_000_000,
  seal: 30_000_000,
  create: 80_000_000,
  bind: 50_000_000,
  unbind: 30_000_000,
  addPhase: 20_000_000,
  launch: 35_000_000,
  reserveBase: 34_000_000,
  reservePerExtra: 3_000_000,
  reveal: 30_000_000,
  finalize: 45_000_000,
  settle: 40_000_000,
} as const;

/**
 * Gas wanted for one AppendBytes call of `len` bytes at `offset`. `svg`
 * means the chunk may complete an on-chain SVG: priced for the AssertSVG
 * pass over the whole file (offset + len bytes), ≈ 600M at 16 KiB.
 */
export function appendGas(len: number, svg: boolean, offset = 0): number {
  return svg ? GAS.appendSvgBase + (offset + len) * GAS.appendSvgPerByte : GAS.appendBase + len * GAS.appendPerByte;
}

export const CREATE_DEPOSIT = 2_400_000n; // 2,341,400 measured (generative) + params/store reads, hypothesis
export const BIND_BYTES = 3_000; // 2,967 measured (z_bytes_upload_bind)
export const LAUNCH_DEPOSIT = 240_000n;
export const PHASE_DEPOSIT = 60_000n;

/** Creator calls that exist only on a sinopia4 mint (filtered out of a sinopia3 profile's allowlist). */
export const CORE4_ONLY_CREATOR_FUNCS: ReadonlySet<string> = new Set(["CreateSoulbound"]);

export const CREATOR_SPECS: CreatorSpec[] = [
  {
    realm: "assets",
    func: "NewStore",
    // func NewStore(cur realm, label, traitTypes, tiers string) string
    args: [isLabel, isTraitTypes, isTiers],
    send: null,
    gas: () => GAS.newStore,
    depositEstimate: (a) => ugnotOf(newStoreBytes(a[0]!, a[1]!, a[2]!)),
    depositCap: (a) => capOf(ugnotOf(newStoreBytes(a[0]!, a[1]!, a[2]!))),
    doc: "label ≤64 B text; traitTypes/tiers '|'-lists (≤16×20 / ≤8×20, no ':' '|'); no < > & \" \\ in any text (assertPlain); no coins; cap 1.5× (7 KB + text + 150 B per name) × price",
  },
  {
    realm: "assets",
    func: "AddArtworks",
    // func AddArtworks(cur realm, storeID, batch string) string
    args: [isStoreId, isBatch],
    send: null,
    gas: (a) => addArtworksGas(a[1]!),
    depositEstimate: (a) => ugnotOf(batchBytes(a[1]!)),
    depositCap: (a) => capOf(ugnotOf(batchBytes(a[1]!))),
    doc: "≤100 lines kind|mime|size|sha256|cid|editions|tier|title|v1..vN (≤ 8 values of ≤ 32 B), each line checkLine(); no coins; gas by content (addArtworksGas); cap 1.5× batchBytes × price",
  },
  {
    realm: "assets",
    func: "AppendBytes",
    // func AppendBytes(cur realm, storeID string, idx, offset int64, chunk []byte) — chunk travels as base64
    args: [isStoreId, isIdx, isOffset, isChunk],
    send: null,
    gas: (a) => appendGas(base64Len(a[3]!), maybeSvgChunk(Number(a[2]), a[3]!), Number(a[2])),
    depositEstimate: (a) => ugnotOf(appendBytesStored(base64Len(a[3]!))),
    depositCap: (a) => capOf(ugnotOf(appendBytesStored(base64Len(a[3]!)))),
    doc: "chunk = base64 of 1..262,144 raw bytes; offset < 262,144; no coins; gas 30M + 80/B raster, 40M + 34k/B for a chunk that may complete an SVG (≈ 600M at 16 KiB); cap 1.5× (len×1.065 + 2.1 KB) × price",
  },
  {
    realm: "assets",
    func: "Truncate",
    // func Truncate(cur realm, storeID string, keep int64) — frees storage, refund to the signer
    args: [isStoreId, isKeep],
    send: null,
    gas: () => GAS.truncate,
    depositEstimate: fixed(0n),
    depositCap: fixed(100_000n),
    doc: "keep 0..10,000; no coins; cap 0.1 GNOT",
  },
  {
    realm: "assets",
    func: "Seal",
    // func Seal(cur realm, storeID string) — irreversible
    args: [isStoreId],
    send: null,
    gas: () => GAS.seal,
    depositEstimate: fixed(20_000n),
    depositCap: fixed(200_000n),
    doc: "no coins; cap 0.2 GNOT",
  },
  {
    realm: "mint",
    func: "Create",
    // func Create(cur realm, name, symbol, description, engineID, params string,
    //   maxSupply, royaltyBps int64, primaryPayees, royaltyPayees, expectedCID string) string
    args: [isName, isSymbol, isDescription, isEngine, isCreateParams, isSupply, isRoyalty, isEmpty, isEmpty, isCid],
    send: null,
    sendRange: () => [1n, CORE.createFeeCap],
    gas: () => GAS.create,
    depositEstimate: fixed(CREATE_DEPOSIT),
    depositCap: fixed(capOf(CREATE_DEPOSIT)),
    doc: "engineID == profile uploadEngine with params 'store:<id>', or a generative engine realm with '' / its JSON params (never 'store:'); payees '' (creator 100%); expectedCID required; send 1..1,000 GNOT (planner sends core.Fees().createFee); cap 3.6 GNOT",
  },
  {
    realm: "mint",
    func: "CreateSoulbound",
    // func CreateSoulbound(cur realm, …same as Create…) string — sinopia4 core-final round (I-20):
    // a non-transferable collection; royaltyBps must be 0
    args: [isName, isSymbol, isDescription, isEngine, isCreateParams, isSupply, isZero, isEmpty, isEmpty, isCid],
    send: null,
    sendRange: () => [1n, CORE.createFeeCap],
    gas: () => GAS.create,
    depositEstimate: fixed(CREATE_DEPOSIT),
    depositCap: fixed(capOf(CREATE_DEPOSIT)),
    doc: "as Create, for a non-transferable (soulbound) collection: royalty '0'; sinopia4 profiles only",
  },
  {
    realm: "upload",
    func: "Bind",
    // func Bind(cur realm, cid string)
    args: [isCid],
    send: null,
    gas: () => GAS.bind,
    depositEstimate: () => ugnotOf(BIND_BYTES),
    depositCap: () => capOf(ugnotOf(BIND_BYTES)) * 2n,
    doc: "no coins; cap 3× 3 KB × price (2,967 B measured)",
  },
  {
    realm: "upload",
    func: "Unbind",
    // func Unbind(cur realm, cid string) — core Draft only
    args: [isCid],
    send: null,
    gas: () => GAS.unbind,
    depositEstimate: fixed(0n),
    depositCap: fixed(100_000n),
    doc: "no coins; cap 0.1 GNOT",
  },
  {
    realm: "mint",
    func: "AddPhase",
    // func AddPhase(cur realm, cid, kind, set string,
    //   startHeight, endHeight, startPrice, floorPrice, stepBlocks, stepAmount, walletCap int64)
    args: [isCid, isPhaseKind, isSet, isHeight, isHeight, isPriceOrZero, isPriceOrZero, isNonNeg, isPriceOrZero, isNonNeg],
    send: null,
    gas: () => GAS.addPhase,
    depositEstimate: fixed(PHASE_DEPOSIT),
    depositCap: fixed(capOf(PHASE_DEPOSIT) * 2n),
    doc: "kind public|allow; set users|validators|holders:<cid>|merkle:<hex64>, ≤4 terms; no coins; cap 0.18 GNOT",
  },
  {
    realm: "mint",
    func: "Launch",
    // sinopia3: func Launch(cur realm, cid, creatorCommit string, revealWindow int64, useBeacon bool, beaconSource string)
    // sinopia4: … beaconSource, mode string) — the wizard launches reveal mode only (mode ""); core runs the
    // upload engine's CheckLaunch (T14: refused unless the store is bound to this collection)
    args: launchArgChecks(),
    send: null,
    gas: () => GAS.launch,
    depositEstimate: fixed(LAUNCH_DEPOSIT),
    depositCap: fixed(capOf(LAUNCH_DEPOSIT)),
    doc: "commit hex64; revealWindow 1,017..170,000; beaconSource '' | 'committed'; no coins; cap 0.36 GNOT",
  },
  {
    realm: "mint",
    func: "Reserve",
    // func Reserve(cur realm, cid string, count int64) string
    args: [isCid, isReserveCount],
    send: null,
    gas: (a) => GAS.reserveBase + (Number(a[1]) - 1) * GAS.reservePerExtra,
    depositEstimate: (a) => BigInt(mintDeposit(Number(a[1]))),
    depositCap: (a) => capOf(BigInt(mintDeposit(Number(a[1])))),
    doc: "count 1..10 per message; no coins; cap 1.5× mintDeposit(count)",
  },
  {
    realm: "core",
    func: "RevealCreatorSecret",
    // func RevealCreatorSecret(cur realm, cid, secret string)
    args: [isCid, isSecret],
    send: null,
    gas: () => GAS.reveal,
    depositEstimate: fixed(20_000n),
    depositCap: fixed(100_000n),
    doc: "secret = 64 lower-case hex (what this site generates); no coins; cap 0.1 GNOT",
  },
  {
    realm: "core",
    func: "Finalize",
    // func Finalize(cur realm, cid string) — permissionless
    args: [isCid],
    send: null,
    gas: () => GAS.finalize,
    depositEstimate: fixed(30_000n),
    depositCap: fixed(200_000n),
    doc: "no coins; cap 0.2 GNOT",
  },
  {
    realm: "upload",
    func: "Settle",
    // func Settle(cur realm, cid string) — anyone, after Final, idempotent
    args: [isCid],
    send: null,
    gas: () => GAS.settle,
    depositEstimate: fixed(15_000n),
    depositCap: fixed(100_000n),
    doc: "no coins; cap 0.1 GNOT",
  },
];
