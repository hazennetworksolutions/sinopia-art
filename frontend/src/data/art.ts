"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useQuery, type QueryKey } from "@tanstack/react-query";
import { artVerifyQueue, Lru } from "@/chain/artQueue";
import { CORE_API } from "@/chain/coreApi";
import { acquireBlobUrl, blobUrlFor, releaseBlobUrl, subscribeBlobs, verifyDataUri, type MediaResult, type VerifiedMedia } from "@/chain/ipfs";
import { realms } from "@/chain/realms";
import { svgToDataUri } from "@/chain/sanitize";
import type { Collection, Engine, RevealedArtwork } from "@/chain/schemas";
import { isUploadEngine, type Mime, type StorageKind } from "@/chain/upload";
import { chain } from "@/config/chain";
import { GENESIS_ENGINE_ID } from "@/engines/bundled";
import {
  bundledFingerprint,
  engineTrust,
  isBundledEngine,
  localSampleSvg,
  localTokenSvg,
  placeholderSvg,
  reconcileArt,
  reportArtMismatch,
  type ArtView,
  type Trust,
} from "@/engines/localArt";
import { useEngine, useProvenance, useTokenArtwork } from "./hooks";
import { qk } from "./keys";

/**
 * Art hooks: a local render first (bundled, fingerprint-checked engines
 * only), the chain's render in the background, the chain always wins.
 * See engines/localArt.ts for the rules.
 */

const MIN = 60_000;
const FOREVER = Number.POSITIVE_INFINITY;

/**
 * The chain's answer for art that can never change (Final tokens and
 * samples of a trusted, non-living engine), so a revisit in this tab
 * needs no second chain read. Memory only: nothing is persisted.
 */
const immutableArt = new Lru<string, string>(600);

const fingerprintKey = (engineID: string) => [...qk.all(), "bundledFingerprint", engineID] as const;

function useEngineTrust(
  engineID: string | undefined,
  params: string,
  enabled: boolean,
  use: "token" | "sample" = "sample",
): { trust: Trust; record: Engine | undefined } {
  const bundled = Boolean(engineID && isBundledEngine(engineID));
  const fp = useQuery({
    queryKey: fingerprintKey(engineID ?? ""),
    queryFn: () => bundledFingerprint(engineID!),
    enabled: enabled && bundled,
    staleTime: FOREVER,
    gcTime: FOREVER,
  });
  const record = useEngine(enabled && bundled ? engineID : undefined);
  if (!engineID || !bundled) return { trust: "untrusted", record: undefined };
  return { trust: engineTrust(engineID, params, record.data, record.isError || fp.isError, fp.data, use), record: record.data };
}

/**
 * Starts the reads local art depends on (provenance, the genesis registry
 * record, the bundled fingerprint) in parallel with the page's own reads,
 * so the first artwork does not wait for the collection to arrive first.
 */
export function useArtPrefetch(cid: string) {
  useEngineTrust(GENESIS_ENGINE_ID, "", true);
  useProvenance(cid);
}

interface FastArtSpec {
  trust: Trust;
  enabled: boolean;
  priority: number;
  localKey: QueryKey;
  localReady: boolean;
  /** SVG text of the local render, or null when this site cannot say. */
  computeLocal: () => Promise<string | null>;
  chainKey: QueryKey;
  /** The chain's render as a data URI. */
  fetchChain: () => Promise<string>;
  chainStaleTime: number;
  /** Set when the chain's answer can never change (cached in memory). */
  immutableKey: string | null;
  logKey: string;
}

export interface ArtResult extends ArtView {
  refetch: () => void;
  /** Set for uploaded collections only (design §12.3 display states). */
  upload?: UploadArtState;
}

/**
 * - placeholder: before Final (core's placeholder; artworks are not shown, D8)
 * - loading: reading the record or fetching the file
 * - verified: bytes hash to the on-chain sha256 and pass the header check
 * - mismatch: some source served bytes that do not match (red)
 * - invalid: bytes match but are not a valid image of the declared type (red)
 * - unavailable: no configured gateway delivered the file (availability only)
 */
export type UploadPhase = "placeholder" | "loading" | "verified" | "mismatch" | "invalid" | "unavailable";

export interface UploadArtState {
  phase: UploadPhase;
  artwork?: RevealedArtwork;
  storage?: StorageKind;
  /** "chain", "cache" or the gateway host that delivered the verified bytes. */
  source?: string;
  media?: VerifiedMedia;
  detail?: string;
}

function useFastArt(s: FastArtSpec): ArtResult {
  const trusted = s.trust === "trusted";
  const local = useQuery({
    queryKey: s.localKey,
    queryFn: async () => {
      const svg = await s.computeLocal();
      return svg === null ? null : svgToDataUri(svg);
    },
    enabled: s.enabled && trusted && s.localReady,
    staleTime: FOREVER,
    gcTime: 30 * MIN,
    retry: false,
  });
  const remembered = trusted && s.immutableKey ? immutableArt.get(s.immutableKey) : undefined;
  const chainArt = useQuery({
    queryKey: s.chainKey,
    // With a local render on screen the chain read is a background check:
    // queued at low concurrency, visible tiles first.
    queryFn: ({ signal }) => (trusted ? artVerifyQueue.run(s.fetchChain, s.priority, signal) : s.fetchChain()),
    enabled: s.enabled && s.trust !== "unknown" && remembered === undefined,
    staleTime: s.chainStaleTime,
    gcTime: 10 * MIN,
  });

  const chainUri = remembered ?? chainArt.data;
  const localUri = trusted ? local.data : null;
  const view = reconcileArt(localUri, chainUri, remembered ? null : chainArt.error);

  useEffect(() => {
    if (trusted && s.immutableKey && chainArt.data !== undefined) immutableArt.set(s.immutableKey, chainArt.data);
  }, [trusted, s.immutableKey, chainArt.data]);
  useEffect(() => {
    if (view.check === "mismatch" && localUri && view.uri) reportArtMismatch(s.logKey, localUri, view.uri);
  }, [view.check, view.uri, localUri, s.logKey]);

  return { ...view, refetch: () => void chainArt.refetch() };
}

interface ArtOptions {
  enabled?: boolean;
  /** 0 = the page's main artwork, 1 = first screenful, 2 = the rest. */
  priority?: number;
}

/**
 * One token's artwork. Generative: core.TokenURI, drawn locally first when
 * the engine allows it. Uploaded collections: the creator's file, verified
 * against its on-chain sha256 (useUploadArt). Both paths always run their
 * hooks (enabled flags), so the hook order never changes.
 */
export function useTokenArtView(c: Collection | undefined, tid: string, opts: ArtOptions = {}): ArtResult {
  const upload = isUploadEngine(c?.engineID);
  const on = opts.enabled ?? true;
  const kind = useEngineKind(c, on && !upload);
  const media = kind === "media" && c?.state === "final";
  const generative = useGenerativeTokenArt(c, tid, { ...opts, enabled: on && !upload && kind !== "pending" && !media });
  const mediaArt = useMediaTokenArt(c, tid, { ...opts, enabled: on && !upload && media });
  const uploaded = useUploadArt(c, tid, { ...opts, enabled: on && upload });
  if (upload) return uploaded;
  if (media) return mediaArt;
  if (kind === "pending") return { uri: undefined, check: "chain", error: null, refetch: () => {} };
  return generative;
}

/**
 * sinopia3: every non-upload engine is an SVG engine. sinopia4: the engine
 * record says (Manifest.Kind); "pending" while it loads, "svg" if it cannot
 * be read (TokenURI then still answers with an SVG for svg engines).
 */
function useEngineKind(c: Collection | undefined, enabled: boolean): "svg" | "media" | "pending" {
  const v4 = CORE_API >= 4;
  const record = useEngine(enabled && v4 ? c?.engineID : undefined);
  if (!v4 || !enabled || !c) return "svg";
  // Our bundled engines are all SVG engines: no need to wait for the record
  // (which still loads for the trust check) before asking for the art.
  if (isBundledEngine(c.engineID)) return "svg";
  if (record.data) return record.data.manifest.kind === "media" ? "media" : "svg";
  return record.isError ? "svg" : "pending";
}

/**
 * Final token of a sinopia4 media engine (not the platform upload engine):
 * core.TokenMediaInfo says what TokenURI holds. "data" → TokenURI's file,
 * sha256 + size + header checked here (blob: for raster, sanitized SVG);
 * "ipfs" (no on-chain size to check a download against) and every other
 * source → core.TokenCard, the checked SVG card. Before Final the caller
 * uses the SVG path (core's placeholder).
 */
function useMediaTokenArt(c: Collection | undefined, tid: string, { enabled = true }: ArtOptions): ArtResult {
  const on = Boolean(c && tid && enabled);
  const cid = c?.id ?? "";
  const info = useQuery({
    queryKey: qk.tokenPart(cid, tid, "mediaInfo"),
    queryFn: () => realms.tokenMediaInfo(cid, tid),
    enabled: on,
    staleTime: FOREVER,
    gcTime: 10 * MIN,
  });
  const i = info.data ?? null;
  const data = i?.source === "data" ? i : null;
  const media = useQuery({
    queryKey: qk.media(data?.sha256 ?? "", "core", data?.bytes ?? 0, data?.mime ?? "", ""),
    queryFn: async (): Promise<MediaResult> => {
      const d = data!;
      return verifyDataUri(await realms.tokenArt(cid, tid), { sha256: d.sha256, size: d.bytes, mime: d.mime as Mime });
    },
    enabled: Boolean(on && data),
    staleTime: (q) => (q.state.data?.status === "verified" ? FOREVER : MIN),
    gcTime: 10 * MIN,
    retry: 1,
  });
  const card = useQuery({
    queryKey: qk.tokenPart(cid, tid, "card"),
    queryFn: () => realms.tokenCard(cid, tid),
    enabled: Boolean(on && i && !data),
    staleTime: FOREVER,
    gcTime: 10 * MIN,
  });
  const verified = media.data?.status === "verified" ? media.data.media : undefined;
  const blobUrl = useBlobUrl(verified);
  const refetch = () => {
    void info.refetch();
    void media.refetch();
    void card.refetch();
  };
  const error = info.error ?? media.error ?? card.error ?? null;
  if (!on) return { uri: undefined, check: "chain", error: null, refetch };
  if (error) return { uri: undefined, check: "chain", error, refetch };
  if (!i) return { uri: undefined, check: "chain", error: null, refetch };
  if (!data) return { uri: card.data, check: "chain", error: null, refetch };
  const r = media.data;
  if (!r) return { uri: undefined, check: "chain", error: null, refetch, upload: { phase: "loading" } };
  if (r.status !== "verified") {
    return { uri: undefined, check: "chain", error: null, refetch, upload: { phase: r.status, source: "source" in r ? r.source : undefined, detail: r.detail } };
  }
  const uri = r.media.svgDataUri ?? blobUrl;
  return { uri, check: "chain", error: null, refetch, upload: { phase: uri ? "verified" : "loading", source: "chain", media: r.media } };
}

function useGenerativeTokenArt(c: Collection | undefined, tid: string, { enabled = true, priority = 1 }: ArtOptions): ArtResult {
  const on = Boolean(c && tid && enabled);
  const final = c?.state === "final";
  const { trust, record } = useEngineTrust(c?.engineID, c?.params ?? "", on, "token");
  const prov = useProvenance(on && final && trust !== "untrusted" ? c!.id : "");
  const cid = c?.id ?? "";
  return useFastArt({
    trust,
    enabled: on,
    priority,
    localKey: [...qk.tokenPart(cid, tid, "localArt"), c?.state ?? "", c?.name ?? "", c?.minted ?? 0, prov.data?.salt ?? ""],
    localReady: !final || prov.data !== undefined,
    computeLocal: () => localTokenSvg(c!, tid, final ? prov.data : undefined, record?.manifest.maxSVGBytes ?? 0),
    chainKey: [...qk.tokenPart(cid, tid, "art"), final],
    fetchChain: () => realms.tokenArt(cid, tid),
    chainStaleTime: final ? FOREVER : 30_000,
    immutableKey: final ? `${chain.chainId}|${chain.realms.core}|token|${cid}|${tid}` : null,
    logKey: `token ${cid}/${tid}`,
  });
}

/** `core.RenderWith(engineID, params, seed)` (collection covers before the reveal). */
export function useEngineSampleView(
  engineID: string | undefined,
  params: string,
  seed: string,
  { enabled = true, priority = 1 }: ArtOptions = {},
): ArtResult {
  // The upload adapter's RenderWith only yields its generic card (and fails
  // in qeval with store params, by design); never ask the chain for it.
  const upload = isUploadEngine(engineID);
  const on = Boolean(engineID && enabled && !upload);
  const { trust, record } = useEngineTrust(engineID, params, on);
  const id = engineID ?? "";
  const view = useFastArt({
    trust,
    enabled: on,
    priority,
    localKey: [...qk.renderWith(id, params, seed), "local"],
    localReady: true,
    computeLocal: async () => localSampleSvg(id, params, seed, record?.manifest.maxSVGBytes ?? 0),
    chainKey: [...qk.renderWith(id, params, seed), "uri"],
    fetchChain: () => realms.renderWith(id, params, seed).then(svgToDataUri),
    chainStaleTime: FOREVER,
    immutableKey: `${chain.chainId}|${chain.realms.core}|sample|${id}|${params}|${seed}`,
    logKey: `sample ${id} ${seed}`,
  });
  return upload ? { uri: UPLOAD_CARD_URI, check: "chain", error: null, refetch: () => {} } : view;
}

const UPLOAD_CARD_URI = svgToDataUri(placeholderSvg("Sinopia Upload", "Artworks appear after the reveal"));

// ---- uploaded collections ------------------------------------------------------

/** blob: URL for verified raster bytes, revoked (ref-counted) when the last user unmounts. */
function useBlobUrl(media: VerifiedMedia | undefined): string | undefined {
  const sha = media?.bytes ? media.sha256 : null;
  useEffect(() => {
    if (!media?.bytes) return;
    acquireBlobUrl(media);
    return () => releaseBlobUrl(media.sha256);
    // media is keyed by sha; a new object with the same sha is the same file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sha]);
  return useSyncExternalStore(
    subscribeBlobs,
    () => (sha ? blobUrlFor(sha) : undefined),
    () => undefined,
  );
}

function phaseOf(r: MediaResult): UploadPhase {
  return r.status;
}

/**
 * Uploaded art (design §12.3, D8):
 *  - before Final: core's neutral placeholder, drawn locally (no artwork, no read);
 *  - after Final: upload.TokenArtwork → on-chain bytes (upload.TokenImage) or
 *    the IPFS file through the configured gateways → sha256 + header check →
 *    blob: URL (raster) or sanitized data: URI (SVG). Keyed by sha256, so all
 *    editions of one artwork share a single download.
 */
export function useUploadArt(c: Collection | undefined, tid: string, { enabled = true, priority = 1 }: ArtOptions = {}): ArtResult {
  const on = Boolean(c && tid && enabled);
  const final = c?.state === "final";
  const record = useTokenArtwork(c, tid, on && final);
  const art = record.data?.revealed ? record.data : undefined;
  const media = useQuery({
    queryKey: qk.media(art?.sha256 ?? "", art?.kind ?? "", art?.size ?? 0, art?.mime ?? "", art?.cid ?? ""),
    queryFn: async ({ signal }): Promise<MediaResult> => {
      const a = art!;
      if (a.kind === "chain") return verifyDataUri(await realms.tokenImage(c!.id, tid), a);
      return realms.fetchMedia({ cid: a.cid, sha256: a.sha256, size: a.size, mime: a.mime }, { signal, priority });
    },
    enabled: Boolean(on && art),
    // Verified bytes never change; a miss is retried after a minute.
    staleTime: (q) => (q.state.data?.status === "verified" ? FOREVER : MIN),
    gcTime: 10 * MIN,
    retry: 1,
  });
  const verified = media.data?.status === "verified" ? media.data.media : undefined;
  const blobUrl = useBlobUrl(verified);
  const placeholderUri = c && on && !final ? svgToDataUri(placeholderSvg(c.name, "Unrevealed")) : undefined;
  const refetch = () => {
    void record.refetch();
    void media.refetch();
  };

  if (!on) return { uri: undefined, check: "chain", error: null, refetch };
  if (!final) return { uri: placeholderUri, check: "chain", error: null, refetch, upload: { phase: "placeholder" } };
  if (record.error) return { uri: undefined, check: "chain", error: record.error, refetch };
  if (record.data && !record.data.revealed) {
    // Final but the store was never bound (T14): no artwork will ever appear for this token.
    const label = record.data.notReady ? "Not ready" : "Unrevealed";
    return { uri: svgToDataUri(placeholderSvg(c!.name, label)), check: "chain", error: null, refetch, upload: { phase: "placeholder" } };
  }
  if (!art) return { uri: undefined, check: "chain", error: null, refetch, upload: { phase: "loading" } };
  const base = { artwork: art, storage: art.kind };
  if (media.error) return { uri: undefined, check: "chain", error: media.error, refetch, upload: { ...base, phase: "loading" } };
  const r = media.data;
  if (!r) return { uri: undefined, check: "chain", error: null, refetch, upload: { ...base, phase: "loading" } };
  if (r.status !== "verified") {
    return { uri: undefined, check: "chain", error: null, refetch, upload: { ...base, phase: phaseOf(r), source: "source" in r ? r.source : undefined, detail: r.detail } };
  }
  const uri = r.media.svgDataUri ?? blobUrl;
  return { uri, check: "chain", error: null, refetch, upload: { ...base, phase: uri ? "verified" : "loading", source: r.source, media: r.media } };
}
