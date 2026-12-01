import { MOCK_MODE } from "@/config/chain";
import { liveRealms } from "./realms.live";
import { mockRealms } from "./mock/realms.mock";
import type { MediaResult, MediaSpec } from "./ipfs";
import type { QueryOptions } from "./rpc";
import type {
  Artwork,
  Card,
  Collection,
  Eligibility,
  Engine,
  EnginePolicy,
  Fees,
  HistoryEvent,
  Licence,
  Listing,
  Phase,
  Provenance,
  ReservedFingerprint,
  Reservation,
  TokenMediaInfo,
  TokenState,
  Trait,
  TraitDistribution,
  SetComposition,
  TokenArtwork,
  UploadStatus,
  UploadStore,
} from "./schemas";
import type { PreparedTx, TxOutcome, TxPlan, TxStage } from "./tx";

/**
 * Every realm call goes through this interface. The live adapter maps it
 * to qeval/qrender against the paths in the chain config; the mock adapter
 * (NEXT_PUBLIC_MOCK=1) serves realistic placeholder data so every screen
 * renders before the realms are deployed.
 */
export interface RealmsApi {
  readonly mode: "live" | "mock";

  height(): Promise<number>;
  fees(): Promise<Fees>;
  username(addr: string): Promise<string | null>;

  collections(offset: number, limit: number): Promise<Collection[]>;
  collection(cid: string): Promise<Collection>;
  /** `core.CollectionsByCreator(addr, offset, limit)`, oldest first. */
  collectionsByCreator(addr: string, offset: number, limit: number): Promise<Collection[]>;
  cards(cid: string, offset: number, limit: number): Promise<Card[]>;
  /** Trait value counts over every minted token (drives rarity %). */
  traitCounts(cid: string): Promise<TraitDistribution>;

  /** Artwork as returned by the chain: a data:image/svg+xml;base64 URI. */
  tokenArt(cid: string, tid: string, opts?: QueryOptions): Promise<string>;
  tokenTraits(cid: string, tid: string): Promise<Trait[]>;
  tokenState(cid: string, tid: string): Promise<TokenState>;
  tokenSeed(cid: string, tid: string, opts?: QueryOptions): Promise<string>;
  ownerOf(cid: string, tid: string): Promise<string>;
  /** `core.BalanceOf(cid, owner)`: how many of the collection's tokens `owner` holds. */
  balanceOf(cid: string, owner: string): Promise<number>;
  tokenListing(cid: string, tid: string): Promise<Listing | null>;
  history(cid: string, tid: string, sinceHeight: number): Promise<HistoryEvent[]>;

  provenance(cid: string, opts?: QueryOptions): Promise<Provenance>;
  /** `core.RenderWith`: runs a registered engine on the node; returns SVG text. */
  renderWith(engineID: string, params: string, seed: string, opts?: QueryOptions): Promise<string>;

  engines(offset: number, limit: number): Promise<Engine[]>;
  engine(id: string): Promise<Engine>;
  engineFiles(pkgPath: string): Promise<string[]>;
  engineFile(pkgPath: string, file: string): Promise<string>;
  studioTraits(engineID: string, params: string, from: number, n: number): Promise<TraitDistribution>;

  phases(cid: string): Promise<Phase[]>;
  price(cid: string, height: number): Promise<number>;
  eligible(cid: string, addr: string, proof: string): Promise<Eligibility>;
  mintedBy(cid: string, addr: string): Promise<number>;
  /** Spendable ugnot of an account (`auth/accounts`); 0n for an account the chain has never seen; null when the read failed. */
  balance(addr: string): Promise<bigint | null>;
  floor(cid: string): Promise<number | null>;

  /** core: the address approved for a token, or null. */
  approvedFor(cid: string, tid: string): Promise<string | null>;
  /** core: whether `operator` may move every token of `owner` in the collection. */
  approvedForAll(cid: string, owner: string, operator: string): Promise<boolean>;
  /** core.Paused(scope), e.g. "trade". */
  paused(scope: string): Promise<boolean>;

  // --- uploaded collections (docs/uploaded-collections.md §5) -------------
  // Only called for collections whose engine is the configured upload
  // engine (upload.isUploadEngine); they throw NotFoundError when the chain
  // profile has no upload realms.

  /** `upload.Status(cid)`: binding, readiness and storage badge. */
  uploadStatus(cid: string): Promise<UploadStatus>;
  /** `upload.SetComposition(cid)`: slots per tier / trait value of the sealed set. */
  setComposition(cid: string): Promise<SetComposition>;
  /** `assets.Store(storeID)`. */
  uploadStore(storeID: string): Promise<UploadStore>;
  /** `assets.Artworks(storeID, offset, limit)` (limit ≤ 50). */
  storeArtworks(storeID: string, offset: number, limit: number, opts?: QueryOptions): Promise<Artwork[]>;
  /** `upload.TokenArtwork(cid, tid)`: {revealed:false} before Final. */
  tokenArtwork(cid: string, tid: string, opts?: QueryOptions): Promise<TokenArtwork>;
  /**
   * Data URI of an on-chain uploaded artwork, "" for IPFS or before Final.
   * sinopia3: `upload.TokenImage(cid, tid)`; sinopia4: `core.TokenURI` (the
   * media file in core, M-3/M-30). Callers verify it against the record's sha256.
   */
  tokenImage(cid: string, tid: string): Promise<string>;
  /** Gateway fetch + sha256/header verification (chain/ipfs.ts); the mock serves its own gateways. */
  fetchMedia(spec: MediaSpec, opts?: { signal?: AbortSignal; priority?: number }): Promise<MediaResult>;
  /** Hosts fetchMedia tries, in order (for the "verified via …" line). */
  mediaGateways(): string[];

  // --- core generation (chain/coreApi.ts). sinopia4 reads (wp-c-api.md);
  // on a sinopia3 profile they answer "not available" without a chain read
  // (null / [] / the closest sinopia3 read), so screens degrade, never break.

  /** `core.Version()` ("sinopia-core/4"); "" on sinopia3 (no such read). */
  coreVersion(): Promise<string>;
  /** `core.TokenMediaInfo`: what TokenURI returns, without the payload; null on sinopia3. */
  tokenMediaInfo(cid: string, tid: string): Promise<TokenMediaInfo | null>;
  /** `core.TokenCard`: the checked SVG card (= TokenURI for svg engines); sinopia3: TokenURI. */
  tokenCard(cid: string, tid: string, opts?: QueryOptions): Promise<string>;
  /** `core.CollectionsByEngine`; null on sinopia3 (no per-engine index). */
  collectionsByEngine(engineID: string, offset: number, limit: number): Promise<Collection[] | null>;
  /** `core.ReservedFingerprints()` (in-source table, I-14); [] on sinopia3. */
  reservedFingerprints(): Promise<ReservedFingerprint[]>;
  /** `core.Reservation(author, commit)`; null when none and on sinopia3. */
  reservation(author: string, commitHex: string): Promise<Reservation>;

  // Engine access policy (sinopia4, I-19; docs/mainnet/engine-access-policy.md).
  /** `core.EnginePolicy(id)`; null on sinopia3 (no policy there: anyone creates). */
  enginePolicy(id: string): Promise<EnginePolicy | null>;
  /** `core.Licence(id, holder)`; null when none and on sinopia3. */
  licence(id: string, holder: string): Promise<Licence | null>;
  /** `core.Licences(id, offset, limit)` (page ≤ 50, holder-address order); [] on sinopia3. */
  licences(id: string, offset: number, limit: number): Promise<Licence[]>;
  /** `core.ParamsTaken(id, params)`: cid of the first collection with exactly this pair, or ""; "" on sinopia3. */
  paramsTaken(id: string, params: string): Promise<string>;
  /**
   * `core.CreateRefusal(id, creator, params)`: core's refusal text for the
   * engine gates of CreateCollection, "" = allowed; null on sinopia3 (not judged).
   */
  createRefusal(id: string, creator: string, params: string): Promise<string | null>;

  /** Validates, prices and summarizes a plan; nothing is signed. */
  prepare(plan: TxPlan): Promise<PreparedTx>;
  /** Looks a submitted hash up again (never re-signs); the mock resolves its own simulated hashes. */
  confirm(hash: string, windowMs?: number): Promise<TxOutcome>;
  /** Asks the wallet to sign the reviewed transaction and confirms it. */
  send(prepared: PreparedTx, onStage?: (s: TxStage, hash?: string) => void): Promise<TxOutcome>;
}

export const realms: RealmsApi = MOCK_MODE ? mockRealms : liveRealms;

// Message builders live in ./msgs (allowlisted, validated); re-exported for existing imports.
export { buyMsg, cancelListingMsg, listMsgs, mintMsg, updatePriceMsg } from "./msgs";
