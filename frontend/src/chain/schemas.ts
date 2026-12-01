import { z } from "zod";

/**
 * Shapes of the JSON strings returned by the realms (design doc §2.5). This
 * file is the frontend's half of the contract: every JSON read goes through
 * one of these schemas, so a realm change that breaks the shape surfaces as
 * a clear "unexpected data" state instead of a crashed page.
 *
 * Text fields are plain strings here; screens render them through React
 * (escaped) and `SafeText` flags bidi/control characters.
 *
 * Key names follow the realms as written in platform/realms (2026-10-31):
 * `rename` maps their keys onto the frontend's, and "" (the realms' "not
 * set") becomes null, so screens get one stable shape.
 */

/** Copies `from` keys to `to` keys on a raw JSON object before validation. */
function rename(map: Record<string, string>) {
  return (raw: unknown) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
    const o: Record<string, unknown> = { ...(raw as Record<string, unknown>) };
    for (const [from, to] of Object.entries(map)) {
      if (o[to] === undefined && o[from] !== undefined) o[to] = o[from];
    }
    return o;
  };
}

const emptyToNull = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === "" || v === undefined ? null : v), t.nullable());

const address = z.string().regex(/^g1[02-9ac-hj-np-z]{38}$/);
const height = z.number().int().nonnegative();
const ugnot = z.number().int().nonnegative();
const tid = z.string().regex(/^\d{1,6}$/);
/** Engine-author fee, 0..engine.MaxFeeBps (500). */
const engineBps = z.number().int().min(0).max(500);
const hex = z.string().regex(/^[0-9a-f]*$/);

export const CollectionState = z.enum(["draft", "scheduled", "minting", "closed", "revealing", "final"]);
export type CollectionState = z.infer<typeof CollectionState>;

// "open": sinopia4 open seed mode (no secrets, public salt; never a fair launch, I-17).
export const Badge = z.enum(["pending", "2/2", "creator-only", "beacon-only", "fallback", "open"]);
export type Badge = z.infer<typeof Badge>;

/**
 * Seed mode after Launch (sinopia4 core JSON "mode"): "reveal" = commit–reveal
 * or "open" (salt public from Launch). Absent before Launch and on sinopia3
 * (undefined = reveal). Any other value fails the parse: an unknown mode has
 * unknown fairness.
 *
 * Every sinopia4-only field below is optional (undefined on sinopia3), so one
 * schema reads both cores and object literals elsewhere stay valid.
 */
export const SeedMode = z.enum(["reveal", "open"]);
export type SeedMode = z.infer<typeof SeedMode>;

const traitTypeList = z.array(z.string().max(64)).max(32);

/**
 * Engine access policy (sinopia4 core, I-19, docs/mainnet/engine-access-policy.md):
 * who may open a collection with an engine. "closed" (signature engine, the
 * default of every registration) = its manifest author only; "licensed" =
 * the author and holders of a licence with room; "open" (tool engine) = anyone.
 */
export const EnginePolicy = z.enum(["closed", "licensed", "open"]);
export type EnginePolicy = z.infer<typeof EnginePolicy>;

/** How a collection's creator was allowed to use its engine (collection JSON "access", sinopia4). */
export const CollectionAccess = z.enum(["author", "licence", "open"]);
export type CollectionAccess = z.infer<typeof CollectionAccess>;

export const TraitSchema = z.object({
  trait_type: z.string().max(64),
  value: z.union([z.string().max(64), z.number()]).transform(String),
});
export type Trait = z.infer<typeof TraitSchema>;

export const CollectionSchema = z.preprocess(rename({ cid: "id", engine: "engineID" }), z.object({
  id: z.string().regex(/^\d{1,9}$/),
  name: z.string().max(64),
  symbol: z.string().max(16),
  description: z.string().max(1024),
  creator: address,
  engineID: z.string(),
  params: z.string().max(4096),
  maxSupply: z.number().int().positive(),
  minted: z.number().int().nonnegative(),
  royaltyBps: z.number().int().min(0).max(10_000),
  state: CollectionState,
  startHeight: height,
  endHeight: height,
  // Only present once the collection is launched.
  revealDeadline: height.default(0),
  badge: z.preprocess((v) => (v === "" ? undefined : v), Badge.default("pending")),
  minter: z.string(),
  /** Engine author paid on every primary and secondary sale (0 bps when the creator is the author). */
  engineAuthor: emptyToNull(address),
  /** Engine-author fee a sale pays now: the Launch snapshot, capped by the platform cap. */
  engineFeeBps: engineBps.default(0),
  /** Randomness source after Launch: "committed" (platform beacon) or a provider realm path. */
  beaconSource: z.string().max(256).default(""),
  // --- sinopia4 (wp-c-api.md §4 "Collection JSON"); absent on sinopia3 ---
  /** "reveal" (commit–reveal) or "open"; undefined before Launch and on sinopia3. */
  mode: SeedMode.optional(),
  /** The collection's own trait list (per-collection names, M-6); undefined on sinopia3. */
  traitTypes: traitTypeList.optional(),
  /** Final salt (hex); null before Final, undefined on sinopia3 (read Provenance there). */
  salt: emptyToNull(z.string().regex(/^[0-9a-f]{64}$/)).optional(),
  /** How the creator was allowed to use the engine at creation (I-19); undefined on sinopia3. */
  access: CollectionAccess.optional(),
  /**
   * Non-transferable (soulbound, core I-20): tokens never move or get approved, the market never
   * lists them, the owner may burn after Final. Fixed at creation; undefined on sinopia3 (= false).
   */
  soulbound: z.boolean().optional(),
}));
export type Collection = z.infer<typeof CollectionSchema>;

/** True for a non-transferable (soulbound) collection; sinopia3 collections never are. */
export function isSoulbound(c: Pick<Collection, "soulbound"> | null | undefined): boolean {
  return c?.soulbound === true;
}

export const CollectionListSchema = z.array(CollectionSchema);

export const CardSchema = z.object({
  tid,
  owner: address,
  ownerName: z.string().max(64).optional().default(""),
  traits: z.array(TraitSchema).max(32),
  listing: z.object({ id: z.string(), price: ugnot }).nullable(),
});
export type Card = z.infer<typeof CardSchema>;
export const CardListSchema = z.array(CardSchema);

export const TokenStateSchema = z.object({
  mintHeight: height,
  lastMoveHeight: height,
  moves: z.number().int().nonnegative(),
  /** The address the token was minted to (core-final round, I-20); undefined on sinopia3. */
  firstOwner: address.optional(),
});
export type TokenState = z.infer<typeof TokenStateSchema>;

export const ProvenanceSchema = z.object({
  domain: z.string().optional(),
  /** sinopia4: "reveal" | "open" (open: no commitments or secrets, salt = sha256(domain|open|v1|chain|cid)). */
  mode: SeedMode.optional(),
  chainId: z.string(),
  cid: z.string(),
  creatorCommit: hex.default(""),
  beaconCommit: emptyToNull(hex),
  creatorSecret: emptyToNull(z.string()),
  beaconSecret: emptyToNull(z.string()),
  entropy: hex.default(""),
  salt: emptyToNull(hex),
  badge: z.preprocess((v) => (v === "" || v === undefined ? "pending" : v), Badge),
  beaconSource: z.string().max(256).default(""),
  /** Randomness-provider round (0 for the committed beacon). */
  round: z.number().int().nonnegative().default(0),
  reserves: z.array(z.object({ to: address, n: z.number().int().positive(), height })).default([]),
});
export type Provenance = z.infer<typeof ProvenanceSchema>;

export const ManifestSchema = z.object({
  name: z.string().max(64),
  version: z.string().max(32),
  description: z.string().max(1024),
  license: z.string().max(64),
  author: address,
  paramsSchema: z.string().max(8192),
  traitTypes: z.array(z.string().max(64)).max(32),
  living: z.boolean(),
  /** engine/v1 manifests: > 0; engine/v2 media engines may declare 0 (their Render is the card). */
  maxSVGBytes: z.number().int().nonnegative(),
  /** Author fee fixed at registration (engine.Manifest.FeeBps). */
  feeBps: engineBps.default(0),
  /** engine/v2: "svg" (art is the SVG) or "media" (art via Media: raster/SVG data or ipfs://). sinopia3 = svg. */
  kind: z.enum(["svg", "media"]).optional(),
  /** engine/v2 media engines: 1..262,144; 0 for svg engines. */
  maxMediaBytes: z.number().int().min(0).max(262_144).optional(),
});
export type Manifest = z.infer<typeof ManifestSchema>;

/** The realm writes the manifest flat on the record; nest it for the UI. */
function nestManifest(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || "manifest" in raw) return raw;
  const o = raw as Record<string, unknown>;
  return {
    ...o,
    claimed: o.claimed ?? o.status !== "unclaimed",
    manifest: { ...o, maxSVGBytes: o.maxSVGBytes ?? o.maxSvgBytes },
  };
}

export const EngineSchema = z.preprocess(nestManifest, z.object({
  id: z.string(),
  pkgPath: z.string().optional(),
  manifest: ManifestSchema,
  // sinopia4 adds "superseded": another registration of the same fingerprint won (ENG-M1, I-14).
  status: z.preprocess((v) => (v === "unclaimed" ? "unverified" : v), z.enum(["unverified", "reviewed", "deprecated", "superseded"])),
  claimed: z.boolean(),
  fingerprint: hex,
  /** feeBps under the platform's current engine-fee cap. */
  effectiveFeeBps: engineBps.default(0),
  mutable: z.boolean().default(false),
  /** Only when the chain reports it (sinopia4: engine JSON "collections"; sinopia3 has no count). */
  collections: z.number().int().nonnegative().optional(),
  // --- sinopia4 engine registry (wp-c-api.md §3); absent on sinopia3 ---
  registeredHeight: height.optional(),
  /** "source" = fingerprint reserved in core's source, "commit" = ReserveFingerprint, "" = none. */
  reservation: z.enum(["source", "commit", ""]).optional(),
  priority: height.optional(),
  /** Engine id that superseded this record, or null. */
  supersededBy: emptyToNull(z.string().max(256)).optional(),
  /** Who deprecated it: the author or the admin (timelocked engine.deprecate); null = not deprecated. */
  deprecatedBy: emptyToNull(z.enum(["author", "admin"])).optional(),
  /** Who may create collections with it (I-19); undefined on sinopia3 (anyone could). */
  policy: EnginePolicy.optional(),
  /** Live licences granted by the author (≤ core.MaxLicencesPerEngine); undefined on sinopia3. */
  licences: z.number().int().min(0).max(1000).optional(),
}));
export type Engine = z.infer<typeof EngineSchema>;
export const EngineListSchema = z.array(EngineSchema);

export const PhaseSchema = z.object({
  /** Filled from array position when the realm omits it. */
  index: z.number().int().nonnegative(),
  kind: z.enum(["allow", "public"]),
  set: z.string().max(256),
  startHeight: height,
  endHeight: height,
  startPrice: ugnot,
  floorPrice: ugnot,
  // 0 for a fixed-price phase (the realm writes stepBlocks = stepAmount = 0).
  stepBlocks: z.number().int().nonnegative(),
  stepAmount: ugnot,
  walletCap: z.number().int().nonnegative(),
});
export type Phase = z.infer<typeof PhaseSchema>;
export const PhaseListSchema = z.preprocess(
  (raw) => (Array.isArray(raw) ? raw.map((p, i) => (p && typeof p === "object" && !("index" in p) ? { ...p, index: i } : p)) : raw),
  z.array(PhaseSchema),
);

export const EligibilitySchema = z.object({
  phase: z.preprocess((v) => (typeof v === "number" && v < 0 ? null : v), z.number().int().nullable()),
  eligible: z.boolean(),
  reason: z.string().max(256),
  // The realm writes -1 for "no wallet cap"; MAX_SAFE_INTEGER keeps Math.min callers simple.
  remainingCap: z
    .number()
    .int()
    .min(-1)
    .transform((v) => (v < 0 ? Number.MAX_SAFE_INTEGER : v))
    .default(0),
  /** Unit price at the queried height (absent when no phase is open). */
  price: ugnot.optional(),
});
export type Eligibility = z.infer<typeof EligibilitySchema>;

export const ListingSchema = z.object({
  /** Sequence id (events); a listing is addressed by (cid, tid). */
  id: z.string(),
  cid: z.string(),
  tid,
  seller: address,
  price: ugnot,
  /** Deposit return the buyer attaches on top of the price; paid to the seller. */
  deposit: ugnot.default(0),
  moves: z.number().int().nonnegative(),
  /** Engine-author fee pinned at List; a sale pays min(this, the collection's current). */
  engineFeeBps: engineBps.default(0),
});
export type Listing = z.infer<typeof ListingSchema>;

export const FeesSchema = z.object({
  createFee: ugnot,
  primaryBps: z.number().int().min(0).max(10_000),
  secondaryBps: z.number().int().min(0).max(10_000),
  treasury: address,
  /** Platform cap on engine-author fees (admin, timelocked) and its hard cap. */
  engineCapBps: engineBps.default(500),
  engineFeeCapBps: engineBps.default(500),
});
export type Fees = z.infer<typeof FeesSchema>;

// ---------------------------------------------------------------------------
// sinopia4 core reads (docs/mainnet/wp-c-api.md); never called on sinopia3.

const mediaMime = z.enum(["image/svg+xml", "image/png", "image/webp", "image/jpeg"]);

/**
 * `core.TokenMediaInfo(cid, tid)` = {source, mime, sha256, uri, bytes}: what
 * TokenURI returns, without the payload. "data": TokenURI is a checked
 * data:<mime>;base64 file of `bytes` bytes; "ipfs": TokenURI is `uri`
 * (ipfs://<CIDv1>); "placeholder" / "svg" / "card": an SVG data URI.
 */
export const TokenMediaInfoSchema = z
  .object({
    source: z.enum(["placeholder", "svg", "card", "data", "ipfs"]),
    mime: z.union([mediaMime, z.literal("")]).default(""),
    sha256: z.string().regex(/^([0-9a-f]{64})?$/).default(""),
    uri: z.string().regex(/^(ipfs:\/\/b[a-z2-7]{58})?$/).default(""),
    bytes: z.number().int().min(0).max(262_144).default(0),
  })
  .refine((m) => (m.source === "data" ? m.mime !== "" && m.sha256 !== "" && m.bytes > 0 : true), "data media needs mime, sha256 and bytes")
  .refine((m) => (m.source === "ipfs" ? m.uri !== "" : m.uri === ""), "uri only for ipfs");
export type TokenMediaInfo = z.infer<typeof TokenMediaInfoSchema>;

/** `core.ReservedFingerprints()` = [{name, fingerprint, author}] (the in-source table, I-14). */
export const ReservedFingerprintSchema = z.object({
  name: z.string().max(64),
  // the upload card's row is a placeholder until WP-F fills it ("TBD-upload-card")
  fingerprint: z.string().max(80),
  author: address,
});
export type ReservedFingerprint = z.infer<typeof ReservedFingerprintSchema>;
export const ReservedFingerprintListSchema = z.array(ReservedFingerprintSchema);

/** `core.Reservation(author, commit)` = {author, commit, height, validFrom, expires, active} or null. */
export const ReservationSchema = z
  .object({
    author: address,
    commit: z.string().regex(/^[0-9a-f]{64}$/),
    height,
    validFrom: height,
    expires: height,
    active: z.boolean(),
  })
  .nullable();
export type Reservation = z.infer<typeof ReservationSchema>;

/** core.MaxLicenceCollections / MaxLicencesPerEngine (access.gno). */
export const MAX_LICENCE_COLLECTIONS = 1000;
export const MAX_LICENCES_PER_ENGINE = 1000;
/** GrantLicence feeBps meaning "the manifest's fee applies" (core.LicenceFeeDefault). */
export const LICENCE_FEE_DEFAULT = -1;

/**
 * `core.Licence(id, holder)` = {engine, holder, maxCollections, used, feeBps,
 * grantedHeight} or null; `core.Licences(id, offset, limit)` = an array of
 * them in holder-address order. feeBps -1 = the manifest fee; used never
 * exceeds maxCollections (I-19).
 */
export const LicenceSchema = z
  .object({
    engine: z.string().max(256),
    holder: address,
    maxCollections: z.number().int().min(1).max(MAX_LICENCE_COLLECTIONS),
    used: z.number().int().min(0).max(MAX_LICENCE_COLLECTIONS),
    feeBps: z.number().int().min(LICENCE_FEE_DEFAULT).max(500),
    grantedHeight: height,
  })
  .refine((l) => l.used <= l.maxCollections, "a licence's used count never exceeds its maximum");
export type Licence = z.infer<typeof LicenceSchema>;
export const LicenceOrNullSchema = LicenceSchema.nullable();
export const LicenceListSchema = z.array(LicenceSchema).max(50);

/** `reader.StudioTraits`: counts per trait type and value over n sample seeds. */
export const TraitDistributionSchema = z.object({
  n: z.number().int().nonnegative(),
  counts: z.record(z.string(), z.record(z.string(), z.number().int().nonnegative())),
});
export type TraitDistribution = z.infer<typeof TraitDistributionSchema>;

/** One entry in a token's on-chain history (from indexer events). */
export interface HistoryEvent {
  kind: "mint" | "transfer" | "sale" | "list";
  height: number;
  from?: string;
  to?: string;
  price?: number;
  hash: string;
}

// ---------------------------------------------------------------------------
// Uploaded collections (docs/uploaded-collections.md §5.2–§5.3, §0a, §0b).
// Shapes = the realm JSON as implemented (realms/r/assets/v1/reads.gno,
// realms/r/engines/upload/reads.gno). The contract test
// (uploadContract.test.ts) parses the JSON the Gno filetest
// realms/r/engines/upload/z_upload_contract_filetest.gno prints and fails on
// any key the frontend neither reads nor lists as ignored, so a realm change
// breaks a test on both sides. Anything unexpected degrades to the safe
// reading (a not-ready badge, an unrevealed token) instead of a crash (OA S2).

/** Accepts JSON numbers and decimal strings (int64 written either way). */
const count = z.preprocess(
  (v) => (typeof v === "string" && /^\d{1,15}$/.test(v) ? Number(v) : v),
  z.number().int().nonnegative(),
);
/** Index or -1 ("none"), e.g. assets.Store `nextUpload`. */
const indexOrNone = z.number().int().min(-1);
const sha256Hex = z.string().regex(/^[0-9a-f]{64}$/);
const idString = z.preprocess((v) => (typeof v === "number" ? String(v) : v), z.string().regex(/^\d{0,18}$/));

export const StorageBadgeSchema = z.enum(["computed", "onchain", "ipfs", "mixed", "unbound"]);

export const UploadReason = z.enum([
  "not-upload", "no-store", "store-not-sealed", "unbound", "bound-elsewhere", "supply-mismatch", "ready",
]);
export type UploadReason = z.infer<typeof UploadReason>;

/** `upload.Status(cid)` = {cid, upload, state, store, bound, ready, reason, badge, settled, maxSupply, slots}. */
export const UploadStatusSchema = z.object({
  cid: idString.default(""),
  upload: z.boolean().default(false),
  /** core state of the collection (draft … final). */
  state: z.string().max(16).default(""),
  store: idString.default(""),
  bound: z.boolean().default(false),
  ready: z.boolean().default(false),
  // An unknown reason is shown as-is in the UI but never counts as ready.
  reason: z.string().max(64).default(""),
  badge: StorageBadgeSchema.catch("unbound"),
  settled: z.boolean().default(false),
  /** core maxSupply and the store's slots (Σ editions); ready needs them equal. */
  maxSupply: count.default(0),
  slots: count.default(0),
}).transform((s) => ({ ...s, ready: s.ready && s.bound && (s.reason === "" || s.reason === "ready") }));
export type UploadStatus = z.infer<typeof UploadStatusSchema>;

/**
 * `assets.Store(storeID)` = {id, owner, label, state:"draft"|"sealed",
 * createdHeight, sealedHeight, artworks, slots, onchainN, ipfsN,
 * onchainBytes, received, complete, nextUpload, badge, traitTypes, tiers}.
 * `received` / `nextUpload` drive the wizard's resume; badge "empty" (no
 * artwork yet) reads as "unbound".
 */
export const UploadStoreSchema = z.preprocess(
  rename({ storeID: "id", store: "id", n: "artworks", sealed_height: "sealedHeight" }),
  z.object({
    id: idString,
    owner: address,
    label: z.string().max(64).default(""),
    sealed: z.preprocess((v) => v ?? undefined, z.boolean().optional()),
    state: z.string().max(16).optional(),
    createdHeight: count.default(0),
    sealedHeight: count.default(0),
    artworks: count,
    slots: count,
    onchainN: count.default(0),
    ipfsN: count.default(0),
    onchainBytes: count.default(0),
    /** On-chain bytes stored so far. */
    received: count.default(0),
    /** received == onchainBytes. */
    complete: z.boolean().default(false),
    /** Index AppendBytes expects next; -1 when every on-chain artwork is complete. */
    nextUpload: indexOrNone.default(-1),
    traitTypes: z.array(z.string().max(20)).max(16).default([]),
    tiers: z.array(z.string().max(20)).max(8).default([]),
    badge: StorageBadgeSchema.catch("unbound"),
  }).transform(({ state, sealed, ...s }) => ({ ...s, sealed: sealed ?? state === "sealed" })),
);
export type UploadStore = z.infer<typeof UploadStoreSchema>;

const kindField = z.preprocess(
  (v) =>
    v === 1 || v === "chain" || v === "onchain" || v === "on-chain"
      ? "chain"
      : v === 2 || v === 3 || v === "ipfs" || v === "ipfs-raw" || v === "ipfs-unixfs" || v === "unixfs"
        ? "ipfs"
        : v,
  z.enum(["chain", "ipfs"]),
);
const MIME_ALIASES: Record<string, string> = {
  svg: "image/svg+xml", png: "image/png", webp: "image/webp", jpeg: "image/jpeg", jpg: "image/jpeg",
  1: "image/svg+xml", 2: "image/png", 3: "image/webp", 4: "image/jpeg",
};
const mimeField = z.preprocess(
  (v) => (typeof v === "string" || typeof v === "number" ? (MIME_ALIASES[String(v).toLowerCase()] ?? v) : v),
  z.enum(["image/svg+xml", "image/png", "image/webp", "image/jpeg"]),
);
const ipfsCid = z.string().regex(/^(b[a-z2-7]{58})?$/);

/**
 * One artwork record (`assets.Artworks` / `ArtworkJSON`): {index, kind, mime,
 * mimeType, size, have, complete, editions, slotStart, slotEnd, sha256,
 * digest, cid, title, tier, traits}. `mime` is the short name ("png"),
 * `mimeType` the media type (ignored: derived from `mime`); `have` = bytes
 * received (= size for IPFS records), the wizard resumes from it; `digest` is
 * the dag-pb root for UnixFS CIDs ("" otherwise).
 */
export const ArtworkSchema = z.preprocess(
  rename({ idx: "index", slot_end: "slotEnd", ipfsCid: "cid" }),
  z.object({
    index: count,
    kind: kindField,
    mime: mimeField,
    size: count,
    have: count.default(0),
    editions: count.default(1),
    slotStart: count.default(0),
    slotEnd: count,
    sha256: sha256Hex,
    digest: z.string().regex(/^([0-9a-f]{64})?$/).default(""),
    cid: ipfsCid.default(""),
    title: z.string().max(80).default(""),
    tier: z.string().max(20).default(""),
    traits: z.array(TraitSchema).max(16).default([]),
    complete: z.boolean().default(true),
  }),
);
export type Artwork = z.infer<typeof ArtworkSchema>;
export const ArtworkListSchema = z.array(ArtworkSchema).max(50);

const revealedArtwork = z.object({
  revealed: z.literal(true),
  /** Collection id (the realm's `collection` key; `cid` is the IPFS CID). */
  collection: idString.default(""),
  tid: z.string().max(12).default(""),
  store: idString,
  artwork: count,
  slot: count,
  edition: count,
  editions: count,
  kind: kindField,
  mime: mimeField,
  /**
   * sinopia4 (upload review I6): true = on-chain file whose type the chain checked
   * (magic + header); false = IPFS, the type is the creator's claim.
   * Absent on sinopia3.
   */
  mimeVerified: z.boolean().optional(),
  size: count,
  sha256: sha256Hex,
  /** IPFS CIDv1 ("" for on-chain artworks). */
  cid: ipfsCid.default(""),
  /** dag-pb root digest of a UnixFS CID, "" otherwise. */
  digest: z.string().regex(/^([0-9a-f]{64})?$/).default(""),
  /** "ipfs://<cid>" for IPFS art, "" for on-chain art (bytes: upload.TokenImage). Not used for display. */
  uri: z.string().max(400).default(""),
  tier: z.string().max(20).default(""),
  /** Always "creator" for upload collections. */
  tierSource: z.string().max(16).default("creator"),
  title: z.string().max(80).default(""),
  /** "shuffled" (Feistel) or "edition" (single-artwork store). */
  assignment: z.enum(["shuffled", "edition"]).catch("shuffled"),
  /** Real-name attributes as the adapter writes them: Tier, creator traits, Edition (E > 1), Storage. */
  traits: z.array(TraitSchema).max(32).default([]),
});

/**
 * `upload.TokenArtwork(cid, tid)`. The realm writes {collection, tid,
 * revealed, ready, reason} and the art fields only when revealed AND ready.
 * Normalized to {revealed:false, notReady, reason} for "nothing to show" so a
 * page can never show half an assignment: notReady=false before Final
 * (reason is then the collection's readiness, usually "ready"), notReady=true
 * when the collection is Final but its store is not bound/ready (T14: its
 * art never appears).
 */
export const TokenArtworkSchema = z.preprocess(
  (raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
    const o = { ...(raw as Record<string, unknown>) };
    if (o.revealed !== true || o.ready === false) {
      return { revealed: false, notReady: o.revealed === true, reason: typeof o.reason === "string" ? o.reason : "" };
    }
    // `cid` is the IPFS CID ("" on chain); a collection id there is ignored.
    if (typeof o.cid === "string" && !/^b[a-z2-7]{58}$/.test(o.cid)) o.cid = "";
    if ((!o.cid || o.cid === "") && typeof o.uri === "string" && o.uri.startsWith("ipfs://")) o.cid = o.uri.slice(7);
    if (o.mimeType !== undefined && o.mime === undefined) o.mime = o.mimeType;
    return o;
  },
  z.discriminatedUnion("revealed", [
    z.object({ revealed: z.literal(false), notReady: z.boolean().default(false), reason: z.string().max(64).default("") }),
    revealedArtwork,
  ]),
);
export type TokenArtwork = z.infer<typeof TokenArtworkSchema>;
export type RevealedArtwork = Extract<TokenArtwork, { revealed: true }>;

/**
 * `upload.SetComposition(cid)` = {collection, store, ready, reason, set} with
 * set = `assets.Composition(store)`: {store, sealed, artworks, slots,
 * tiers:[{name, artworks, slots}] (low → high), untiered:{artworks, slots},
 * traits:[{trait_type, values:[{value, artworks, slots}], none}]}. Lifted
 * and normalized to tier rows and a type → value → slots map; a bare
 * composition (no wrapper) or a {name: slots} tier map is accepted too.
 */
const countPair = z.object({ artworks: count.default(0), slots: count.default(0) });

function liftComposition(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  let o = { ...(raw as Record<string, unknown>) };
  if (o.set && typeof o.set === "object" && !Array.isArray(o.set)) {
    o = { ...(o.set as Record<string, unknown>), ready: o.ready, reason: o.reason, store: (o.set as Record<string, unknown>).store ?? o.store };
  }
  const tiers = o.tiers;
  if (tiers && typeof tiers === "object" && !Array.isArray(tiers)) {
    o.tiers = Object.entries(tiers as Record<string, unknown>).map(([name, slots]) => ({ name, slots }));
  } else if (Array.isArray(tiers)) {
    o.tiers = tiers.map((t) => {
      if (!t || typeof t !== "object") return t;
      const r = t as Record<string, unknown>;
      return { ...r, name: r.name ?? r.tier ?? r.value, slots: r.slots ?? r.count ?? r.n };
    });
  }
  if (Array.isArray(o.traits)) {
    const map: Record<string, Record<string, unknown>> = {};
    for (const t of o.traits as unknown[]) {
      if (!t || typeof t !== "object") continue;
      const r = t as { trait_type?: unknown; values?: unknown };
      if (typeof r.trait_type !== "string" || !Array.isArray(r.values)) continue;
      const byValue: Record<string, unknown> = (map[r.trait_type] = {});
      for (const v of r.values as { value?: unknown; slots?: unknown }[]) if (typeof v?.value === "string") byValue[v.value] = v.slots;
    }
    o.traits = map;
  }
  if (o.slots === undefined) o.slots = o.total;
  return o;
}

export const SetCompositionSchema = z.preprocess(
  liftComposition,
  z.object({
    store: idString.default(""),
    sealed: z.boolean().default(true),
    slots: count,
    artworks: count.default(0),
    tiers: z
      .array(z.object({ name: z.string().max(20), slots: count, artworks: count.default(0) }))
      .max(8)
      .default([]),
    untiered: countPair.default({ artworks: 0, slots: 0 }),
    traits: z.record(z.string().max(20), z.record(z.string().max(40), count)).default({}),
    ready: z.boolean().optional(),
    reason: z.string().max(64).optional(),
  }),
);
export type SetComposition = z.infer<typeof SetCompositionSchema>;
