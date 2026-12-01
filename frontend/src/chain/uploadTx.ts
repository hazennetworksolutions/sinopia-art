import { chain, parseGasPrice } from "@/config/chain";
import { MAX_UNIT_PRICE_UGNOT, mulDivCeil } from "./amounts";
import { classifyRefusal, refusalMessage } from "./access";
import { hasCore4Reads } from "./coreApi";
import { NotFoundError, PreflightError } from "./errors";
import { shortAddress } from "./format";
import { expectNumber, expectString, gnoString } from "./gnoValue";
import { assertAllowed, buildCall, MsgValidationError, type CheckedMsg, type MsgCall } from "./msgs";
import { commitOf, sha256Hex } from "./provenance";
import { realms } from "./realms";
import { qeval, withRetry, type GasPrice } from "./rpc";
import type { Collection, Fees, Phase } from "./schemas";
import { prepareTx, type PreparedTx, type TxPlan } from "./tx";
import { UPLOAD_PAGE } from "./upload";
import {
  appendGas,
  AVL_KEY_BYTES,
  batchBytes,
  BIND_BYTES,
  byteLen,
  bytesToBase64,
  checkLine,
  checkName,
  checkPlain,
  checkText,
  CORE,
  CREATE_DEPOSIT,
  addArtworksGas,
  CORE4_ONLY_CREATOR_FUNCS,
  CREATOR_SPECS,
  creatorRealms,
  GAS,
  isCommit,
  isEnginePath,
  isGenerativeParams,
  isSecret,
  isSymbol,
  LAUNCH_DEPOSIT,
  LIMITS,
  lineOf,
  MIN_START_LEAD_BLOCKS,
  newStoreBytes,
  PACK,
  PHASE_DEPOSIT,
  SET_RE,
  ugnotOf,
  uniqueIgnoringCase,
  uploadEngineId,
  type ArtworkLine,
  type MimeKey,
  type StorageKind,
} from "./uploadRules";

/**
 * Creator-side writes for uploaded collections (docs/uploaded-collections.md
 * §0a, §5, §6, §11, §12.5): message builders, transaction planners with
 * plain-language pre-flight checks, upload batching and resume from chain
 * state, and the cost model shown before the first signature.
 *
 * Rules (limits, grammar, gas/deposit model, the creator allowlist entries)
 * live in ./uploadRules and are re-exported here; the allowlist itself is the
 * single SPECS table of ./msgs, so every creator message goes through the
 * same `assertAllowed` → `tx.prepareTx` → review panel → `tx.sendPrepared`
 * path as a mint or a buy. Chain reads go through ./realms (F1's schemas,
 * locked against the realm JSON by uploadContract.test.ts).
 */

export * from "./uploadRules";

/** The creator allowlist entries with their rules (the creator part of msgs.ts SPECS). */
export function creatorAllowlist(): { pkgPath: string; func: string; args: number; rule: string }[] {
  const r = creatorRealms();
  return CREATOR_SPECS.filter((s) => hasCore4Reads() || !CORE4_ONLY_CREATOR_FUNCS.has(s.func)).map((s) => ({
    pkgPath: r[s.realm],
    func: s.func,
    args: s.args.length,
    rule: s.doc,
  }));
}

/**
 * msgs.ts `assertAllowed` for creator plans (kept for callers and tests that
 * used the wizard's own check; there is only one allowlist now).
 */
export function assertCreatorAllowed(messages: MsgCall[], caller: string): Promise<CheckedMsg[]> {
  if (messages.length > PACK.maxMsgsPerTx) return Promise.reject(new MsgValidationError("too many messages in one transaction"));
  return assertAllowed(messages, caller);
}

// ---------------------------------------------------------------------------
// Builders. Inputs are validated with the allowlist checks, so a builder can
// never produce a message `assertAllowed` would refuse.

const build = (caller: string, realm: "assets" | "upload" | "mint" | "core", func: string, args: string[], send = 0n): MsgCall =>
  buildCall(caller, realm, func, args, send);

const int = (n: number, what: string) => {
  if (!Number.isSafeInteger(n) || n < 0) throw new MsgValidationError(`${what} must be a whole number`);
  return String(n);
};

export const newStoreMsg = (caller: string, label: string, traitTypes: string[], tiers: string[]) =>
  build(caller, "assets", "NewStore", [label, traitTypes.join("|"), tiers.join("|")]);

export function addArtworksMsg(caller: string, storeId: string, lines: ArtworkLine[]): MsgCall {
  if (lines.length < 1 || lines.length > LIMITS.maxBatch) throw new MsgValidationError(`a batch holds 1..${LIMITS.maxBatch} artworks`);
  // Check the structured record first: a '|' inside a title would otherwise shift the fields of a still-parsable line.
  lines.forEach((l, i) => {
    const e = checkLine(l);
    if (e) throw new MsgValidationError(`AddArtworks: record ${i + 1}: ${e}`);
  });
  return build(caller, "assets", "AddArtworks", [storeId, lines.map(lineOf).join("\n")]);
}

export function appendBytesMsg(caller: string, storeId: string, idx: number, offset: number, chunk: Uint8Array): MsgCall {
  if (chunk.length < 1 || chunk.length > LIMITS.maxChunk) throw new MsgValidationError(`a chunk holds 1..${LIMITS.maxChunk} bytes`);
  return build(caller, "assets", "AppendBytes", [storeId, int(idx, "index"), int(offset, "offset"), bytesToBase64(chunk)]);
}

export const truncateMsg = (caller: string, storeId: string, keep: number) => build(caller, "assets", "Truncate", [storeId, int(keep, "keep")]);
export const sealMsg = (caller: string, storeId: string) => build(caller, "assets", "Seal", [storeId]);

export interface CreateSpec {
  name: string;
  symbol: string;
  description: string;
  storeId: string;
  maxSupply: number;
  royaltyBps: number;
  expectedCid: string;
  createFeeUgnot: bigint;
  /** Non-transferable (soulbound, core I-20): mint.CreateSoulbound, royalty 0; sinopia4 only. */
  soulbound?: boolean;
}

/** mint.Create / CreateSoulbound for any engine: the upload adapter ("store:<id>") or a generative engine (its params). */
export interface EngineCreateSpec extends Omit<CreateSpec, "storeId"> {
  engineID: string;
  params: string;
}

export const engineCreateMsg = (caller: string, s: EngineCreateSpec) =>
  build(
    caller,
    "mint",
    s.soulbound ? "CreateSoulbound" : "Create",
    [s.name, s.symbol, s.description, s.engineID, s.params, int(s.maxSupply, "max supply"), int(s.royaltyBps, "royalty"), "", "", s.expectedCid],
    s.createFeeUgnot,
  );

export const createMsg = (caller: string, s: CreateSpec) => {
  const { storeId, ...rest } = s;
  return engineCreateMsg(caller, { ...rest, engineID: uploadEngineId(), params: `store:${storeId}` });
};

export const bindMsg = (caller: string, cid: string) => build(caller, "upload", "Bind", [cid]);
export const unbindMsg = (caller: string, cid: string) => build(caller, "upload", "Unbind", [cid]);
export const settleMsg = (caller: string, cid: string) => build(caller, "upload", "Settle", [cid]);
export const finalizeMsg = (caller: string, cid: string) => build(caller, "core", "Finalize", [cid]);
export const revealCreatorSecretMsg = (caller: string, cid: string, secret: string) => build(caller, "core", "RevealCreatorSecret", [cid, secret]);
export const reserveMsg = (caller: string, cid: string, count: number) => build(caller, "mint", "Reserve", [cid, int(count, "count")]);

export interface PhaseSpec {
  kind: "public" | "allow";
  set: string;
  startHeight: number;
  endHeight: number;
  startPrice: bigint;
  floorPrice: bigint;
  stepBlocks: number;
  stepAmount: bigint;
  walletCap: number;
}

export const addPhaseMsg = (caller: string, cid: string, p: PhaseSpec) =>
  build(caller, "mint", "AddPhase", [
    cid,
    p.kind,
    p.set,
    int(p.startHeight, "start height"),
    int(p.endHeight, "end height"),
    p.startPrice.toString(),
    p.floorPrice.toString(),
    int(p.stepBlocks, "step blocks"),
    p.stepAmount.toString(),
    int(p.walletCap, "wallet cap"),
  ]);

/** mint.Launch in reveal mode; sinopia4's mint takes a trailing mode ("" = reveal, the only mode the wizard offers). */
export const launchMsg = (caller: string, cid: string, creatorCommit: string, revealWindow: number, useBeacon: boolean) =>
  build(caller, "mint", "Launch", [
    cid,
    creatorCommit,
    int(revealWindow, "reveal window"),
    String(useBeacon),
    "",
    ...(chain.coreApi >= 4 ? [""] : []),
  ]);


// ---------------------------------------------------------------------------
// Prepare: the shared pipeline (tx.prepareTx). Titles and shortened
// arguments (chunk size + sha256, never a whole chunk) come from summary.ts.

export interface CreatorContext {
  collectionName?: string;
  storeLabel?: string;
}

/** tx.prepareTx with the creator's labels in the summary context. */
export async function prepareCreatorTx(plan: TxPlan & { creator?: CreatorContext }, opts: { offline?: boolean } = {}): Promise<PreparedTx> {
  const { creator, ...rest } = plan;
  return prepareTx({ ...rest, context: { ...rest.context, ...creator } }, opts);
}

// ---------------------------------------------------------------------------
// Chain reads the planners depend on, backed by ./realms (one parser per
// realm shape: chain/schemas.ts). The chain, not the browser, is the source
// of truth for resume: `Artworks.have` per record, `Store.nextUpload`.

export interface StoreView {
  id: string;
  owner: string;
  label: string;
  sealed: boolean;
  artworks: number;
  slots: number;
  onchainN: number;
  ipfsN: number;
  onchainBytes: number;
  /** On-chain bytes stored so far (assets.Store `received`). */
  received: number;
  /** Index AppendBytes expects next, -1 when every on-chain artwork is complete. */
  nextUpload: number;
  traitTypes: string[];
  tiers: string[];
  /**
   * Collection the store is bound to, "" if none or unknown: assets/v1 does
   * not report bindings (the adapter refuses a bound store at Create/Bind,
   * so the wallet's simulation fails first). The mock chain fills it.
   */
  boundTo: string;
}

export interface ArtworkView {
  index: number;
  kind: StorageKind;
  mime: MimeKey;
  size: number;
  have: number;
  editions: number;
  sha256: string;
  cid: string;
  title: string;
  tier: string;
  complete: boolean;
}

export interface UploadStatus {
  cid: string;
  upload: boolean;
  store: string;
  bound: boolean;
  ready: boolean;
  reason: string;
  badge: string;
  settled: boolean;
}

export interface ProvenanceView {
  creatorCommit: string;
  beaconCommit: string;
  creatorRevealed: boolean;
  beaconRevealed: boolean;
}

export interface CreatorReads {
  readonly mode: "live" | "mock";
  height(): Promise<number>;
  fees(): Promise<Fees>;
  store(id: string): Promise<StoreView | null>;
  artworks(storeId: string, offset: number, limit: number): Promise<ArtworkView[]>;
  collectionCount(): Promise<number>;
  collection(cid: string): Promise<Collection | null>;
  /** The creator's collections (at most 50, oldest first). */
  collectionsBy(creator: string): Promise<Collection[]>;
  status(cid: string): Promise<UploadStatus>;
  phases(cid: string): Promise<Phase[]>;
  beacon(): Promise<string>;
  provenance(cid: string): Promise<ProvenanceView>;
  /** safe.Commit evaluated on chain for a throw-away probe (formula self-check, as scripts/showcase-onyx.sh); null = not available. */
  commitOnChain(cid: string, probe: string): Promise<string | null>;
  /**
   * `core.CreateRefusal(engine, creator, params)` (sinopia4 engine access
   * policy, I-19): "" = the engine gates allow it, else core's text; null on
   * sinopia3 (not judged there).
   */
  createRefusal(engineID: string, creator: string, params: string): Promise<string | null>;
}

const read = <T>(f: () => Promise<T>) => withRetry(f, 3, 300);

const MIME_KEY: Record<string, MimeKey> = { "image/svg+xml": "svg", "image/png": "png", "image/webp": "webp", "image/jpeg": "jpeg" };

async function orNull<T>(f: () => Promise<T>): Promise<T | null> {
  try {
    return await f();
  } catch (err) {
    if (err instanceof NotFoundError) return null;
    throw err;
  }
}

export const liveCreatorReads: CreatorReads = {
  mode: "live",
  height: () => realms.height(),
  fees: () => realms.fees(),
  async store(id) {
    const s = await orNull(() => realms.uploadStore(id));
    if (!s) return null;
    return {
      id: s.id, owner: s.owner, label: s.label, sealed: s.sealed, artworks: s.artworks, slots: s.slots,
      onchainN: s.onchainN, ipfsN: s.ipfsN, onchainBytes: s.onchainBytes, received: s.received, nextUpload: s.nextUpload,
      traitTypes: s.traitTypes, tiers: s.tiers, boundTo: "",
    };
  },
  async artworks(storeId, offset, limit) {
    const list = await realms.storeArtworks(storeId, offset, Math.min(UPLOAD_PAGE.artworks, limit));
    return list.map((a) => ({
      index: a.index, kind: a.kind, mime: MIME_KEY[a.mime]!, size: a.size, have: a.have, editions: a.editions,
      sha256: a.sha256, cid: a.cid, title: a.title, tier: a.tier, complete: a.complete,
    }));
  },
  collectionCount: async () => expectNumber(await qeval(creatorRealms().core, "CollectionCount()")),
  collection: (cid) => orNull(() => realms.collection(cid)),
  collectionsBy: (creator) => realms.collectionsByCreator(creator, 0, 50),
  async status(cid) {
    const s = await orNull(() => realms.uploadStatus(cid));
    if (!s) return { cid, upload: false, store: "", bound: false, ready: false, reason: "not-upload", badge: "", settled: false };
    return { cid: s.cid || cid, upload: s.upload, store: s.store, bound: s.bound, ready: s.ready, reason: s.reason, badge: s.badge, settled: s.settled };
  },
  phases: (cid) => realms.phases(cid),
  beacon: async () => expectString(await qeval(creatorRealms().core, "Beacon().String()")),
  async provenance(cid) {
    const p = await realms.provenance(cid);
    return { creatorCommit: p.creatorCommit, beaconCommit: p.beaconCommit ?? "", creatorRevealed: p.creatorSecret !== null, beaconRevealed: p.beaconSecret !== null };
  },
  async commitOnChain(cid, probe) {
    try {
      const out = expectString(await qeval(creatorRealms().safe, `Commit(${gnoString(chain.chainId)}, ${gnoString(cid)}, "creator", ${gnoString(probe)})`));
      return /^[0-9a-f]{64}$/.test(out) ? out : null;
    } catch {
      return null;
    }
  },
  createRefusal: (engineID, creator, params) => realms.createRefusal(engineID, creator, params),
};

/** Reads every artwork record of a store (pages of 20, the realm's limit since upload review M1). */
export async function allArtworks(reads: CreatorReads, storeId: string, n: number): Promise<ArtworkView[]> {
  const out: ArtworkView[] = [];
  const per = UPLOAD_PAGE.artworks;
  for (let off = 0; off < n; off += per) out.push(...(await read(() => reads.artworks(storeId, off, per))));
  return out;
}

// ---------------------------------------------------------------------------
// Upload batching (resumable from chain state: Artworks / Have).

export interface LocalArtwork {
  line: ArtworkLine;
  /** File bytes (on-chain artworks need them to upload; all need them for hashing). */
  bytes: Uint8Array;
}

export interface AppendOp {
  idx: number;
  offset: number;
  length: number;
  svg: boolean;
}

/** AppendBytes calls still needed, in order (lowest incomplete artwork first, from `have`). */
export function appendOps(items: { idx: number; size: number; have: number; svg: boolean }[]): AppendOp[] {
  const ops: AppendOp[] = [];
  for (const it of [...items].sort((a, b) => a.idx - b.idx)) {
    for (let off = it.have; off < it.size; off += LIMITS.maxChunk) {
      ops.push({ idx: it.idx, offset: off, length: Math.min(LIMITS.maxChunk, it.size - off), svg: it.svg });
    }
  }
  return ops;
}

/** Greedy packing of ops into transactions under the message, byte and gas budgets. */
export function packOps<T>(ops: T[], cost: (op: T) => { bytes: number; gas: number }): T[][] {
  const txs: T[][] = [];
  let cur: T[] = [];
  let bytes = 0;
  let gas = 0;
  for (const op of ops) {
    const c = cost(op);
    if (cur.length > 0 && (cur.length >= PACK.maxMsgsPerTx || bytes + c.bytes > PACK.txRawBudget || gas + c.gas > PACK.txGasBudget)) {
      txs.push(cur);
      cur = [];
      bytes = 0;
      gas = 0;
    }
    cur.push(op);
    bytes += c.bytes;
    gas += c.gas;
  }
  if (cur.length) txs.push(cur);
  return txs;
}

const appendCost = (op: AppendOp) => ({ bytes: op.length, gas: appendGas(op.length, op.svg && op.offset === 0) });

/** AddArtworks batches: ≤ 100 lines each, packed ≤ 4 per tx and under the byte budget. */
export function batchTxs(lines: ArtworkLine[]): ArtworkLine[][][] {
  // batches of ≤ 100 lines whose content-based gas estimate stays ≤ PACK.batchGasBudget (upload review L1)
  const batches: ArtworkLine[][] = [];
  let cur: ArtworkLine[] = [];
  for (const l of lines) {
    const next = [...cur, l];
    if (cur.length > 0 && (next.length > LIMITS.maxBatch || addArtworksGas(next.map(lineOf).join("\n")) > PACK.batchGasBudget)) {
      batches.push(cur);
      cur = [l];
    } else {
      cur = next;
    }
  }
  if (cur.length) batches.push(cur);
  return packOps(batches, (b) => {
    const text = b.map(lineOf).join("\n");
    return { bytes: byteLen(text), gas: addArtworksGas(text) };
  });
}

export class UploadMismatchError extends PreflightError {
  override name = "UploadMismatchError";
  constructor(
    message: string,
    /** Truncate the store to this many artworks to continue with the local files. */
    readonly keep: number,
  ) {
    super(message);
  }
}

/** Compares the chain's records with the local files, in order. Throws UploadMismatchError at the first difference. */
export function reconcile(local: ArtworkLine[], onChain: ArtworkView[]): void {
  if (onChain.length > local.length) {
    throw new UploadMismatchError(
      `The store already declares ${onChain.length} artworks but you have ${local.length} files here. Add the missing files, or drop the extra records with Truncate.`,
      local.length,
    );
  }
  onChain.forEach((c, i) => {
    const l = local[i]!;
    const same =
      c.sha256 === l.sha256 && c.kind === l.kind && c.mime === l.mime && c.size === l.size && c.editions === l.editions && c.tier === l.tier && c.title === l.title && (c.kind === "chain" || c.cid === l.cid);
    if (!same) {
      throw new UploadMismatchError(
        `Artwork #${i + 1} on chain (${c.title || c.sha256.slice(0, 12)}…) differs from your file #${i + 1} (${l.title || l.sha256.slice(0, 12)}…). Reorder the files to match, or truncate the draft store to ${i} artworks and continue from there.`,
        i,
      );
    }
  });
}

export interface UploadProgress {
  declared: number;
  total: number;
  bytesStored: number;
  bytesTotal: number;
  /** Remaining transactions (signatures) for declaring and storing bytes. */
  txsLeft: number;
  done: boolean;
}

export function progressOf(local: ArtworkLine[], onChain: ArtworkView[]): UploadProgress {
  const chainLocal = local.map((l, i) => ({ l, i })).filter((x) => x.l.kind === "chain");
  const bytesTotal = chainLocal.reduce((s, x) => s + x.l.size, 0);
  const haveOf = (i: number) => (i < onChain.length ? Math.min(onChain[i]!.have, onChain[i]!.size) : 0);
  const bytesStored = chainLocal.reduce((s, x) => s + haveOf(x.i), 0);
  const addTxs = batchTxs(local.slice(onChain.length)).length;
  const ops = appendOps(chainLocal.map((x) => ({ idx: x.i, size: x.l.size, have: haveOf(x.i), svg: x.l.mime === "svg" })));
  const appendTxs = packOps(ops, appendCost).length;
  return { declared: onChain.length, total: local.length, bytesStored, bytesTotal, txsLeft: addTxs + appendTxs, done: addTxs + appendTxs === 0 };
}

async function ownStore(reads: CreatorReads, caller: string, storeId: string): Promise<StoreView> {
  const s = await read(() => reads.store(storeId));
  if (!s) throw new PreflightError(`Store #${storeId} does not exist on ${chain.label}.`);
  if (s.owner !== caller) throw new PreflightError(`Store #${storeId} belongs to ${shortAddress(s.owner)}, not to the connected wallet ${shortAddress(caller)}.`);
  return s;
}

export interface StoreSpec {
  label: string;
  traitTypes: string[];
  tiers: string[];
}

export function checkStoreSpec(s: StoreSpec): string | null {
  if (s.label.trim() === "") return "Give the artwork set a name.";
  const l = checkText(s.label, LIMITS.maxLabelLen) ?? checkPlain(s.label);
  if (l) return `Name: ${l}.`;
  if (/[|]/.test(s.label)) return 'The name must not contain "|".';
  if (s.traitTypes.length > LIMITS.maxTraitTypes) return `At most ${LIMITS.maxTraitTypes} trait types.`;
  if (s.tiers.length > LIMITS.maxTiers) return `At most ${LIMITS.maxTiers} tiers.`;
  for (const t of s.traitTypes) {
    const e = checkName(t, LIMITS.maxTraitTypeLen, "Trait type", { reserved: true });
    if (e) return `${e}.`;
  }
  for (const t of s.tiers) {
    const e = checkName(t, LIMITS.maxTierLen, "Tier");
    if (e) return `${e}.`;
  }
  if (!uniqueIgnoringCase(s.traitTypes)) return "Trait types must be unique (ignoring upper/lower case).";
  if (!uniqueIgnoringCase(s.tiers)) return "Tiers must be unique (ignoring upper/lower case).";
  return null;
}

/** Checks the whole local set before anything is signed: per record, dictionary sizes, totals and duplicates. */
export function checkArtworkSet(lines: ArtworkLine[], spec: StoreSpec): string | null {
  if (lines.length === 0) return "Add at least one artwork.";
  if (lines.length > LIMITS.maxArtworks) return `At most ${LIMITS.maxArtworks.toLocaleString("en-US")} artworks per store.`;
  const ctx = { traitTypes: spec.traitTypes, tiers: spec.tiers };
  const seen = new Map<string, number>();
  for (const [i, l] of lines.entries()) {
    const e = checkLine(l, ctx);
    if (e) return `Artwork #${i + 1}: ${e}.`;
    const prev = seen.get(l.sha256);
    if (prev !== undefined) return `Artworks #${prev + 1} and #${i + 1} are the same file. Use editions instead of duplicates.`;
    seen.set(l.sha256, i);
  }
  let distinct = 0;
  for (const [k, type] of spec.traitTypes.entries()) {
    const values = new Set(lines.map((l) => l.values[k]).filter((v): v is string => Boolean(v)));
    if (values.size > LIMITS.maxDictValues) return `Trait “${type}” has ${values.size} distinct values; at most ${LIMITS.maxDictValues}.`;
    distinct += values.size;
  }
  // assets.MaxStoreValues: keeps the drop table and every page readable under the query gas cap (upload review M1)
  if (distinct > LIMITS.maxStoreValues) return `The set has ${distinct} distinct trait values in total; at most ${LIMITS.maxStoreValues} over all trait types.`;
  const slots = lines.reduce((s, l) => s + l.editions, 0);
  if (slots > LIMITS.maxSlots) return `The set has ${slots.toLocaleString("en-US")} tokens (editions summed); at most ${LIMITS.maxSlots.toLocaleString("en-US")}.`;
  const onchain = lines.filter((l) => l.kind === "chain").reduce((s, l) => s + l.size, 0);
  if (onchain > LIMITS.maxStoreOnchainBytes) return `On-chain files total ${(onchain / 1024 / 1024).toFixed(2)} MiB; a store holds at most 4 MiB on chain. Move some files to IPFS.`;
  return null;
}

export async function planNewStore(caller: string, spec: StoreSpec): Promise<TxPlan & { creator: CreatorContext }> {
  const e = checkStoreSpec(spec);
  if (e) throw new PreflightError(e);
  return {
    caller,
    messages: [newStoreMsg(caller, spec.label, spec.traitTypes, spec.tiers)],
    key: `upload:newstore:${caller}:${await sha256Hex(`${spec.label}|${spec.traitTypes.join("|")}|${spec.tiers.join("|")}`)}`,
    creator: { storeLabel: spec.label },
  };
}

/** Store metadata must equal the draft's (trait slots and tiers are positional on chain). */
export function checkStoreMatches(s: StoreView, spec: StoreSpec): string | null {
  if (s.sealed) return null;
  if (s.traitTypes.join("|") !== spec.traitTypes.join("|")) return `Store #${s.id} has trait types “${s.traitTypes.join(", ") || "none"}”, but your table has “${spec.traitTypes.join(", ") || "none"}”. Use the same columns in the same order, or start a new store.`;
  if (s.tiers.join("|") !== spec.tiers.join("|")) return `Store #${s.id} has tiers “${s.tiers.join(", ") || "none"}”, but your list is “${spec.tiers.join(", ") || "none"}”. Use the same tiers in the same order, or start a new store.`;
  return null;
}

export type NextUpload =
  | { kind: "tx"; plan: TxPlan & { creator: CreatorContext }; progress: UploadProgress; step: "declare" | "bytes" }
  | { kind: "done"; progress: UploadProgress; sealed: boolean };

/**
 * The next upload transaction, computed from what the chain already holds
 * (the browser is never the source of truth): declare missing records in
 * batches, then append missing bytes from each artwork's `have`. Refuses
 * when the chain's records differ from the local files.
 */
export async function planNextUpload(caller: string, reads: CreatorReads, storeId: string, local: LocalArtwork[], spec: StoreSpec): Promise<NextUpload> {
  const lines = local.map((l) => l.line);
  const setErr = checkArtworkSet(lines, spec);
  if (setErr) throw new PreflightError(setErr);
  const s = await ownStore(reads, caller, storeId);
  const mismatch = checkStoreMatches(s, spec);
  if (mismatch) throw new PreflightError(mismatch);
  const onChain = await allArtworks(reads, storeId, s.artworks);
  reconcile(lines, onChain);
  const progress = progressOf(lines, onChain);
  if (s.sealed) {
    if (onChain.length !== lines.length) throw new PreflightError(`Store #${storeId} is sealed with ${onChain.length} artworks; it can not take more.`);
    return { kind: "done", progress, sealed: true };
  }
  const ctx = { storeLabel: s.label };

  if (onChain.length < lines.length) {
    const tx = batchTxs(lines.slice(onChain.length))[0]!;
    const messages = tx.map((b) => addArtworksMsg(caller, storeId, b));
    return {
      kind: "tx",
      step: "declare",
      progress,
      plan: { caller, messages, key: `upload:add:${storeId}:${onChain.length}`, creator: ctx },
    };
  }

  const items = onChain.filter((a) => a.kind === "chain").map((a) => ({ idx: a.index, size: a.size, have: Math.min(a.have, a.size), svg: a.mime === "svg" }));
  const tx = packOps(appendOps(items), appendCost)[0];
  if (!tx) return { kind: "done", progress, sealed: false };
  const messages = tx.map((op) => {
    const bytes = local[op.idx]!.bytes;
    if (bytes.length !== local[op.idx]!.line.size) throw new PreflightError(`File #${op.idx + 1} changed since it was hashed. Add it again.`);
    return appendBytesMsg(caller, storeId, op.idx, op.offset, bytes.subarray(op.offset, op.offset + op.length));
  });
  return {
    kind: "tx",
    step: "bytes",
    progress,
    plan: { caller, messages, key: `upload:append:${storeId}:${tx[0]!.idx}:${tx[0]!.offset}`, creator: ctx },
  };
}

export async function planTruncate(caller: string, reads: CreatorReads, storeId: string, keep: number): Promise<TxPlan & { creator: CreatorContext }> {
  const s = await ownStore(reads, caller, storeId);
  if (s.sealed) throw new PreflightError(`Store #${storeId} is sealed; sealed stores can never change.`);
  if (!Number.isSafeInteger(keep) || keep < 0 || keep >= s.artworks) throw new PreflightError(`Store #${storeId} has ${s.artworks} artworks; keep must be 0..${Math.max(0, s.artworks - 1)}.`);
  return { caller, messages: [truncateMsg(caller, storeId, keep)], key: `upload:truncate:${storeId}:${keep}`, creator: { storeLabel: s.label } };
}

/** Seal: the chain must hold exactly the local set, every artwork complete; IPFS files verified (off-chain gate, §12.5 step 7). */
export async function planSeal(
  caller: string,
  reads: CreatorReads,
  storeId: string,
  local: ArtworkLine[],
  ipfsVerified: (sha256: string) => boolean,
): Promise<TxPlan & { creator: CreatorContext }> {
  const s = await ownStore(reads, caller, storeId);
  if (s.sealed) throw new PreflightError(`Store #${storeId} is already sealed.`);
  if (s.artworks < 1) throw new PreflightError("An empty store can not be sealed.");
  const onChain = await allArtworks(reads, storeId, s.artworks);
  reconcile(local, onChain);
  if (onChain.length !== local.length) throw new PreflightError(`Only ${onChain.length} of ${local.length} artworks are declared on chain. Finish the upload first.`);
  const incomplete = onChain.find((a) => !a.complete || a.have < a.size);
  if (incomplete) throw new PreflightError(`Artwork #${incomplete.index + 1} has ${incomplete.have.toLocaleString("en-US")} of ${incomplete.size.toLocaleString("en-US")} bytes on chain. Finish the upload first.`);
  const unverified = local.findIndex((l) => l.kind === "ipfs" && !ipfsVerified(l.sha256));
  if (unverified >= 0) throw new PreflightError(`IPFS artwork #${unverified + 1} has not been verified through two gateways yet. Verify every IPFS file before sealing.`);
  return { caller, messages: [sealMsg(caller, storeId)], key: `upload:seal:${storeId}`, creator: { storeLabel: s.label } };
}

export interface CollectionSpec {
  name: string;
  symbol: string;
  description: string;
  royaltyBps: number;
  /** Non-transferable (soulbound) collection: tokens never move, no market, royalty 0 (core I-20). */
  soulbound?: boolean;
}

export function checkCollectionSpec(c: CollectionSpec): string | null {
  if (c.name.trim() === "") return "Give the collection a name.";
  const n = checkText(c.name, CORE.maxNameLen);
  if (n) return `Name: ${n}.`;
  if (!isSymbol(c.symbol)) return "The symbol is 1–11 characters: A–Z, a–z, 0–9, “_” or “-”.";
  const d = checkText(c.description, CORE.maxDescriptionLen);
  if (d) return `Description: ${d}.`;
  if (!Number.isSafeInteger(c.royaltyBps) || c.royaltyBps < 0 || c.royaltyBps > CORE.royaltyCapBps) return "Royalty is 0–10%.";
  if (c.soulbound) {
    if (!hasCore4Reads()) return "Non-transferable collections need the sinopia4 core.";
    if (c.royaltyBps !== 0) return "A non-transferable collection is never resold, so its royalty is 0%.";
  }
  return null;
}

/**
 * Create + Bind in one transaction (§6 step 4). The phases go into the
 * Launch transaction instead (msgs.ts allows ≤ 4 messages per tx, and
 * Create + Bind + 3 phases would be 5; phase heights are also fresher
 * there). expectedCID makes Create fail instead of creating another id.
 */
export async function planCreateBind(
  caller: string,
  reads: CreatorReads,
  storeId: string,
  c: CollectionSpec,
): Promise<TxPlan & { creator: CreatorContext; expectedCid: string }> {
  const e = checkCollectionSpec(c);
  if (e) throw new PreflightError(e);
  const s = await ownStore(reads, caller, storeId);
  if (!s.sealed) throw new PreflightError(`Store #${storeId} is not sealed yet. Seal it before creating the collection.`);
  if (s.boundTo) throw new PreflightError(`Store #${storeId} is already bound to collection #${s.boundTo}.`);
  if (s.slots < 1 || s.slots > CORE.maxSupply) throw new PreflightError(`The store has ${s.slots} token slots; a collection holds 1..${CORE.maxSupply}.`);
  // sinopia4 engine access policy (I-19): core's own verdict on the engine gates, before anything is signed
  const refusal = await read(() => reads.createRefusal(uploadEngineId(), caller, `store:${storeId}`));
  if (refusal) throw new PreflightError(`${refusalMessage(classifyRefusal(refusal)) ?? refusal} Nothing was signed.`);
  const fees = await read(() => reads.fees());
  const createFee = BigInt(fees.createFee);
  if (createFee < 1n || createFee > CORE.createFeeCap) throw new PreflightError("The platform create fee could not be read in a valid range. Reload and try again.");
  const expectedCid = String((await read(() => reads.collectionCount())) + 1);
  return {
    caller,
    messages: [
      createMsg(caller, { ...c, storeId, maxSupply: s.slots, expectedCid, createFeeUgnot: createFee }),
      bindMsg(caller, expectedCid),
    ],
    // The id is part of the intent: if someone else creates first, the plan changes and is reviewed again.
    key: `upload:create:${storeId}`,
    creator: { collectionName: c.name, storeLabel: s.label },
    expectedCid,
  };
}

/** A generative collection: an engine, its params and the supply chosen by the creator. */
export interface GenerativeSpec {
  engineID: string;
  params: string;
  maxSupply: number;
}

export function checkGenerativeSpec(g: GenerativeSpec): string | null {
  if (!g.engineID) return "Choose an engine.";
  if (g.engineID === uploadEngineId() || !isEnginePath(g.engineID)) return "Choose a generative engine.";
  if (!isGenerativeParams(g.params)) return `The engine params are not valid text of at most ${CORE.maxParamsLen} bytes.`;
  if (!Number.isSafeInteger(g.maxSupply) || g.maxSupply < 1 || g.maxSupply > CORE.maxSupply) return `Supply is 1 to ${CORE.maxSupply.toLocaleString("en-US")} tokens.`;
  return null;
}

/**
 * Create a generative Draft collection (one transaction). The engine draws
 * every token from its revealed seed, so there is nothing to upload or bind;
 * phases and the creator commitment go into the Launch transaction.
 */
export async function planCreateGenerative(
  caller: string,
  reads: CreatorReads,
  g: GenerativeSpec,
  c: CollectionSpec,
): Promise<TxPlan & { creator: CreatorContext; expectedCid: string }> {
  const e = checkCollectionSpec(c) ?? checkGenerativeSpec(g);
  if (e) throw new PreflightError(e);
  // sinopia4 engine access policy (I-19): core's own verdict before anything is signed (null on sinopia3)
  const refusal = await read(() => reads.createRefusal(g.engineID, caller, g.params));
  if (refusal) throw new PreflightError(`${refusalMessage(classifyRefusal(refusal)) ?? refusal} Nothing was signed.`);
  const fees = await read(() => reads.fees());
  const createFee = BigInt(fees.createFee);
  if (createFee < 1n || createFee > CORE.createFeeCap) throw new PreflightError("The platform create fee could not be read in a valid range. Reload and try again.");
  const expectedCid = String((await read(() => reads.collectionCount())) + 1);
  return {
    caller,
    messages: [engineCreateMsg(caller, { ...c, engineID: g.engineID, params: g.params, maxSupply: g.maxSupply, expectedCid, createFeeUgnot: createFee })],
    key: `gen:create:${g.engineID}:${g.params}:${g.maxSupply}`,
    creator: { collectionName: c.name },
    expectedCid,
  };
}

export interface LaunchSpec {
  cid: string;
  phases: PhaseSpec[];
  revealWindow: number;
  creatorCommit: string;
  /** "generative": a collection of a generative engine (no sealed store to check). Default "upload". */
  kind?: "upload" | "generative";
}

export function checkPhases(phases: PhaseSpec[], height: number): string | null {
  if (phases.length < 1) return "Add at least one sale phase.";
  if (phases.length > CORE.maxPhases) return `At most ${CORE.maxPhases} phases.`;
  for (const [i, p] of phases.entries()) {
    const n = `Phase ${i + 1}`;
    if (p.kind === "public" && p.set !== "") return `${n}: a public phase has no allowlist.`;
    if (p.kind === "allow" && !SET_RE.test(p.set)) return `${n}: an allowlist phase needs a set such as “users” or “merkle:<root>”.`;
    if (p.kind === "allow" && p.set === "") return `${n}: an allowlist phase needs a set.`;
    if (!(p.startHeight > 0) || p.endHeight < p.startHeight) return `${n}: it must end at or after its start.`;
    if (p.floorPrice < 0n || p.startPrice < p.floorPrice || p.startPrice > MAX_UNIT_PRICE_UGNOT) return `${n}: prices must satisfy 0 ≤ floor ≤ start ≤ 1,000,000,000 GNOT.`;
    if (p.startPrice === p.floorPrice ? p.stepBlocks !== 0 || p.stepAmount !== 0n : p.stepBlocks <= 0 || p.stepAmount <= 0n) {
      return `${n}: a fixed price has no steps; a Dutch auction needs a step every N blocks and a step amount.`;
    }
    if (p.walletCap < 0) return `${n}: the wallet cap must be 0 (none) or more.`;
    if (i > 0 && p.startHeight <= phases[i - 1]!.endHeight) return `${n} must start after phase ${i} ends (block ${phases[i - 1]!.endHeight}).`;
  }
  const first = phases[0]!;
  const last = phases[phases.length - 1]!;
  if (first.startHeight <= height + MIN_START_LEAD_BLOCKS) {
    return `The sale must start at least ${MIN_START_LEAD_BLOCKS} blocks from now (now ${height}, first phase ${first.startHeight}), so the beacon can commit before the first mint.`;
  }
  if (last.endHeight - first.startHeight > CORE.maxSaleBlocks) return `The whole sale may last at most ${CORE.maxSaleBlocks.toLocaleString("en-US")} blocks (~30 days).`;
  return null;
}

/** AddPhase×n + Launch in one transaction. The creator commit is computed in the browser; the secret never leaves it before reveal. */
export async function planLaunch(caller: string, reads: CreatorReads, l: LaunchSpec): Promise<TxPlan & { creator: CreatorContext }> {
  const c = await read(() => reads.collection(l.cid));
  if (!c) throw new PreflightError(`Collection #${l.cid} does not exist.`);
  if (c.creator !== caller) throw new PreflightError(`Collection #${l.cid} belongs to ${shortAddress(c.creator)}, not to the connected wallet.`);
  if (c.state !== "draft") throw new PreflightError(`Collection #${l.cid} is already launched (${c.state}).`);
  if (l.kind === "generative") {
    if (c.engineID === uploadEngineId()) throw new PreflightError(`Collection #${l.cid} uses the upload engine; launch it from the upload steps.`);
  } else {
    if (c.engineID !== uploadEngineId()) throw new PreflightError(`Collection #${l.cid} does not use the upload engine.`);
    const st = await read(() => reads.status(l.cid));
    if (!st.ready) {
      throw new PreflightError(`Collection #${l.cid} is not ready to sell (${st.reason || "unbound"}): the sealed artwork set must be bound to it with a matching supply. Do not launch it.`);
    }
  }
  const ph = await read(() => reads.phases(l.cid));
  if (ph.length > 0) throw new PreflightError(`Collection #${l.cid} already has ${ph.length} phase(s) on chain; this site only launches drafts without phases.`);
  const height = await read(() => reads.height());
  const pe = checkPhases(l.phases, height);
  if (pe) throw new PreflightError(pe);
  if (!Number.isSafeInteger(l.revealWindow) || l.revealWindow < CORE.revealWindowMin || l.revealWindow > CORE.revealWindowMax) {
    throw new PreflightError(`The reveal window is ${CORE.revealWindowMin.toLocaleString("en-US")}–${CORE.revealWindowMax.toLocaleString("en-US")} blocks (~1 hour to ~7 days).`);
  }
  if (!isCommit(l.creatorCommit)) throw new PreflightError("The creator commitment is missing. Generate and save your secret first.");
  const useBeacon = (await read(() => reads.beacon())) !== "";
  return {
    caller,
    messages: [...l.phases.map((p) => addPhaseMsg(caller, l.cid, p)), launchMsg(caller, l.cid, l.creatorCommit, l.revealWindow, useBeacon)],
    key: `${l.kind === "generative" ? "gen" : "upload"}:launch:${l.cid}`,
    creator: { collectionName: c.name },
  };
}

export async function planReserve(caller: string, reads: CreatorReads, cid: string, count: number): Promise<TxPlan & { creator: CreatorContext }> {
  const c = await read(() => reads.collection(cid));
  if (!c) throw new PreflightError(`Collection #${cid} does not exist.`);
  if (c.creator !== caller) throw new PreflightError("Only the creator can mint the reserve.");
  if (c.state !== "scheduled") throw new PreflightError("The reserve can only be minted after launch and before the sale starts.");
  if (!Number.isSafeInteger(count) || count < 1 || count > CORE.maxMintPerTx) throw new PreflightError(`Reserve 1 to ${CORE.maxMintPerTx} tokens per transaction.`);
  const cap = Math.floor((c.maxSupply * CORE.maxReserveBps) / 10_000);
  if (c.minted + count > cap) throw new PreflightError(`The reserve is at most 10% of supply (${cap} tokens); ${c.minted} already minted.`);
  const p = await read(() => reads.provenance(cid));
  if (!p.beaconCommit) throw new PreflightError("Waiting for the platform beacon to commit. Reserve after the beacon commitment lands.");
  return { caller, messages: [reserveMsg(caller, cid, count)], key: `upload:reserve:${cid}:${c.minted}`, creator: { collectionName: c.name } };
}

/** Reveal after the sale (state closed): the secret must match the commitment made at Launch. */
export async function planRevealCreatorSecret(caller: string, reads: CreatorReads, cid: string, secret: string): Promise<TxPlan & { creator: CreatorContext }> {
  const s = secret.trim().toLowerCase();
  if (!isSecret(s)) throw new PreflightError("A creator secret from this site is 64 hex characters. Load the secret file you saved at launch.");
  const c = await read(() => reads.collection(cid));
  if (!c) throw new PreflightError(`Collection #${cid} does not exist.`);
  if (c.creator !== caller) throw new PreflightError("Only the creator can reveal the creator secret.");
  if (c.state !== "closed" && c.state !== "revealing") {
    throw new PreflightError(c.state === "final" ? "The reveal is already final." : "The secret can only be revealed after the sale has closed; revealing early would hand information to others.");
  }
  const p = await read(() => reads.provenance(cid));
  if (p.creatorRevealed) throw new PreflightError("Your creator secret is already revealed.");
  const mine = await commitOf(chain.provenanceDomain, chain.chainId, cid, "creator", s);
  if (mine !== p.creatorCommit) throw new PreflightError("This secret does not match the commitment made at launch. Check that you loaded the file for this collection.");
  return { caller, messages: [revealCreatorSecretMsg(caller, cid, s)], key: `upload:reveal:${cid}`, creator: { collectionName: c.name } };
}

export async function planFinalize(caller: string, reads: CreatorReads, cid: string): Promise<TxPlan & { creator: CreatorContext }> {
  const c = await read(() => reads.collection(cid));
  if (!c) throw new PreflightError(`Collection #${cid} does not exist.`);
  if (c.state === "final") throw new PreflightError("The reveal is already final.");
  if (c.state !== "closed" && c.state !== "revealing") throw new PreflightError("Finalize is possible once the sale has closed.");
  return { caller, messages: [finalizeMsg(caller, cid)], key: `upload:finalize:${cid}`, creator: { collectionName: c.name } };
}

export async function planSettle(caller: string, reads: CreatorReads, cid: string): Promise<TxPlan & { creator: CreatorContext }> {
  const c = await read(() => reads.collection(cid));
  if (!c) throw new PreflightError(`Collection #${cid} does not exist.`);
  if (c.state !== "final") throw new PreflightError("Settle is possible only after the reveal is final.");
  const st = await read(() => reads.status(cid));
  if (st.settled) throw new PreflightError("This collection is already settled.");
  return { caller, messages: [settleMsg(caller, cid)], key: `upload:settle:${cid}`, creator: { collectionName: c.name } };
}

// ---------------------------------------------------------------------------
// Cost model for the summary step (§11): the same per-message formulas the
// allowlist uses, over the transactions the upload will actually need.

export interface CostLine {
  label: string;
  txs: number;
  depositUgnot: bigint;
  gas: number;
  /** gas × gas price (filled by estimateCosts). */
  feeUgnot?: bigint;
  sendUgnot: bigint;
}

export interface CostEstimate {
  lines: CostLine[];
  txs: number;
  depositUgnot: bigint;
  feeUgnot: bigint;
  sendUgnot: bigint;
  totalUgnot: bigint;
  onchainBytes: number;
}

export function estimateCosts(spec: StoreSpec, lines: ArtworkLine[], o: { createFeeUgnot: bigint; phases: number; gasPrice?: GasPrice }): CostEstimate {
  const price = o.gasPrice ?? parseGasPrice(chain.gasPrice);
  const ce: CostLine[] = [];
  const traitTypes = spec.traitTypes.join("|");
  const tiers = spec.tiers.join("|");
  ce.push({ label: "Create the draft store (NewStore)", txs: 1, depositUgnot: ugnotOf(newStoreBytes(spec.label, traitTypes, tiers)), gas: GAS.newStore, sendUgnot: 0n });

  const addTxs = batchTxs(lines);
  ce.push({
    label: `Declare ${lines.length.toLocaleString("en-US")} artwork record(s) (AddArtworks)`,
    txs: addTxs.length,
    depositUgnot: addTxs.flat().reduce((s, b) => s + ugnotOf(batchBytes(b.map(lineOf).join("\n"))), 0n),
    gas: addTxs.flat().reduce((s, b) => s + addArtworksGas(b.map(lineOf).join("\n")), 0),
    sendUgnot: 0n,
  });

  const ops = appendOps(lines.map((l, i) => ({ idx: i, size: l.kind === "chain" ? l.size : 0, have: 0, svg: l.mime === "svg" })).filter((x) => x.size > 0));
  const appendTxs = packOps(ops, appendCost);
  const onchainBytes = ops.reduce((s, op) => s + op.length, 0);
  if (ops.length) {
    ce.push({
      label: `Store ${onchainBytes.toLocaleString("en-US")} bytes on chain (AppendBytes; SVG checked by the chain's allowlist)`,
      txs: appendTxs.length,
      // One byte log per store: ≈ 1.065 B per byte plus one new key per 32 KiB segment (WP0), not one per call.
      depositUgnot: ugnotOf(Math.ceil(onchainBytes * 1.065) + Math.ceil(onchainBytes / LIMITS.segmentBytes) * AVL_KEY_BYTES),
      gas: ops.reduce((s, op) => s + appendCost(op).gas, 0),
      sendUgnot: 0n,
    });
  }
  ce.push({ label: "Seal the store (irreversible)", txs: 1, depositUgnot: 20_000n, gas: GAS.seal, sendUgnot: 0n });
  ce.push({ label: "Create the collection + bind the store", txs: 1, depositUgnot: CREATE_DEPOSIT + ugnotOf(BIND_BYTES), gas: GAS.create + GAS.bind, sendUgnot: o.createFeeUgnot });
  ce.push({
    label: `Sale phase(s) + Launch`,
    txs: 1,
    depositUgnot: PHASE_DEPOSIT * BigInt(Math.max(1, o.phases)) + LAUNCH_DEPOSIT,
    gas: GAS.addPhase * Math.max(1, o.phases) + GAS.launch,
    sendUgnot: 0n,
  });
  ce.push({ label: "Reveal your secret after the sale", txs: 1, depositUgnot: 20_000n, gas: GAS.reveal, sendUgnot: 0n });

  const fee = (g: number) => mulDivCeil(BigInt(g), BigInt(price.ugnot), BigInt(price.gas));
  for (const l of ce) l.feeUgnot = fee(l.gas);
  const depositUgnot = ce.reduce((s, l) => s + l.depositUgnot, 0n);
  const feeUgnot = ce.reduce((s, l) => s + fee(l.gas), 0n);
  const sendUgnot = ce.reduce((s, l) => s + l.sendUgnot, 0n);
  return { lines: ce, txs: ce.reduce((s, l) => s + l.txs, 0), depositUgnot, feeUgnot, sendUgnot, totalUgnot: depositUgnot + feeUgnot + sendUgnot, onchainBytes };
}

/** Live on-chain storage cost of one file (bytes × price incl. segment overhead), for the storage/files steps. */
export const onchainDepositOf = (size: number) => ugnotOf(Math.ceil(size * 1.065));

