import { chain } from "@/config/chain";
import { svgProblem } from "@/chain/assertSvg";
import { TxFailedError } from "@/chain/errors";
import type { GnoEvent } from "@/chain/indexer";
import { commitOf, sha256Hex } from "@/chain/provenance";
import { realms } from "@/chain/realms";
import type { Collection, Fees, Phase } from "@/chain/schemas";
import {
  base64Len,
  creatorRealms,
  LIMITS,
  parseLine,
  uploadEngineId,
  type ArtworkLine,
  type ArtworkView,
  type CreatorReads,
  type ProvenanceView,
  type StoreView,
  type UploadStatus,
} from "@/chain/uploadTx";
import type { MsgCall } from "@/chain/msgs";

/**
 * MOCK creator chain (NEXT_PUBLIC_MOCK=1): an in-memory assets/v1 store,
 * upload adapter and the creator half of mint/core, so `npm run build:mock`
 * can walk the whole wizard. Messages are applied atomically after the
 * simulated confirmation; a message the real realm would refuse fails the
 * whole transaction with the realm-style panic text.
 */

interface MRecord {
  line: ArtworkLine;
  data: Uint8Array;
}
interface MStore {
  id: string;
  owner: string;
  label: string;
  sealed: boolean;
  traitTypes: string[];
  tiers: string[];
  records: MRecord[];
  boundTo: string;
}
interface MColl {
  c: Collection;
  storeId: string;
  phases: Phase[];
  commit: string;
  creatorRevealed: boolean;
  beaconRevealed: boolean;
  bound: boolean;
  settled: boolean;
  closedByMock: boolean;
}

const COLLECTION_ID_BASE = 100;
const MOCK_BEACON = "g1hh066xcdsxs3ajtsjdpufskyrgcglkmkv7vhd8";

/** Chain head and fees: the mock realms' (mock mode); tests swap in a fixed clock. */
let clock: { height: () => Promise<number>; fees: () => Promise<Fees> } = { height: () => realms.height(), fees: () => realms.fees() };

let stores = new Map<string, MStore>();
let colls = new Map<string, MColl>();
let storeSeq = 0;

const panic = (msg: string): never => {
  throw new TxFailedError("", `panic: ${msg}`);
};

function clone(): [Map<string, MStore>, Map<string, MColl>, number] {
  return [
    new Map([...stores].map(([k, s]) => [k, { ...s, records: s.records.map((r) => ({ line: r.line, data: r.data })) }])),
    new Map([...colls].map(([k, c]) => [k, { ...c, c: { ...c.c }, phases: [...c.phases] }])),
    storeSeq,
  ];
}

function liveState(m: MColl, h: number): Collection["state"] {
  const s = m.c.state;
  if (s === "scheduled" && h >= m.c.startHeight) return h > m.c.endHeight ? "closed" : "minting";
  if (s === "minting" && h > m.c.endHeight) return "closed";
  return s;
}

const decodeB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function ownStore(id: string, caller: string): MStore {
  const s = stores.get(id) ?? panic(`unknown store ${id}`);
  if (s.owner !== caller) panic("only the store owner can write");
  return s;
}

function ownDraftColl(cid: string, caller: string): MColl {
  const m = colls.get(cid) ?? panic(`unknown collection ${cid}`);
  if (m.c.creator !== caller) panic("only the creator");
  if (m.c.state !== "draft") panic("only a draft");
  return m;
}

async function applyOne(m: MsgCall, caller: string, h: number, events: GnoEvent[]): Promise<void> {
  const r = creatorRealms();
  const a = m.value.args;
  const ev = (type: string, attrs: Record<string, string>) => events.push({ type, pkg_path: m.value.pkg_path, attrs: Object.entries(attrs).map(([key, value]) => ({ key, value })) });
  switch (`${m.value.pkg_path}.${m.value.func}`) {
    case `${r.assets}.NewStore`: {
      const id = String(++storeSeq);
      stores.set(id, { id, owner: caller, label: a[0]!, sealed: false, traitTypes: a[1] ? a[1].split("|") : [], tiers: a[2] ? a[2].split("|") : [], records: [], boundTo: "" });
      ev("StoreCreated", { store: id, owner: caller });
      return;
    }
    case `${r.assets}.AddArtworks`: {
      const s = ownStore(a[0]!, caller);
      if (s.sealed) panic("store is sealed");
      for (const l of a[1]!.split("\n")) {
        const line = parseLine(l) ?? panic("bad record");
        if (line.values.length !== s.traitTypes.length) panic(`record needs ${s.traitTypes.length} trait values`);
        if (line.tier && !s.tiers.includes(line.tier)) panic(`unknown tier ${line.tier}`);
        if (s.records.some((x) => x.line.sha256 === line.sha256)) panic("duplicate sha256 in store (use editions)");
        if (s.records.length >= LIMITS.maxArtworks) panic("too many artworks");
        s.records.push({ line, data: new Uint8Array(0) });
        ev("ArtworkAdded", { store: s.id, idx: String(s.records.length - 1), kind: line.kind, sha256: line.sha256 });
      }
      const slots = s.records.reduce((x, y) => x + y.line.editions, 0);
      if (slots > LIMITS.maxSlots) panic("too many slots");
      const bytes = s.records.filter((x) => x.line.kind === "chain").reduce((x, y) => x + y.line.size, 0);
      if (bytes > LIMITS.maxStoreOnchainBytes) panic("store on-chain bytes above 4 MiB");
      return;
    }
    case `${r.assets}.AppendBytes`: {
      const s = ownStore(a[0]!, caller);
      if (s.sealed) panic("store is sealed");
      const idx = Number(a[1]);
      const lowest = s.records.findIndex((x) => x.line.kind === "chain" && x.data.length < x.line.size);
      if (idx !== lowest) panic(`append to the lowest incomplete artwork (${lowest})`);
      const rec = s.records[idx]!;
      if (Number(a[2]) !== rec.data.length) panic(`offset must equal have (${rec.data.length})`);
      if (base64Len(a[3]!) < 1) panic("bad chunk");
      const chunk = decodeB64(a[3]!);
      if (rec.data.length + chunk.length > rec.line.size) panic("chunk exceeds declared size");
      const next = new Uint8Array(rec.data.length + chunk.length);
      next.set(rec.data);
      next.set(chunk, rec.data.length);
      if (next.length === rec.line.size) {
        if ((await sha256Hex(next)) !== rec.line.sha256) panic("sha256 mismatch");
        if (rec.line.mime === "svg") {
          const e = svgProblem(next, LIMITS.maxSvgBytes);
          if (e) panic(e);
        }
        ev("ArtworkComplete", { store: s.id, idx: String(idx) });
      }
      rec.data = next;
      return;
    }
    case `${r.assets}.Truncate`: {
      const s = ownStore(a[0]!, caller);
      if (s.sealed) panic("store is sealed");
      s.records = s.records.slice(0, Number(a[1]));
      return;
    }
    case `${r.assets}.Seal`: {
      const s = ownStore(a[0]!, caller);
      if (s.sealed) panic("already sealed");
      if (s.records.length === 0) panic("empty store");
      if (s.records.some((x) => x.line.kind === "chain" && x.data.length < x.line.size)) panic("incomplete artwork");
      s.sealed = true;
      ev("StoreSealed", { store: s.id, artworks: String(s.records.length) });
      return;
    }
    case `${r.mint}.Create`:
    case `${r.mint}.CreateSoulbound`: {
      const soulbound = m.value.func === "CreateSoulbound";
      if (soulbound && a[6] !== "0") panic("a non-transferable collection has no secondary sales; royaltyBps must be 0");
      const fee = (await clock.fees()).createFee;
      if (Number(m.value.send.replace(/ugnot$/, "") || 0) < fee) panic(`create fee is ${fee}ugnot`);
      let storeId = "";
      if (a[3] === uploadEngineId()) {
        storeId = /^store:(\d+)$/.exec(a[4]!)?.[1] ?? panic("params rejected by engine: want store:<id>");
        const s = stores.get(storeId) ?? panic("params rejected by engine: unknown store");
        if (!s.sealed) panic("params rejected by engine: store not sealed");
        if (s.owner !== caller) panic("params rejected by engine: store owner is not the signer");
      } else {
        // A generative engine: the mock takes any engine realm path (core checks registration on chain).
        if (!/^gno\.land\/r\/[a-z0-9_/.-]+$/.test(a[3]!)) panic("unknown engine");
        if (a[4]!.startsWith("store:")) panic("params rejected by engine");
      }
      const cid = String(COLLECTION_ID_BASE + colls.size + 1);
      if (a[9] && a[9] !== cid) panic(`collection id would be ${cid}, expected ${a[9]}; retry`);
      colls.set(cid, {
        c: {
          id: cid, name: a[0]!, symbol: a[1]!, description: a[2]!, creator: caller, engineID: a[3]!, params: a[4]!,
          maxSupply: Number(a[5]), minted: 0, royaltyBps: Number(a[6]), state: "draft", startHeight: 0, endHeight: 0,
          revealDeadline: 0, badge: "pending", minter: r.mint, engineAuthor: null, engineFeeBps: 0, beaconSource: "",
          ...(soulbound ? { soulbound: true } : {}),
        },
        storeId, phases: [], commit: "", creatorRevealed: false, beaconRevealed: false, bound: false, settled: false, closedByMock: false,
      });
      ev("CollectionCreated", { cid, creator: caller });
      return;
    }
    case `${r.upload}.Bind`: {
      const mc = ownDraftColl(a[0]!, caller);
      const s = stores.get(mc.storeId)!;
      if (!s.sealed) panic("store not sealed");
      if (s.boundTo) panic("store bound elsewhere");
      const slots = s.records.reduce((x, y) => x + y.line.editions, 0);
      if (slots !== mc.c.maxSupply) panic("supply mismatch");
      s.boundTo = mc.c.id;
      mc.bound = true;
      ev("StoreBound", { store: s.id, cid: mc.c.id });
      return;
    }
    case `${r.upload}.Unbind`: {
      const mc = ownDraftColl(a[0]!, caller);
      stores.get(mc.storeId)!.boundTo = "";
      mc.bound = false;
      return;
    }
    case `${r.mint}.AddPhase`: {
      const mc = ownDraftColl(a[0]!, caller);
      if (mc.phases.length >= 3) panic("at most 3 phases");
      mc.phases.push({
        index: mc.phases.length, kind: a[1] as Phase["kind"], set: a[2]!, startHeight: Number(a[3]), endHeight: Number(a[4]),
        startPrice: Number(a[5]), floorPrice: Number(a[6]), stepBlocks: Number(a[7]), stepAmount: Number(a[8]), walletCap: Number(a[9]),
      });
      return;
    }
    case `${r.mint}.Launch`: {
      const mc = ownDraftColl(a[0]!, caller);
      if (mc.phases.length === 0) panic("add at least one phase before launching");
      // sinopia4 core runs the upload engine's CheckLaunch (T14): no launch without a bound store
      if (mc.c.engineID === uploadEngineId() && !mc.bound) panic(`launch refused by engine: collection ${mc.c.id} is not bound to store ${mc.storeId} (call Bind first)`);
      const start = mc.phases[0]!.startHeight;
      if (start <= h) panic("startHeight must be in the future");
      mc.c = { ...mc.c, state: "scheduled", startHeight: start, endHeight: mc.phases[mc.phases.length - 1]!.endHeight, beaconSource: a[3] === "true" ? "committed" : "" };
      mc.c.revealDeadline = mc.c.endHeight + Number(a[2]);
      mc.commit = a[1]!;
      ev("CollectionScheduled", { cid: mc.c.id });
      return;
    }
    case `${r.mint}.Reserve`: {
      const mc = colls.get(a[0]!) ?? panic("unknown collection");
      if (liveState(mc, h) !== "scheduled") panic("reserve is only possible after launch and before the sale starts");
      mc.c = { ...mc.c, minted: mc.c.minted + Number(a[1]) };
      return;
    }
    case `${r.core}.RevealCreatorSecret`: {
      const mc = colls.get(a[0]!) ?? panic("unknown collection");
      const st = liveState(mc, h);
      if (st !== "closed" && st !== "revealing") panic("reveal only after close");
      if ((await commitOf(chain.provenanceDomain, chain.chainId, mc.c.id, "creator", a[1]!)) !== mc.commit) panic("secret does not match the commitment");
      mc.creatorRevealed = true;
      mc.beaconRevealed = true; // the mock beacon answers at once
      mc.c = { ...mc.c, state: "revealing" };
      return;
    }
    case `${r.core}.Finalize`: {
      const mc = colls.get(a[0]!) ?? panic("unknown collection");
      if (!(mc.creatorRevealed && mc.beaconRevealed)) panic("not yet: waiting for the reveals or the deadline");
      mc.c = { ...mc.c, state: "final", badge: "2/2" };
      return;
    }
    case `${r.upload}.Settle`: {
      const mc = colls.get(a[0]!) ?? panic("unknown collection");
      if (mc.c.state !== "final") panic("settle after Final");
      mc.settled = true;
      return;
    }
    default:
      panic(`${m.value.pkg_path}.${m.value.func} is not simulated`);
  }
}

export const mockCreatorChain = {
  /** Applies a confirmed transaction atomically; throws TxFailedError (state unchanged) like a reverted tx. */
  async apply(messages: readonly MsgCall[], caller: string): Promise<GnoEvent[]> {
    const snapshot = clone();
    const events: GnoEvent[] = [];
    const h = await clock.height();
    try {
      for (const m of messages) await applyOne(m, caller, h, events);
      return events;
    } catch (err) {
      [stores, colls, storeSeq] = snapshot;
      throw err;
    }
  },
  /** Dry run: the same checks without keeping the result. */
  async check(messages: readonly MsgCall[], caller: string): Promise<void> {
    const snapshot = clone();
    try {
      await this.apply(messages, caller);
    } finally {
      [stores, colls, storeSeq] = snapshot;
    }
  },
  /** Mock-only control: ends the sale now so the reveal step can be walked. */
  endSale(cid: string): void {
    const mc = colls.get(cid);
    if (!mc || mc.c.state === "draft" || mc.c.state === "final") return;
    mc.c = { ...mc.c, state: "closed", minted: Math.max(mc.c.minted, Math.ceil(mc.c.maxSupply * 0.8)) };
    mc.closedByMock = true;
  },
  /** Tests only. */
  __setClock(c: typeof clock): void {
    clock = c;
  },
  /** Tests only. */
  __reset(): void {
    stores = new Map();
    colls = new Map();
    storeSeq = 0;
  },
};

function storeView(s: MStore): StoreView {
  const chainRecs = s.records.filter((x) => x.line.kind === "chain");
  return {
    id: s.id,
    owner: s.owner,
    label: s.label,
    sealed: s.sealed,
    artworks: s.records.length,
    slots: s.records.reduce((x, y) => x + y.line.editions, 0),
    onchainN: chainRecs.length,
    ipfsN: s.records.length - chainRecs.length,
    onchainBytes: chainRecs.reduce((x, y) => x + y.line.size, 0),
    received: chainRecs.reduce((x, y) => x + y.data.length, 0),
    nextUpload: s.records.findIndex((r) => r.line.kind === "chain" && r.data.length < r.line.size),
    traitTypes: [...s.traitTypes],
    tiers: [...s.tiers],
    boundTo: s.boundTo,
  };
}

export const mockCreatorReads: CreatorReads = {
  mode: "mock",
  height: () => clock.height(),
  fees: () => clock.fees(),
  store: async (id) => {
    const s = stores.get(id);
    return s ? storeView(s) : null;
  },
  artworks: async (id, offset, limit) => {
    const s = stores.get(id);
    if (!s) return [];
    return s.records.slice(offset, offset + Math.min(20, limit)).map(
      (r, i): ArtworkView => ({
        index: offset + i,
        kind: r.line.kind,
        mime: r.line.mime,
        size: r.line.size,
        have: r.line.kind === "chain" ? r.data.length : r.line.size,
        editions: r.line.editions,
        sha256: r.line.sha256,
        cid: r.line.cid,
        title: r.line.title,
        tier: r.line.tier,
        complete: r.line.kind === "ipfs" || r.data.length === r.line.size,
      }),
    );
  },
  collectionCount: async () => COLLECTION_ID_BASE + colls.size,
  collection: async (cid) => {
    const m = colls.get(cid);
    if (!m) return null;
    return { ...m.c, state: liveState(m, await clock.height()) };
  },
  collectionsBy: async (creator) => {
    const h = await clock.height();
    return [...colls.values()].filter((m) => m.c.creator === creator).map((m) => ({ ...m.c, state: liveState(m, h) }));
  },
  status: async (cid): Promise<UploadStatus> => {
    const m = colls.get(cid);
    if (!m) return { cid, upload: false, store: "", bound: false, ready: false, reason: "not-upload", badge: "computed", settled: false };
    const s = stores.get(m.storeId)!;
    const slots = s.records.reduce((x, y) => x + y.line.editions, 0);
    const reason = !s.sealed ? "store-not-sealed" : !m.bound ? "unbound" : slots !== m.c.maxSupply ? "supply-mismatch" : "ready";
    const ipfs = s.records.some((x) => x.line.kind === "ipfs");
    const chainN = s.records.some((x) => x.line.kind === "chain");
    return { cid, upload: true, store: m.storeId, bound: m.bound, ready: reason === "ready", reason, badge: reason !== "ready" ? "unbound" : ipfs && chainN ? "mixed" : ipfs ? "ipfs" : "onchain", settled: m.settled };
  },
  phases: async (cid) => [...(colls.get(cid)?.phases ?? [])],
  beacon: async () => MOCK_BEACON,
  provenance: async (cid): Promise<ProvenanceView> => {
    const m = colls.get(cid);
    return { creatorCommit: m?.commit ?? "", beaconCommit: m && m.c.state !== "draft" ? "mock-beacon-commit" : "", creatorRevealed: m?.creatorRevealed ?? false, beaconRevealed: m?.beaconRevealed ?? false };
  },
  commitOnChain: (cid, probe) => commitOf(chain.provenanceDomain, chain.chainId, cid, "creator", probe),
  // the upload engine is open (bootstrap) and store params are unique per store: nothing refused
  createRefusal: async () => (chain.coreApi < 4 ? null : ""),
};
