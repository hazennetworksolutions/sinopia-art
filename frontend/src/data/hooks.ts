"use client";

import { useInfiniteQuery, useQueries, useQuery } from "@tanstack/react-query";
export type { IpfsProbe } from "@/chain/ipfsProbe";
import { realms } from "@/chain/realms";
import type { Collection } from "@/chain/schemas";
import { isAddress } from "@/chain/gnoValue";
import { isUploadEngine, smallReaderPages, UPLOAD_PAGE, type StorageBadgeKind } from "@/chain/upload";
import { probeStoreIpfs } from "@/chain/ipfsProbe";
import { hasCore4Reads } from "@/chain/coreApi";
import { pollDelay } from "@/chain/mintFlow";
import { ownedCards } from "@/chain/owned";
import { blockMs, measureBlockMs } from "@/chain/blockTime";
import { qk } from "./keys";

/**
 * Query hooks. Pages never call `realms` directly; they compose these.
 * Immutable data (final, non-living art; engine source) is cached forever,
 * live data (height, prices, listings) is short-lived.
 */

const MIN = 60_000;
const FOREVER = Number.POSITIVE_INFINITY;

export function useHeight() {
  return useQuery({
    queryKey: qk.height(),
    queryFn: () => realms.height(),
    // backs off while the nodes fail (4 s → 8 s → … ≤ 60 s); hidden tabs do not poll (TanStack default)
    refetchInterval: (q) => pollDelay(4_000, q.state.fetchFailureCount, 60_000),
    staleTime: 3_000,
  });
}

/** The measured block time (ms); the profile's average until the first measurement. Refreshed every 10 minutes. */
export function useBlockMs(): number {
  const q = useQuery({ queryKey: ["blockMs"], queryFn: () => measureBlockMs(), staleTime: 10 * MIN, refetchInterval: 10 * MIN, retry: 1 });
  return q.data ?? blockMs();
}

export function useFees() {
  return useQuery({ queryKey: qk.fees(), queryFn: () => realms.fees(), staleTime: 10 * MIN });
}

export function useUsername(addr: string | null | undefined) {
  return useQuery({
    queryKey: qk.username(addr ?? ""),
    queryFn: () => realms.username(addr!),
    enabled: Boolean(addr && isAddress(addr)),
    staleTime: 10 * MIN,
    retry: false,
  });
}

export function useCollections() {
  return useQuery({ queryKey: qk.collections(0, 50), queryFn: () => realms.collections(0, 50), staleTime: MIN });
}

export function useCollection(cid: string) {
  return useQuery({
    queryKey: qk.collection(cid),
    queryFn: () => realms.collection(cid),
    enabled: Boolean(cid),
    staleTime: 15_000,
    refetchInterval: (q) => (q.state.data && q.state.data.state !== "final" ? pollDelay(8_000, q.state.fetchFailureCount, 60_000) : false),
  });
}

const CARD_PAGE = 24;

export function useCards(c: Collection | undefined) {
  // uploaded and Katman kit collections: the reader serves at most 20 cards per call (upload review M1, reader smallPages)
  const per = smallReaderPages(c?.engineID) ? UPLOAD_PAGE.cards : CARD_PAGE;
  return useInfiniteQuery({
    queryKey: qk.cards(c?.id ?? ""),
    queryFn: ({ pageParam }) => realms.cards(c!.id, pageParam, per),
    initialPageParam: 0,
    getNextPageParam: (_last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.length, 0);
      return c && loaded < c.minted ? loaded : undefined;
    },
    enabled: Boolean(c && c.minted > 0),
    staleTime: 30_000,
  });
}

export function useTraitCounts(c: Collection | undefined) {
  return useQuery({
    queryKey: qk.traitCounts(c?.id ?? ""),
    queryFn: () => realms.traitCounts(c!.id),
    enabled: Boolean(c && c.state === "final"),
    staleTime: c?.state === "final" ? FOREVER : MIN,
  });
}

/** Chain art for one token. Final art of a non-living engine never changes. */
export function useTokenArt(c: Collection | undefined, tid: string, enabled = true) {
  return useQuery({
    queryKey: [...qk.tokenPart(c?.id ?? "", tid, "art"), c?.state === "final"],
    queryFn: () => realms.tokenArt(c!.id, tid),
    enabled: Boolean(c && tid && enabled),
    staleTime: c?.state === "final" ? FOREVER : 30_000,
    gcTime: 10 * MIN,
  });
}

export function useTokenDetail(cid: string, tid: string) {
  const enabled = Boolean(cid && tid);
  const traits = useQuery({
    queryKey: qk.tokenPart(cid, tid, "traits"),
    queryFn: () => realms.tokenTraits(cid, tid),
    enabled,
    staleTime: MIN,
  });
  const state = useQuery({
    queryKey: qk.tokenPart(cid, tid, "state"),
    queryFn: () => realms.tokenState(cid, tid),
    enabled,
    staleTime: 15_000,
  });
  const owner = useQuery({
    queryKey: qk.tokenPart(cid, tid, "owner"),
    queryFn: () => realms.ownerOf(cid, tid),
    enabled,
    staleTime: 15_000,
  });
  const listing = useQuery({
    queryKey: qk.tokenPart(cid, tid, "listing"),
    queryFn: () => realms.tokenListing(cid, tid),
    enabled,
    staleTime: 10_000,
  });
  return { traits, state, owner, listing };
}

export function useHistory(cid: string, tid: string, sinceHeight: number | undefined) {
  return useQuery({
    queryKey: qk.tokenPart(cid, tid, "history"),
    queryFn: () => realms.history(cid, tid, sinceHeight!),
    enabled: Boolean(cid && tid && sinceHeight),
    staleTime: MIN,
    retry: 1,
  });
}

export function useProvenance(cid: string) {
  return useQuery({
    queryKey: qk.provenance(cid),
    queryFn: () => realms.provenance(cid),
    enabled: Boolean(cid),
    staleTime: 30_000,
  });
}

/**
 * Whether a committed-beacon collection already has the platform beacon's commitment. Core refuses every
 * mint (and reserve) until it does; polled every 10 s while it is missing (scripts/beacon/ commits on launch).
 * Not applicable (no wait) for collections without the committed beacon.
 */
export function useBeaconCommitment(c: Collection) {
  const committed = c.beaconSource === "committed";
  return useQuery({
    queryKey: qk.provenance(c.id),
    queryFn: () => realms.provenance(c.id),
    enabled: committed,
    staleTime: 10_000,
    refetchInterval: (q) => (q.state.data && !q.state.data.beaconCommit ? 10_000 : false),
  });
}

export function useEngines() {
  return useQuery({ queryKey: qk.engines(), queryFn: () => realms.engines(0, 50), staleTime: 5 * MIN });
}

export function useEngine(id: string | undefined) {
  return useQuery({
    queryKey: qk.engine(id ?? ""),
    queryFn: () => realms.engine(id!),
    enabled: Boolean(id),
    staleTime: 5 * MIN,
  });
}

export function useEngineFiles(pkg: string | undefined) {
  return useQuery({
    queryKey: qk.engineFiles(pkg ?? ""),
    queryFn: () => realms.engineFiles(pkg!),
    enabled: Boolean(pkg),
    staleTime: FOREVER,
  });
}

export function useEngineFile(pkg: string | undefined, file: string | undefined) {
  return useQuery({
    queryKey: qk.engineFile(pkg ?? "", file ?? ""),
    queryFn: () => realms.engineFile(pkg!, file!),
    enabled: Boolean(pkg && file),
    staleTime: FOREVER,
  });
}

export function useStudioTraits(engineID: string | undefined, params: string, from: number, n: number) {
  return useQuery({
    queryKey: qk.studioTraits(engineID ?? "", params, from, n),
    queryFn: () => realms.studioTraits(engineID!, params, from, n),
    enabled: Boolean(engineID),
    staleTime: FOREVER,
    placeholderData: (prev) => prev,
  });
}

/** `core.RenderWith` on the node — the chain's own rendering of a seed. */
export function useRenderWith(engineID: string | undefined, params: string, seed: string | undefined, enabled = true) {
  return useQuery({
    queryKey: qk.renderWith(engineID ?? "", params, seed ?? ""),
    queryFn: () => realms.renderWith(engineID!, params, seed!),
    enabled: Boolean(engineID && seed && enabled),
    staleTime: FOREVER,
    retry: 1,
  });
}

// ---- engine access policy (sinopia4, I-19) -----------------------------------
// On a sinopia3 profile these never read the chain (no policy there).

/** `core.EnginePolicy(id)`; the engine JSON carries it too (Engine.policy). */
export function useEnginePolicy(engineID: string | undefined) {
  return useQuery({
    queryKey: qk.enginePolicy(engineID ?? ""),
    queryFn: () => realms.enginePolicy(engineID!),
    enabled: Boolean(engineID && hasCore4Reads()),
    staleTime: 30_000,
  });
}

/** `core.Licence(id, holder)`: the holder's licence on the engine, or null. */
export function useLicence(engineID: string | undefined, holder: string | null | undefined) {
  return useQuery({
    queryKey: qk.licence(engineID ?? "", holder ?? ""),
    queryFn: () => realms.licence(engineID!, holder!),
    enabled: Boolean(engineID && holder && isAddress(holder) && hasCore4Reads()),
    staleTime: 30_000,
  });
}

/** `core.Licences(id, offset, limit)`: one page of the engine's licences. */
export function useLicences(engineID: string | undefined, offset: number, limit: number, enabled = true) {
  return useQuery({
    queryKey: qk.licences(engineID ?? "", offset, limit),
    queryFn: () => realms.licences(engineID!, offset, limit),
    enabled: Boolean(engineID && enabled && hasCore4Reads()),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });
}

/**
 * `core.CreateRefusal(id, creator, params)`: "" when CreateCollection's engine
 * gates would let `creator` create with these params now, else core's text.
 * Not read without a wallet (the policy alone is shown then) or on sinopia3.
 */
export function useCreateRefusal(engineID: string | undefined, creator: string | null | undefined, params: string) {
  return useQuery({
    queryKey: qk.createRefusal(engineID ?? "", creator ?? "", params),
    queryFn: () => realms.createRefusal(engineID!, creator!, params),
    enabled: Boolean(engineID && creator && isAddress(creator) && hasCore4Reads()),
    staleTime: 15_000,
    placeholderData: (prev) => prev,
  });
}

export function usePhases(cid: string) {
  return useQuery({
    queryKey: qk.phases(cid),
    queryFn: () => realms.phases(cid),
    enabled: Boolean(cid),
    staleTime: MIN,
  });
}

export function useEligibility(cid: string, addr: string | undefined, proof = "") {
  return useQuery({
    queryKey: [...qk.eligible(cid, addr ?? ""), proof],
    queryFn: () => realms.eligible(cid, addr!, proof),
    enabled: Boolean(cid && addr),
    staleTime: 10_000,
  });
}

export function useMintedBy(cid: string, addr: string | undefined) {
  return useQuery({
    queryKey: qk.mintedBy(cid, addr ?? ""),
    queryFn: () => realms.mintedBy(cid, addr!),
    enabled: Boolean(cid && addr),
    staleTime: 10_000,
  });
}

/** Spendable balance of the connected account (for the cost box); null when it could not be read. */
export function useBalance(addr: string | undefined) {
  return useQuery({
    queryKey: qk.balance(addr ?? ""),
    queryFn: () => realms.balance(addr!),
    enabled: Boolean(addr && isAddress(addr)),
    staleTime: 15_000,
    retry: 1,
  });
}

export const RECENT_MINTS = 8;

/**
 * The last few minted tokens (tid + owner), for the mint page's "recent
 * mints" strip: one `reader.Cards` page at the end of the collection, read
 * again only when `minted` changes (the collection itself is already polled).
 * Before Final no token can move (I-11), so the owner is the minter.
 */
export function useRecentMints(c: Collection | undefined) {
  const minted = c?.minted ?? 0;
  const offset = Math.max(0, minted - RECENT_MINTS);
  return useQuery({
    queryKey: [...qk.cards(c?.id ?? ""), "recent", minted],
    queryFn: () => realms.cards(c!.id, offset, RECENT_MINTS),
    enabled: Boolean(c && minted > 0),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
    retry: 1,
  });
}

export function useFloor(cid: string) {
  return useQuery({
    queryKey: qk.floor(cid),
    queryFn: () => realms.floor(cid),
    enabled: Boolean(cid),
    staleTime: 30_000,
  });
}

/** Several RenderWith calls at once (hero grid, Studio chain previews). */
export function useRenderMany(engineID: string | undefined, params: string, seeds: string[], enabled = true) {
  return useQueries({
    queries: seeds.map((seed) => ({
      queryKey: qk.renderWith(engineID ?? "", params, seed),
      queryFn: () => realms.renderWith(engineID!, params, seed),
      enabled: Boolean(engineID && enabled),
      staleTime: FOREVER,
      retry: 0,
    })),
  });
}

/** `core.RenderWith(engine, params, seed)` for (engine, seed) pairs, e.g. one engine per hero tile. */
export function useRenderPairs(pairs: readonly { engineID: string; seed: string }[], params: string, enabled = true) {
  return useQueries({
    queries: pairs.map(({ engineID, seed }) => ({
      queryKey: qk.renderWith(engineID, params, seed),
      queryFn: () => realms.renderWith(engineID, params, seed),
      enabled: Boolean(engineID && seed && enabled),
      staleTime: FOREVER,
      retry: 0,
    })),
  });
}

/** `mint.Price(cid, height)` — the chain's own answer for the unit price at a block. */
export function usePrice(cid: string, height: number | undefined, enabled = true) {
  return useQuery({
    queryKey: [...qk.phases(cid), "price", height ?? 0],
    queryFn: () => realms.price(cid, height!),
    enabled: Boolean(cid && height && enabled),
    staleTime: FOREVER,
    placeholderData: (prev) => prev,
  });
}

// ---- uploaded collections ----------------------------------------------------

/** True for collections of the platform's configured upload engine (local check, no read). */
export function isUploadCollection(c: Pick<Collection, "engineID"> | undefined): boolean {
  return isUploadEngine(c?.engineID);
}

/** `upload.Status`: readiness and storage badge. Only read for upload collections. */
export function useUploadStatus(c: Collection | undefined) {
  const upload = isUploadCollection(c);
  return useQuery({
    queryKey: qk.uploadStatus(c?.id ?? ""),
    queryFn: () => realms.uploadStatus(c!.id),
    enabled: Boolean(c && upload),
    // Binding can only change while core says Draft; after that the status is settled.
    staleTime: c?.state === "final" ? 10 * MIN : c?.state === "draft" ? 15_000 : MIN,
    retry: 1,
  });
}

/**
 * Storage badge for any collection: "computed" for generative engines
 * without a read, the adapter's answer for upload collections, undefined
 * while it loads, and "unbound" (red) when the status cannot be read.
 */
export function useStorageBadge(c: Collection | undefined): { kind: StorageBadgeKind | undefined; status: ReturnType<typeof useUploadStatus> } {
  const status = useUploadStatus(c);
  if (!c) return { kind: undefined, status };
  if (!isUploadCollection(c)) return { kind: "computed", status };
  if (status.data) return { kind: status.data.ready ? status.data.badge : "unbound", status };
  return { kind: status.isError ? "unbound" : undefined, status };
}

/** `upload.SetComposition`: tier counts and odds of the sealed set (immutable). */
export function useSetComposition(c: Collection | undefined) {
  return useQuery({
    queryKey: qk.setComposition(c?.id ?? ""),
    queryFn: () => realms.setComposition(c!.id),
    enabled: Boolean(c && isUploadCollection(c)),
    staleTime: FOREVER,
    retry: 1,
  });
}

/** `assets.Store`: header of a (sealed) store. */
export function useUploadStore(storeID: string | null | undefined) {
  return useQuery({
    queryKey: qk.uploadStore(storeID ?? ""),
    queryFn: () => realms.uploadStore(storeID!),
    enabled: Boolean(storeID),
    staleTime: 10 * MIN,
    retry: 1,
  });
}

/** `upload.TokenArtwork`: which artwork a token got. Only read after Final (D8). */
export function useTokenArtwork(c: Collection | undefined, tid: string, enabled = true) {
  const final = c?.state === "final";
  return useQuery({
    queryKey: qk.tokenArtwork(c?.id ?? "", tid),
    queryFn: () => realms.tokenArtwork(c!.id, tid),
    enabled: Boolean(c && tid && enabled && final && isUploadCollection(c)),
    staleTime: FOREVER,
    gcTime: 10 * MIN,
  });
}

// ---- pre-sale IPFS probe (upload review L2) -------------------------------------

/**
 * Before the reveal, checks a bounded sample of the store's IPFS files
 * (chain/ipfsProbe.ts). Nothing is shown (D8); this is a live check by this
 * site, repeated at most every 10 minutes. The chain cannot check IPFS
 * availability.
 */
export function useIpfsProbe(c: Collection | undefined, storeID: string | undefined, enabled = true) {
  const store = useUploadStore(storeID);
  const s = store.data;
  return useQuery({
    queryKey: qk.ipfsProbe(storeID ?? ""),
    enabled: Boolean(enabled && c && isUploadCollection(c) && c.state !== "final" && s && s.ipfsN > 0),
    staleTime: 10 * MIN,
    retry: 0,
    queryFn: ({ signal }) => probeStoreIpfs(realms, storeID!, s!.artworks, s!.ipfsN, signal),
  });
}

/**
 * The tokens `owner` holds, per collection: core.BalanceOf on every launched
 * collection, then the cards of the collections where it is > 0. `pending`
 * while balances or cards are still loading.
 */
export function useOwned(owner: string | undefined) {
  const all = useCollections();
  const live = (all.data ?? []).filter((c) => c.state !== "draft" && c.minted > 0);
  const on = Boolean(owner && isAddress(owner));
  const balances = useQueries({
    queries: live.map((c) => ({
      queryKey: qk.heldCount(c.id, owner ?? ""),
      queryFn: () => realms.balanceOf(c.id, owner!),
      enabled: on,
      staleTime: 30_000,
    })),
  });
  const held = live.map((c, i) => ({ c, balance: balances[i]?.data ?? 0 })).filter((x) => x.balance > 0);
  const cards = useQueries({
    queries: held.map(({ c, balance }) => ({
      queryKey: qk.owned(c.id, owner ?? "", balance),
      queryFn: () => ownedCards(c, owner!, balance, (cid, offset, limit) => realms.cards(cid, offset, limit)),
      enabled: on,
      staleTime: 30_000,
    })),
  });
  return {
    groups: held.map((h, i) => ({ ...h, cards: cards[i]?.data, error: cards[i]?.error ?? null })),
    pending: all.isPending || balances.some((b) => b.isPending) || cards.some((c) => c.isPending),
    error: all.error ?? balances.find((b) => b.error)?.error ?? null,
  };
}
