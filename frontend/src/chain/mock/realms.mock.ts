import { chain } from "@/config/chain";
import { LOCAL_ENGINES, studioSeed } from "@/engines/studio";
import { coreCallShapes, CORE_VERSION_STRING, pickArgs } from "../coreApi";
import { NotFoundError, TxFailedError, WalletError } from "../errors";
import type { GnoEvent } from "../indexer";
import { mockBalanceUgnot, mockTx, mockWallet } from "./scenario";
import { commitOf, saltOf, seedOf, sha256Hex } from "../provenance";
import { phasePrice, activePhase } from "../price";
import type { RealmsApi } from "../realms";
import { svgToDataUri } from "../sanitize";
import {
  TokenArtworkSchema,
  UploadStatusSchema,
  type Card,
  type Collection,
  type Engine,
  type EnginePolicy,
  type HistoryEvent,
  type Licence,
  type Listing,
  type Provenance,
  type Trait,
} from "../schemas";
import { GENESIS_ENGINE_ID, platformEngineId } from "@/engines/bundled";
import { cinarSampleInput, cinarSvg, cinarTraitList } from "@/engines/cinar";
import { prepareTx, type PreparedTx, type TxOutcome, type TxStage } from "../tx";
import { assignToken } from "../perm";
import { isUploadEngine, smallReaderPages, storeIdOf, UPLOAD_PAGE } from "../upload";
import { CONTOUR_SOURCE, contourSvg, contourTraits } from "./contour";
import {
  artworkView,
  badgeOf,
  certificateSvg,
  composition,
  dataUriOf,
  mockFetchMedia,
  mockGatewayHosts,
  mockStores,
  MOCK_UPLOAD_ENGINE_ID,
  storeView,
  traitList,
  type MockArtwork,
  type MockStore,
} from "./uploads";
import {
  CONTOUR_ENGINE_ID,
  DEMO_ADDRESS,
  GENESIS_SOURCE_EXCERPT,
  MOCK_ADDRESSES,
  MOCK_ENGINES,
  MOCK_USERNAMES,
  mockCollections,
  mockPhases,
} from "./fixtures";

/**
 * MOCK ADAPTER (NEXT_PUBLIC_MOCK=1). Simulates a chain head that advances
 * at the configured block time, a reveal that lands a few blocks after page
 * load, and transactions that update this in-memory state.
 */

const LOADED_AT = Date.now();
const H0 = 795_000;
const REVEAL_AFTER_BLOCKS = 6;

function head(): number {
  return H0 + Math.floor((Date.now() - LOADED_AT) / chain.avgBlockMs);
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * A short simulated round trip (tens of ms) so loading states still show.
 * Background pages clamp timers to ≥ 1 s, which turned chained mock reads
 * into multi-second waits, so hidden pages skip the delay entirely.
 */
const io = <T>(v: T | (() => T | Promise<T>), ms = 40 + Math.random() * 60): Promise<T> => {
  const run = () => (typeof v === "function" ? (v as () => T | Promise<T>)() : v);
  const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
  return hidden || ms <= 0 ? Promise.resolve().then(run) : delay(ms).then(run);
};

const COLLECTIONS = mockCollections(H0);
const STORES = mockStores({ tessere: MOCK_ADDRESSES[5], vetri: MOCK_ADDRESSES[3], smalti: MOCK_ADDRESSES[7] }, H0);

async function storeOf(c: Collection): Promise<MockStore | null> {
  if (!isUploadEngine(c.engineID) && c.engineID !== MOCK_UPLOAD_ENGINE_ID) return null;
  const id = storeIdOf(c.params);
  return id ? ((await STORES).get(id) ?? null) : null;
}

async function mustStore(id: string): Promise<MockStore> {
  const s = (await STORES).get(id);
  if (!s) throw new NotFoundError(`Store #${id} does not exist.`);
  return s;
}

/** The upload adapter's assignment, computed with the real Feistel shuffle from the mock salt. */
async function assignment(c: Collection, s: MockStore, tid: string): Promise<{ a: MockArtwork; slot: number; edition: number }> {
  const salt = (await provenanceOf(c.id)).realSalt;
  const hit = await assignToken(c.id, salt, Number(tid), s.slotEnds);
  return { a: s.artworks[hit.index]!, slot: hit.slot, edition: hit.edition };
}

/** TraitsBatch-style traits with the store's real type names (§8). */
async function uploadTraits(c: Collection, s: MockStore, tid: string): Promise<Trait[]> {
  const { a, edition } = await assignment(c, s, tid);
  const out: Trait[] = [];
  if (a.tier) out.push({ trait_type: "Tier", value: a.tier });
  out.push(...traitList(s, a));
  if (a.editions > 1) out.push({ trait_type: "Edition", value: `${edition}/${a.editions}` });
  out.push({ trait_type: "Storage", value: a.kind === "chain" ? "On-chain" : "IPFS" });
  return out;
}
const mintedExtra = new Map<string, number>();
const mintedByDemo = new Map<string, number>();
const ownerOverride = new Map<string, string>();
const listingOverride = new Map<string, Listing | null>();

/**
 * Collections that reveal in this session once they sell out (the IPFS drop #10):
 * closed at the sell-out block, "revealing" two blocks later, final after
 * REVEAL_AFTER_BLOCKS, like the creator and the beacon answering promptly.
 */
const REVEAL_ON_SELLOUT = new Set(["10"]);
const soldOutAt = new Map<string, number>();

function isRevealed(c: Collection): boolean {
  if (c.state === "final" || (c.id === "3" && head() >= H0 + REVEAL_AFTER_BLOCKS)) return true;
  const at = soldOutAt.get(c.id);
  return at !== undefined && head() >= at + REVEAL_AFTER_BLOCKS;
}

/**
 * Mint day feels alive in mock mode: other (simulated) collectors mint one
 * token every SIM_BLOCKS_PER_MINT blocks in these live collections, from page
 * load or from the sale start, whichever is later.
 */
const LIVE_SIM = new Set(["2", "8"]);
const SIM_BLOCKS_PER_MINT = 2;

function simulatedOthers(base: Collection, h: number): number {
  if (!LIVE_SIM.has(base.id) || (base.state !== "minting" && base.state !== "scheduled")) return 0;
  const from = Math.max(H0, base.startHeight);
  const to = Math.min(h, base.endHeight);
  return to > from ? Math.floor((to - from) / SIM_BLOCKS_PER_MINT) : 0;
}

function current(cid: string): Collection {
  const base = COLLECTIONS.find((c) => c.id === cid);
  if (!base) throw new NotFoundError(`Collection #${cid} does not exist.`);
  const h = head();
  const c = { ...base, minted: Math.min(base.maxSupply, base.minted + (mintedExtra.get(cid) ?? 0) + simulatedOthers(base, h)) };
  if (c.state === "scheduled" && h >= c.startHeight) c.state = "minting";
  // core closes a collection the moment it sells out (or when the sale window has passed)
  if (c.state === "minting" && (c.minted >= c.maxSupply || h > c.endHeight)) c.state = "closed";
  if (REVEAL_ON_SELLOUT.has(cid) && c.minted >= c.maxSupply && !soldOutAt.has(cid)) soldOutAt.set(cid, h);
  if (isRevealed(c)) return { ...c, state: "final", badge: "2/2" };
  const soldOut = soldOutAt.get(cid);
  if (soldOut !== undefined && c.state === "closed" && h >= soldOut + 2) return { ...c, state: "revealing" };
  return c;
}

function assertToken(c: Collection, tid: string): void {
  const n = Number(tid);
  if (!Number.isInteger(n) || n < 1 || n > c.minted) throw new NotFoundError(`Token #${tid} has not been minted.`);
}

const provCache = new Map<string, Promise<Provenance & { realSalt: string }>>();

function provenanceOf(cid: string): Promise<Provenance & { realSalt: string }> {
  let p = provCache.get(cid);
  if (!p) {
    p = (async () => {
      const domain = chain.provenanceDomain;
      const sc = await sha256Hex(`mock creator secret ${cid}`);
      const sb = await sha256Hex(`mock beacon secret ${cid}`);
      const entropy = await sha256Hex(`mock entropy ${cid}`);
      const realSalt = await saltOf(domain, cid, sc, sb, entropy);
      return {
        domain,
        chainId: chain.chainId,
        cid,
        creatorCommit: await commitOf(domain, chain.chainId, cid, "creator", sc),
        beaconCommit: await commitOf(domain, chain.chainId, cid, "beacon", sb),
        creatorSecret: sc,
        beaconSecret: sb,
        entropy,
        salt: realSalt,
        badge: "2/2" as const,
        beaconSource: "committed",
        round: 0,
        reserves: cid === "1" ? [{ to: MOCK_ADDRESSES[0], n: 20, height: H0 - 89_000 }] : [],
        realSalt,
      };
    })();
    provCache.set(cid, p);
  }
  return p;
}

async function seedFor(cid: string, tid: string): Promise<string> {
  return seedOf(chain.provenanceDomain, cid, tid, (await provenanceOf(cid)).realSalt);
}

const renderCache = new Map<string, string>();
const CINAR_ENGINE_ID = platformEngineId("cinar");

/** RenderWith (tokenId "0") or a token's TokenURI (its id: Kilim v2, Strata v2, Rubrica v2, Cantiere v2 draw it). */
function render(engineID: string, params: string, seed: string, tokenId = "0"): string {
  const key = `${engineID}\u0000${params}\u0000${seed}\u0000${tokenId}`;
  const hit = renderCache.get(key);
  if (hit) return hit;
  const local = LOCAL_ENGINES[engineID];
  let svg: string;
  if (local) svg = local.svg(seed, params, tokenId);
  // living (not a trusted twin): RenderWith = the sample input at the current height
  else if (engineID === CINAR_ENGINE_ID) svg = cinarSvg({ ...cinarSampleInput(seed), params, height: head() });
  else if (engineID === CONTOUR_ENGINE_ID) svg = contourSvg(seed, params);
  // RenderWith on the upload adapter only ever yields its generic card (CollectionID "0", §7).
  else if (engineID === MOCK_UPLOAD_ENGINE_ID) svg = placeholderSvg("Sinopia Upload");
  else throw new NotFoundError("This engine has no renderer in mock mode.");
  if (renderCache.size > 500) renderCache.clear();
  renderCache.set(key, svg);
  return svg;
}

function traitsFor(engineID: string, params: string, seed: string): Trait[] {
  const local = LOCAL_ENGINES[engineID];
  if (local) return local.traits(seed, params);
  if (engineID === CINAR_ENGINE_ID) return cinarTraitList({ ...cinarSampleInput(seed), params, height: head() });
  if (engineID === MOCK_UPLOAD_ENGINE_ID) return [];
  return contourTraits(seed, params);
}

function placeholderSvg(name: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">` +
    `<rect width="512" height="512" fill="#13171c"/>` +
    `<circle cx="256" cy="232" r="72" fill="none" stroke="#3a434e" stroke-width="2" stroke-dasharray="6 8"/>` +
    `<text x="256" y="360" fill="#9aa3ad" font-family="monospace" font-size="20" text-anchor="middle">${name.replace(/[<&>"]/g, "")} · Unrevealed</text></svg>`
  );
}

/** Stable pseudo-random integer for a key, so owners/listings don't jump between renders. */
function hashInt(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}

function ownerOfSync(cid: string, tid: string): string {
  return ownerOverride.get(`${cid}:${tid}`) ?? MOCK_ADDRESSES[hashInt(`${cid}:${tid}:owner`) % 9]!;
}

function listingOfSync(c: Collection, tid: string): Listing | null {
  const key = `${c.id}:${tid}`;
  if (listingOverride.has(key)) return listingOverride.get(key) ?? null;
  if (c.state !== "final" || hashInt(`${key}:listed`) % 5 !== 0) return null;
  const price = (25 + (hashInt(`${key}:price`) % 140)) * 1_000_000;
  return {
    id: mockListingId(c.id, tid), cid: c.id, tid, seller: ownerOfSync(c.id, tid), price, deposit: chain.listingDepositUgnot,
    moves: 1 + (hashInt(key) % 3), engineFeeBps: c.engineFeeBps,
  };
}

async function card(c: Collection, tid: string): Promise<Card> {
  const listing = listingOfSync(c, tid);
  const owner = ownerOfSync(c.id, tid);
  const store = await storeOf(c);
  return {
    tid,
    owner,
    ownerName: MOCK_USERNAMES[owner] ?? "",
    traits: !isRevealed(c)
      ? [{ trait_type: "Status", value: "Unrevealed" }]
      : store
        ? await uploadTraits(c, store, tid)
        : traitsFor(c.engineID, c.params, await seedFor(c.id, tid)),
    listing: listing ? { id: listing.id, price: listing.price } : null,
  };
}

/** Listing ids are numeric on chain (safe.ParseID); the mock derives them from (cid, tid). */
function mockListingId(cid: string, tid: string): string {
  return String(Number(cid) * 1_000_000 + Number(tid));
}

/** Same stages and outcome shape as the live pipeline; the wallet and the block are simulated. */
// --- engine access policy (sinopia4, I-19): in-memory, like core's defaults ---
// Every registration starts closed; the bootstrap opens genesis, upload and the Katman tool engine.
const policyOverride = new Map<string, EnginePolicy>();
const mockLicences = new Map<string, Map<string, Licence>>(); // engine id -> holder -> licence

const OPEN_BY_DEFAULT = new Set([GENESIS_ENGINE_ID, MOCK_UPLOAD_ENGINE_ID, platformEngineId("katman")]);

function policyOf(id: string): EnginePolicy {
  return policyOverride.get(id) ?? (OPEN_BY_DEFAULT.has(id) ? "open" : "closed");
}

function mustMockEngine(id: string): Engine {
  const e = MOCK_ENGINES.find((x) => x.id === id);
  if (!e) throw new NotFoundError("This engine is not registered.");
  return e;
}

/** The engine record as this profile's core writes it (policy + licence count on sinopia4). */
function withAccess(e: Engine): Engine {
  return chain.coreApi < 4 ? e : { ...e, policy: policyOf(e.id), licences: mockLicences.get(e.id)?.size ?? 0 };
}

/** access.gno createAccess + CreateRefusal, on the mock registry. */
function mockCreateRefusal(id: string, creator: string, params: string): string {
  const e = MOCK_ENGINES.find((x) => x.id === id);
  if (!e) return `unknown engine ${id}`;
  if (!e.claimed) return "engine is not claimed by its author yet";
  if (e.status === "deprecated") return "engine is deprecated";
  if (e.status === "superseded") return `engine is superseded by ${e.supersededBy ?? ""}`;
  const author = e.manifest.author;
  const policy = policyOf(id);
  if (creator !== author && policy === "licensed") {
    const l = mockLicences.get(id)?.get(creator);
    if (!l) return `engine ${id} is licensed: ${creator} holds no licence from its author ${author}`;
    if (l.used >= l.maxCollections) return `the licence of ${creator} on ${id} is used up (${l.used}/${l.maxCollections} collections)`;
  } else if (creator !== author && policy === "closed") {
    return `engine ${id} is closed: only its author ${author} creates collections with it`;
  }
  if (params === "") return "";
  const first = COLLECTIONS.find((c) => c.engineID === id && c.params === params);
  if (first && current(first.id).creator !== creator) {
    return `engine ${id} with these params already backs collection ${first.id} of another creator; choose other params`;
  }
  return "";
}

/** Simulated transactions whose outcome the page did not see yet (?tx=unknown): applied when the hash is looked up again. */
const unresolved = new Map<string, PreparedTx>();

async function simulateSend(p: PreparedTx, onStage: (s: TxStage, hash?: string) => void = () => {}): Promise<TxOutcome> {
  const scenario = mockTx();
  const slow = scenario === "slow" ? 4 : 1;
  onStage("awaiting-signature");
  await delay(900 * slow);
  if (scenario === "reject") throw new WalletError("rejected", "You declined the transaction in Adena. Nothing was signed.");
  const hash = btoa(`mock-${Date.now()}`.padEnd(32, "-")).slice(0, 43) + "=";
  onStage("confirming", hash);
  await delay(1_600 * slow);
  const mintCid = p.plan.messages.find((m) => m.value.func === "Mint")?.value.args[0];
  if (mintCid && scenario === "soldout") throw new TxFailedError(hash, "panic: only 0 tokens left");
  if (mintCid && scenario === "notopen") throw new TxFailedError(hash, `panic: no sale phase is open at height ${head()}`);
  if (mintCid && scenario === "limit") throw new TxFailedError(hash, "panic: wallet cap: 2 per wallet, already minted 2");
  if (scenario === "unknown") {
    unresolved.set(hash, p);
    return { status: "unconfirmed", hash, detail: "Submitted but not seen in a block yet. It may still land — check again before trying a second time." };
  }
  return { status: "confirmed", hash, height: head(), events: applyMock(p) };
}

/** Applies a simulated transaction to the in-memory state; returns the events the realms would emit. */
function applyMock(p: PreparedTx): GnoEvent[] {
  const events: GnoEvent[] = [];
  const caller = p.plan.caller;
  for (const m of p.plan.messages) {
    const [a0 = "", a1 = "", a2 = ""] = m.value.args;
    switch (m.value.func) {
      case "Mint": {
        const n = Number(a1);
        const before = current(a0);
        const first = before.minted + 1;
        const last = Math.min(before.maxSupply, before.minted + n);
        mintedExtra.set(a0, (mintedExtra.get(a0) ?? 0) + (last - first + 1));
        mintedByDemo.set(a0, (mintedByDemo.get(a0) ?? 0) + (last - first + 1));
        for (let t = first; t <= last; t++) ownerOverride.set(`${a0}:${t}`, caller);
        const at = (attrs: Record<string, string>) => Object.entries(attrs).map(([key, value]) => ({ key, value }));
        events.push({ type: "Sale", pkg_path: chain.realms.mint, attrs: at({ cid: a0, buyer: caller, first: String(first), last: String(last), unitPrice: a2 }) });
        if (last >= before.maxSupply && REVEAL_ON_SELLOUT.has(a0) && !soldOutAt.has(a0)) soldOutAt.set(a0, head());
        if (last >= before.maxSupply) events.push({ type: "CollectionState", pkg_path: chain.realms.core, attrs: at({ cid: a0, state: "closed" }) });
        break;
      }
      case "Buy": // market.Buy(cid, tid, expectedPrice)
        ownerOverride.set(`${a0}:${a1}`, caller);
        listingOverride.set(`${a0}:${a1}`, null);
        break;
      case "List":
        listingOverride.set(`${a0}:${a1}`, {
          id: mockListingId(a0, a1), cid: a0, tid: a1, seller: caller, price: Number(a2), deposit: chain.listingDepositUgnot, moves: 1,
          engineFeeBps: current(a0).engineFeeBps,
        });
        break;
      case "Cancel": // market.Cancel(cid, tid)
        listingOverride.set(`${a0}:${a1}`, null);
        break;
      case "TransferFrom": {
        // core.TransferFrom in this core's order: sinopia3 (cid, tid, from, to), sinopia4 (cid, from, to, tid)
        const t = pickArgs(coreCallShapes().transferFrom!, m.value.args);
        ownerOverride.set(`${t.cid}:${t.tid}`, t.to);
        break;
      }
      case "SetEnginePolicy": // core.SetEnginePolicy(id, policy)
        policyOverride.set(a0, a1 as EnginePolicy);
        break;
      case "GrantLicence": {
        // core.GrantLicence(id, holder, maxCollections, feeBps): a re-grant keeps the used count
        const byHolder = mockLicences.get(a0) ?? new Map<string, Licence>();
        const used = byHolder.get(a1)?.used ?? 0;
        byHolder.set(a1, { engine: a0, holder: a1, maxCollections: Number(a2), used, feeBps: Number(m.value.args[3]), grantedHeight: head() });
        mockLicences.set(a0, byHolder);
        break;
      }
      case "RevokeLicence": // core.RevokeLicence(id, holder)
        mockLicences.get(a0)?.delete(a1);
        break;
    }
  }
  return events;
}

export const mockRealms: RealmsApi = {
  mode: "mock",

  height: () => io(head, 20),
  fees: () =>
    io({ createFee: 10_000_000, primaryBps: 250, secondaryBps: 250, treasury: MOCK_ADDRESSES[2], engineCapBps: 500, engineFeeCapBps: 500 }),
  username: (addr) => io(MOCK_USERNAMES[addr] ?? null, 30),

  collections: (offset, limit) => io(() => COLLECTIONS.slice(offset, offset + limit).map((c) => current(c.id))),
  collectionsByCreator: (addr, offset, limit) =>
    io(() => COLLECTIONS.filter((c) => c.creator === addr).slice(offset, offset + limit).map((c) => current(c.id))),
  collection: (cid) => io(() => current(cid)),
  cards: (cid, offset, limit) =>
    io(async () => {
      const c = current(cid);
      const max = smallReaderPages(c.engineID) ? UPLOAD_PAGE.cards : 50; // reader.gno MaxCards / smallPages
      const tids = Array.from({ length: Math.max(0, Math.min(limit, max, c.minted - offset)) }, (_, i) => String(offset + i + 1));
      return Promise.all(tids.map((t) => card(c, t)));
    }),

  traitCounts: (cid) =>
    io(async () => {
      const c = current(cid);
      const counts: Record<string, Record<string, number>> = {};
      if (!isRevealed(c)) return { n: 0, counts };
      const store = await storeOf(c);
      if (store) {
        const all = await Promise.all(Array.from({ length: c.minted }, (_, i) => uploadTraits(c, store, String(i + 1))));
        for (const tr of all.flat()) {
          const byType = (counts[tr.trait_type] ??= {});
          byType[tr.value] = (byType[tr.value] ?? 0) + 1;
        }
        return { n: c.minted, counts };
      }
      const seeds = await Promise.all(Array.from({ length: c.minted }, (_, i) => seedFor(cid, String(i + 1))));
      for (const seed of seeds) {
        for (const tr of traitsFor(c.engineID, c.params, seed)) {
          const byType = (counts[tr.trait_type] ??= {});
          byType[tr.value] = (byType[tr.value] ?? 0) + 1;
        }
      }
      return { n: c.minted, counts };
    }, 150),

  tokenArt: (cid, tid) =>
    io(async () => {
      const c = current(cid);
      assertToken(c, tid);
      if (!isRevealed(c)) return svgToDataUri(placeholderSvg(c.name));
      const store = await storeOf(c);
      if (store) {
        // core.TokenURI: the stored SVG itself, or the certificate SVG for raster / IPFS (§10.1).
        const { a } = await assignment(c, store, tid);
        return svgToDataUri(a.kind === "chain" && a.mime === "image/svg+xml" ? new TextDecoder().decode(a.bytes) : certificateSvg(c.name, tid, a));
      }
      return svgToDataUri(render(c.engineID, c.params, await seedFor(cid, tid), tid));
    }, 95),
  tokenTraits: (cid, tid) =>
    io(async () => {
      const c = current(cid);
      assertToken(c, tid);
      return (await card(c, tid)).traits;
    }),
  tokenState: (cid, tid) =>
    io(() => {
      const c = current(cid);
      assertToken(c, tid);
      const mintHeight = c.startHeight + (hashInt(`${cid}:${tid}:mh`) % Math.max(1, c.endHeight - c.startHeight));
      const moves = ownerOverride.has(`${cid}:${tid}`) ? 2 : hashInt(`${cid}:${tid}`) % 3;
      const lastMoveHeight = moves === 0 ? mintHeight : Math.min(head() - 50, mintHeight + 20_000 + (hashInt(`${cid}:${tid}:lm`) % 40_000));
      return { mintHeight, lastMoveHeight, moves };
    }),
  tokenSeed: (cid, tid) =>
    io(async () => {
      const c = current(cid);
      assertToken(c, tid);
      return isRevealed(c) ? seedFor(cid, tid) : "";
    }),
  balanceOf: (cid, owner) =>
    io(() => {
      const c = current(cid);
      let n = 0;
      for (let t = 1; t <= c.minted; t++) if (ownerOfSync(cid, String(t)) === owner) n++;
      return n;
    }),
  ownerOf: (cid, tid) =>
    io(() => {
      assertToken(current(cid), tid);
      return ownerOfSync(cid, tid);
    }),
  tokenListing: (cid, tid) => io(() => listingOfSync(current(cid), tid)),
  history: (cid, tid) =>
    io(async () => {
      const st = await mockRealms.tokenState(cid, tid);
      const owner = ownerOfSync(cid, tid);
      const first = MOCK_ADDRESSES[hashInt(`${cid}:${tid}:minter`) % 9]!;
      const events: HistoryEvent[] = [{ kind: "mint", height: st.mintHeight, to: st.moves ? first : owner, hash: btoa(`m${cid}${tid}`) }];
      if (st.moves > 0) {
        events.push({ kind: "sale", height: st.lastMoveHeight, from: first, to: owner, price: 42_000_000, hash: btoa(`s${cid}${tid}`) });
      }
      return events.reverse();
    }, 175),

  provenance: (cid) =>
    io(async () => {
      const c = current(cid);
      const { realSalt: _omit, ...p } = await provenanceOf(cid);
      void _omit;
      return isRevealed(c)
        ? p
        : { ...p, creatorSecret: null, beaconSecret: null, salt: null, badge: "pending" as const };
    }),
  renderWith: (engineID, params, seed) => io(() => render(engineID, params, seed), 75),

  engines: (offset, limit) => io(() => MOCK_ENGINES.slice(offset, offset + limit).map(withAccess)),
  engine: (id) => io(() => withAccess(mustMockEngine(id))),
  engineFiles: (pkgPath) => {
    const art = /\/art\/([a-z]+)\/v1$/.exec(pkgPath)?.[1];
    return io(art ? [`${art}.gno`, "gnomod.toml"] : ["contour.gno", "gnomod.toml"]);
  },
  engineFile: (pkgPath, file) =>
    io(() =>
      file === "gnomod.toml"
        ? `module = "${pkgPath}"\ngno = "0.9"\n`
        : pkgPath.includes("genesis")
          ? GENESIS_SOURCE_EXCERPT
          : /\/art\/[a-z]+\/v1$/.test(pkgPath)
            ? `// MOCK — the source of ${pkgPath} is read from the chain (vm/qfile) outside mock mode.\n`
            : CONTOUR_SOURCE,
    ),
  studioTraits: (engineID, params, from, n) =>
    io(async () => {
      const counts: Record<string, Record<string, number>> = {};
      const seeds = await Promise.all(Array.from({ length: n }, (_, i) => studioSeed(from + i)));
      for (const seed of seeds) {
        for (const t of traitsFor(engineID, params, seed)) {
          const byType = (counts[t.trait_type] ??= {});
          byType[t.value] = (byType[t.value] ?? 0) + 1;
        }
      }
      return { n, counts };
    }, 125),

  phases: (cid) => io(() => mockPhases(cid, H0)),
  price: (cid, height) =>
    io(() => {
      const p = activePhase(mockPhases(cid, H0), height);
      return p ? phasePrice(p, height) : -1;
    }, 22),
  eligible: (cid, addr) =>
    io(() => {
      const h = head();
      const p = activePhase(mockPhases(cid, H0), h);
      const used = addr === DEMO_ADDRESS ? (mintedByDemo.get(cid) ?? 0) : 0;
      if (!p) return { phase: null, eligible: false, reason: "No sale phase is open at this block.", remainingCap: 0 };
      const remaining = Math.max(0, p.walletCap - used);
      if (p.kind === "allow" && addr !== DEMO_ADDRESS) {
        return { phase: p.index, eligible: false, reason: "This address is not in the allowlist snapshot.", remainingCap: 0 };
      }
      return remaining > 0
        ? { phase: p.index, eligible: true, reason: p.kind === "allow" ? "In the contributor allowlist." : "Public phase — anyone may mint.", remainingCap: remaining }
        : { phase: p.index, eligible: false, reason: "You have reached this phase’s lifetime cap.", remainingCap: 0 };
    }),
  mintedBy: (cid, addr) => io(addr === DEMO_ADDRESS ? (mintedByDemo.get(cid) ?? 0) : 0),
  balance: (addr) => io(addr === DEMO_ADDRESS ? mockBalanceUgnot() : 0n, 30),
  floor: (cid) =>
    io(() => {
      const c = current(cid);
      if (c.state !== "final") return null;
      const prices = Array.from({ length: Math.min(c.minted, 50) }, (_, i) => listingOfSync(c, String(i + 1))?.price ?? Infinity);
      const f = Math.min(...prices);
      return Number.isFinite(f) ? f : null;
    }),

  approvedFor: () => io(null, 20),
  approvedForAll: () => io(false, 20),
  paused: () => io(false, 20),

  uploadStatus: (cid) =>
    io(async () => {
      const c = current(cid);
      const store = await storeOf(c);
      // upload.Status JSON as the realm writes it, through the live schema
      if (!store) {
        return UploadStatusSchema.parse({ cid, upload: false, state: c.state, store: "", bound: false, ready: false, reason: "not-upload", badge: "computed", settled: false, maxSupply: c.maxSupply, slots: 0 });
      }
      const slots = store.slotEnds.at(-1) ?? 0;
      return UploadStatusSchema.parse({
        cid, upload: true, state: c.state, store: store.id, bound: true, ready: true, reason: "ready", badge: badgeOf(store),
        settled: isRevealed(c), maxSupply: c.maxSupply, slots,
      });
    }, 45),
  setComposition: (cid) =>
    io(async () => {
      const store = await storeOf(current(cid));
      if (!store) throw new NotFoundError("This collection has no uploaded artwork set.");
      return composition(store);
    }),
  uploadStore: (id) => io(async () => storeView(await mustStore(id))),
  storeArtworks: (id, offset, limit) =>
    io(async () => {
      const s = await mustStore(id);
      return s.artworks.slice(offset, offset + Math.min(UPLOAD_PAGE.artworks, limit)).map((a) => artworkView(s, a));
    }),
  tokenArtwork: (cid, tid) =>
    io(async () => {
      const c = current(cid);
      assertToken(c, tid);
      const store = await storeOf(c);
      if (!store) throw new NotFoundError("Not an uploaded collection.");
      // upload.TokenArtwork JSON as the realm writes it, through the live schema
      if (!isRevealed(c)) return TokenArtworkSchema.parse({ collection: cid, tid, revealed: false, ready: false, reason: "ready" });
      const { a, slot, edition } = await assignment(c, store, tid);
      return TokenArtworkSchema.parse({
        collection: cid, tid, revealed: true, ready: true, reason: "ready",
        store: store.id, artwork: a.index, slot, edition, editions: a.editions,
        assignment: store.artworks.length === 1 ? "edition" : "shuffled",
        kind: a.kind, mime: a.mime, mimeType: a.mime, size: a.bytes.length, sha256: a.sha256, digest: "", cid: a.cid,
        uri: a.kind === "chain" ? "" : `ipfs://${a.cid}`, tier: a.tier, tierSource: "creator", title: a.title,
        traits: await uploadTraits(c, store, tid),
      });
    }, 70),
  tokenImage: (cid, tid) =>
    io(async () => {
      const c = current(cid);
      assertToken(c, tid);
      const store = await storeOf(c);
      if (!store || !isRevealed(c)) return "";
      const { a } = await assignment(c, store, tid);
      return a.kind === "chain" ? dataUriOf(a) : "";
    }, 120),
  fetchMedia: (spec, opts) => mockFetchMedia(STORES, spec, opts),
  mediaGateways: mockGatewayHosts,

  // --- core generation reads: answer like the profile's core (chain/coreApi.ts) ---
  coreVersion: () => io(CORE_VERSION_STRING[chain.coreApi]),
  tokenMediaInfo: (cid, tid) =>
    io(async () => {
      if (chain.coreApi < 4) return null;
      const c = current(cid);
      assertToken(c, tid);
      if (!isRevealed(c)) return { source: "placeholder" as const, mime: "" as const, sha256: "", uri: "", bytes: 0 };
      const store = await storeOf(c);
      if (!store) return { source: "svg" as const, mime: "" as const, sha256: "", uri: "", bytes: 0 };
      const { a } = await assignment(c, store, tid);
      return a.kind === "chain"
        ? { source: "data" as const, mime: a.mime, sha256: a.sha256, uri: "", bytes: a.bytes.length }
        : { source: "ipfs" as const, mime: a.mime, sha256: a.sha256, uri: `ipfs://${a.cid}`, bytes: 0 };
    }),
  tokenCard: (cid, tid) =>
    io(async () => {
      const c = current(cid);
      assertToken(c, tid);
      if (!isRevealed(c)) return svgToDataUri(placeholderSvg(c.name));
      const store = await storeOf(c);
      if (store) return svgToDataUri(certificateSvg(c.name, tid, (await assignment(c, store, tid)).a));
      return svgToDataUri(render(c.engineID, c.params, await seedFor(cid, tid), tid));
    }),
  collectionsByEngine: (id, offset, limit) =>
    io(() => (chain.coreApi < 4 ? null : COLLECTIONS.filter((c) => c.engineID === id).slice(offset, offset + limit).map((c) => current(c.id)))),
  reservedFingerprints: () =>
    io(() => (chain.coreApi < 4 ? [] : MOCK_ENGINES.map((e) => ({ name: e.manifest.name.toLowerCase(), fingerprint: e.fingerprint, author: e.manifest.author })))),
  reservation: () => io(null),
  enginePolicy: (id) => io(() => (chain.coreApi < 4 ? null : policyOf(mustMockEngine(id).id))),
  licence: (id, holder) =>
    io(() => {
      if (chain.coreApi < 4) return null;
      mustMockEngine(id);
      const l = mockLicences.get(id)?.get(holder);
      return l ? { ...l } : null;
    }),
  licences: (id, offset, limit) =>
    io(() => {
      if (chain.coreApi < 4) return [];
      mustMockEngine(id);
      const all = [...(mockLicences.get(id)?.values() ?? [])].sort((x, y) => (x.holder < y.holder ? -1 : x.holder > y.holder ? 1 : 0));
      return all.slice(offset, offset + Math.min(50, Math.max(1, limit))).map((l) => ({ ...l }));
    }),
  paramsTaken: (id, params) =>
    io(() => (chain.coreApi < 4 || params === "" ? "" : (COLLECTIONS.find((c) => c.engineID === id && c.params === params)?.id ?? ""))),
  createRefusal: (id, creator, params) => io(() => (chain.coreApi < 4 ? null : mockCreateRefusal(id, creator, params))),

  prepare: async (plan) => {
    const prepared = await prepareTx(plan, { offline: true });
    // the live pipeline's balance check, against the demo wallet (?wallet=poor)
    if (mockWallet() === "poor" && prepared.summary.totalEstimateUgnot > mockBalanceUgnot()) {
      throw new WalletError("insufficient-funds", "The demo wallet holds 1.5 GNOT; this needs more, including the network fee and storage deposit. Nothing was signed.");
    }
    return prepared;
  },
  send: simulateSend,
  confirm: (hash) =>
    io((): TxOutcome => {
      const p = unresolved.get(hash);
      if (!p) return { status: "unconfirmed", hash, detail: "Still not seen in a block (mock)." };
      unresolved.delete(hash);
      return { status: "confirmed", hash, height: head(), events: applyMock(p) };
    }, 600),
};
