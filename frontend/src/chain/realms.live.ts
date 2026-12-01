import type { z } from "zod";
import { chain } from "@/config/chain";
import { NotFoundError, RealmError } from "./errors";
import { expectNumber, expectString, gnoAddress, gnoInt, gnoString, parseQEval } from "./gnoValue";
import { tokenHistory } from "./indexer";
import { fetchVerified, gatewayHost } from "./ipfs";
import type { RealmsApi } from "./realms";
import { accountOnChain, latestHeight, qeval, qfile, type QueryOptions } from "./rpc";
import { decodeSvgDataUri } from "./sanitize";
import {
  ArtworkListSchema,
  CardListSchema,
  CollectionListSchema,
  CollectionSchema,
  EligibilitySchema,
  EngineListSchema,
  EngineSchema,
  EnginePolicy,
  FeesSchema,
  LicenceListSchema,
  LicenceOrNullSchema,
  ListingSchema,
  PhaseListSchema,
  ProvenanceSchema,
  ReservationSchema,
  ReservedFingerprintListSchema,
  TokenMediaInfoSchema,
  TokenStateSchema,
  TraitDistributionSchema,
  TraitSchema,
  SetCompositionSchema,
  TokenArtworkSchema,
  UploadStatusSchema,
  UploadStoreSchema,
} from "./schemas";
import { confirm, prepareTx, sendPrepared } from "./tx";
import { smallReaderPages, UPLOAD_PAGE } from "./upload";
import { CORE_API } from "./coreApi";

const { core, mint, market, reader } = chain.realms;
const MAX_PAGE = 50;

/** Upload realm paths, or a clear error when this chain profile has none. */
function uploadRealm(which: "upload" | "assets"): string {
  const p = chain.realms[which];
  if (!p) throw new NotFoundError("Uploaded collections are not configured for this chain.");
  return p;
}

/** Reads a realm function that returns a JSON string and validates it. */
async function json<T>(pkg: string, expr: string, schema: z.ZodType<T>, opts?: QueryOptions): Promise<T> {
  const s = expectString(await qeval(pkg, expr, opts));
  if (s === "") throw new NotFoundError("Nothing exists at this address on the chain.");
  return schema.parse(JSON.parse(s));
}

/** Unwraps a Go `(T, error)` pair. */
function valueOrError(raw: string): string {
  const [value, err] = parseQEval(raw);
  if (err && err.value !== null) throw new RealmError("panic", String(err.value));
  if (!value || typeof value.value !== "string") throw new RealmError("unknown", "unexpected result");
  return value.value;
}

const page = (n: number) => gnoInt(Math.min(MAX_PAGE, Math.max(1, n)));

/** The reads whose existence or source differs between core generations (chain/coreApi.ts). */
type CoreGenerationReads = Pick<
  RealmsApi,
  | "coreVersion" | "tokenMediaInfo" | "tokenCard" | "collectionsByEngine" | "reservedFingerprints" | "reservation" | "tokenImage"
  | "enginePolicy" | "licence" | "licences" | "paramsTaken" | "createRefusal"
>;

const tokenURI = async (cid: string, tid: string, opts?: QueryOptions) =>
  valueOrError(await qeval(core, `TokenURI(${gnoString(cid)}, ${gnoString(tid)})`, opts));

/** sinopia3: none of the new reads exist; answer "not available" without a chain read. */
const core3Reads: CoreGenerationReads = {
  coreVersion: async () => "",
  tokenMediaInfo: async () => null,
  tokenCard: (cid, tid, opts) => tokenURI(cid, tid, opts),
  collectionsByEngine: async () => null,
  reservedFingerprints: async () => [],
  reservation: async () => null,
  enginePolicy: async () => null,
  licence: async () => null,
  licences: async () => [],
  paramsTaken: async () => "",
  createRefusal: async () => null,
  async tokenImage(cid, tid) {
    return expectString(await qeval(uploadRealm("upload"), `TokenImage(${gnoString(cid)}, ${gnoString(tid)})`));
  },
};

/** sinopia4 (docs/mainnet/wp-c-api.md, C1). */
const core4Reads: CoreGenerationReads = {
  coreVersion: async () => expectString(await qeval(core, "Version()")),
  tokenMediaInfo: (cid, tid) =>
    json(core, `TokenMediaInfo(${gnoString(cid)}, ${gnoString(tid)})`, TokenMediaInfoSchema),
  async tokenCard(cid, tid, opts) {
    return valueOrError(await qeval(core, `TokenCard(${gnoString(cid)}, ${gnoString(tid)})`, opts));
  },
  collectionsByEngine: (id, offset, limit) =>
    json(core, `CollectionsByEngine(${gnoString(id)}, ${gnoInt(offset)}, ${page(limit)})`, CollectionListSchema),
  reservedFingerprints: () => json(core, "ReservedFingerprints()", ReservedFingerprintListSchema),
  async reservation(author, commitHex) {
    const s = expectString(await qeval(core, `Reservation(${gnoAddress(author)}, ${gnoString(commitHex)})`));
    return ReservationSchema.parse(JSON.parse(s === "" ? "null" : s));
  },
  async enginePolicy(id) {
    return EnginePolicy.parse(expectString(await qeval(core, `EnginePolicy(${gnoString(id)})`)));
  },
  async licence(id, holder) {
    const s = expectString(await qeval(core, `Licence(${gnoString(id)}, ${gnoAddress(holder)})`));
    return LicenceOrNullSchema.parse(JSON.parse(s === "" ? "null" : s));
  },
  licences: (id, offset, limit) =>
    json(core, `Licences(${gnoString(id)}, ${gnoInt(offset)}, ${page(limit)})`, LicenceListSchema),
  async paramsTaken(id, params) {
    const cid = expectString(await qeval(core, `ParamsTaken(${gnoString(id)}, ${gnoString(params)})`));
    if (!/^(?:[1-9]\d{0,8})?$/.test(cid)) throw new RealmError("unknown", "unexpected ParamsTaken answer");
    return cid;
  },
  async createRefusal(id, creator, params) {
    // core's own text, shown as text (React escapes it); bounded
    return expectString(await qeval(core, `CreateRefusal(${gnoString(id)}, ${gnoAddress(creator)}, ${gnoString(params)})`)).slice(0, 512);
  },
  // M-3/M-30: core serves the checked media file. TokenMediaInfo first (no
  // payload): only source "data" means TokenURI is the file; for ipfs, the
  // card (core refused the file) or the placeholder the answer is "".
  async tokenImage(cid, tid) {
    const info = await core4Reads.tokenMediaInfo(cid, tid);
    if (info?.source !== "data") return "";
    const uri = await tokenURI(cid, tid);
    return uri.startsWith(`data:${info.mime};base64,`) ? uri : "";
  },
};

const coreReads: CoreGenerationReads = CORE_API === 4 ? core4Reads : core3Reads;

export const liveRealms: RealmsApi = {
  mode: "live",

  height: latestHeight,

  fees: () => json(core, "Fees()", FeesSchema),

  async username(addr) {
    const [res] = parseQEval(await qeval(chain.users, `ResolveAddress(${gnoAddress(addr)})`));
    // (&(struct{(addr),(name),(deleted)} …UserData) …) or (nil *…UserData)
    if (!res || !Array.isArray(res.value)) return null;
    const [, name, deleted] = res.value;
    return typeof name === "string" && name && deleted !== true ? name : null;
  },

  collections: (offset, limit) => json(core, `Collections(${gnoInt(offset)}, ${page(limit)})`, CollectionListSchema),
  collectionsByCreator: (addr, offset, limit) =>
    json(core, `CollectionsByCreator(${gnoAddress(addr)}, ${gnoInt(offset)}, ${page(limit)})`, CollectionListSchema),
  collection: (cid) => json(core, `Collection(${gnoString(cid)})`, CollectionSchema),
  cards: (cid, offset, limit) =>
    json(reader, `Cards(${gnoString(cid)}, ${gnoInt(offset)}, ${page(limit)})`, CardListSchema),

  /**
   * No single realm call returns this yet, so it pages reader.Cards (50 per
   * call, 4 in flight). Candidate for the aggregator or a reader function.
   */
  async traitCounts(cid) {
    const c = await liveRealms.collection(cid);
    const counts: Record<string, Record<string, number>> = {};
    // uploaded and Katman kit collections: the reader serves at most 20 cards per call (upload review M1, reader smallPages)
    const per = smallReaderPages(c.engineID) ? UPLOAD_PAGE.cards : MAX_PAGE;
    const offsets = Array.from({ length: Math.ceil(c.minted / per) }, (_, i) => i * per);
    for (let i = 0; i < offsets.length; i += 4) {
      const pages = await Promise.all(offsets.slice(i, i + 4).map((o) => liveRealms.cards(cid, o, per)));
      for (const card of pages.flat()) {
        for (const t of card.traits) {
          const byType = (counts[t.trait_type] ??= {});
          byType[t.value] = (byType[t.value] ?? 0) + 1;
        }
      }
    }
    return { n: c.minted, counts };
  },

  tokenArt: tokenURI,
  tokenTraits: (cid, tid) =>
    json(core, `TokenTraits(${gnoString(cid)}, ${gnoString(tid)})`, TraitSchema.array()),
  tokenState: (cid, tid) => json(core, `TokenState(${gnoString(cid)}, ${gnoString(tid)})`, TokenStateSchema),
  async tokenSeed(cid, tid, opts) {
    return expectString(await qeval(core, `TokenSeed(${gnoString(cid)}, ${gnoString(tid)})`, opts));
  },
  async balanceOf(cid, owner) {
    const [value, err] = parseQEval(await qeval(core, `BalanceOf(${gnoString(cid)}, ${gnoAddress(owner)})`));
    if (err && err.value !== null) throw new NotFoundError("This collection does not exist.");
    if (!value || typeof value.value !== "number") throw new RealmError("unknown", "unexpected balance");
    return value.value;
  },
  async ownerOf(cid, tid) {
    const [value, err] = parseQEval(await qeval(core, `OwnerOf(${gnoString(cid)}, ${gnoString(tid)})`));
    if (err && err.value !== null) throw new NotFoundError("This token does not exist.");
    if (!value || typeof value.value !== "string") throw new RealmError("unknown", "unexpected owner");
    return value.value;
  },

  /** `market.ListingOf` returns the live listing as JSON, or "null". */
  async tokenListing(cid, tid) {
    const s = expectString(await qeval(market, `ListingOf(${gnoString(cid)}, ${gnoString(tid)})`));
    if (s === "" || s === "null") return null;
    return ListingSchema.parse(JSON.parse(s));
  },

  history: (cid, tid, since) => tokenHistory(cid, tid, since),

  provenance: (cid, opts) => json(core, `Provenance(${gnoString(cid)})`, ProvenanceSchema, opts),

  async renderWith(engineID, params, seed, opts) {
    const out = expectString(
      await qeval(core, `RenderWith(${gnoString(engineID)}, ${gnoString(params)}, ${gnoString(seed)})`, opts),
    );
    return out.startsWith("data:") ? (decodeSvgDataUri(out) ?? "") : out;
  },

  engines: (offset, limit) => json(core, `Engines(${gnoInt(offset)}, ${page(limit)})`, EngineListSchema),
  engine: (id) => json(core, `Engine(${gnoString(id)})`, EngineSchema),
  async engineFiles(pkgPath) {
    return (await qfile(pkgPath)).split("\n").filter((f) => f.endsWith(".gno") || f.endsWith(".toml"));
  },
  engineFile: (pkgPath, file) => qfile(`${pkgPath}/${file}`),
  studioTraits: (engineID, params, from, n) =>
    json(
      reader,
      `StudioTraits(${gnoString(engineID)}, ${gnoString(params)}, ${gnoInt(from)}, ${gnoInt(Math.min(200, n))})`,
      TraitDistributionSchema,
    ),

  phases: (cid) => json(mint, `Phases(${gnoString(cid)})`, PhaseListSchema),
  async price(cid, height) {
    return expectNumber(await qeval(mint, `Price(${gnoString(cid)}, ${gnoInt(height)})`));
  },
  eligible: (cid, addr, proof) =>
    json(mint, `Eligible(${gnoString(cid)}, ${gnoAddress(addr)}, ${gnoString(proof)})`, EligibilitySchema),
  async balance(addr) {
    const acc = await accountOnChain(addr, 4_000);
    return acc ? (acc.exists ? acc.balanceUgnot : 0n) : null;
  },
  async mintedBy(cid, addr) {
    return expectNumber(await qeval(core, `MintedBy(${gnoString(cid)}, ${gnoAddress(addr)})`));
  },
  async floor(cid) {
    const f = expectNumber(await qeval(market, `Floor(${gnoString(cid)})`));
    return f > 0 ? f : null;
  },

  /** `core.Token(cid).GetApproved(tid)`: ("" address) plus an error when nobody is approved. */
  async approvedFor(cid, tid) {
    const [value] = parseQEval(await qeval(core, `Token(${gnoString(cid)}).GetApproved(${gnoString(tid)})`));
    return value && typeof value.value === "string" && value.value !== "" ? value.value : null;
  },
  async approvedForAll(cid, owner, operator) {
    const [value] = parseQEval(
      await qeval(core, `Token(${gnoString(cid)}).IsApprovedForAll(${gnoAddress(owner)}, ${gnoAddress(operator)})`),
    );
    return value?.value === true;
  },
  async paused(scope) {
    const [value] = parseQEval(await qeval(core, `Paused(${gnoString(scope)})`));
    return value?.value === true;
  },

  uploadStatus: (cid) => json(uploadRealm("upload"), `Status(${gnoString(cid)})`, UploadStatusSchema),
  setComposition: (cid) => json(uploadRealm("upload"), `SetComposition(${gnoString(cid)})`, SetCompositionSchema),
  uploadStore: (id) => json(uploadRealm("assets"), `Store(${gnoString(id)})`, UploadStoreSchema),
  storeArtworks: (id, offset, limit, opts) =>
    json(
      uploadRealm("assets"),
      `Artworks(${gnoString(id)}, ${gnoInt(offset)}, ${gnoInt(Math.min(UPLOAD_PAGE.artworks, Math.max(1, limit)))})`,
      ArtworkListSchema,
      opts,
    ),
  tokenArtwork: (cid, tid, opts) =>
    json(uploadRealm("upload"), `TokenArtwork(${gnoString(cid)}, ${gnoString(tid)})`, TokenArtworkSchema, opts),
  fetchMedia: (spec, opts) =>
    fetchVerified(spec, { gateways: chain.ipfsGateways, cache: true, signal: opts?.signal, priority: opts?.priority }),
  mediaGateways: () => chain.ipfsGateways.map(gatewayHost),

  ...coreReads,

  prepare: (plan) => prepareTx(plan),
  send: sendPrepared,
  confirm: (hash, windowMs) => confirm(hash, windowMs),
};
