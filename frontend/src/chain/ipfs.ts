import type { IpfsGateway } from "@/config/chain";
import { createTaskQueue } from "./artQueue";
import { parseCidV1, CODEC_RAW } from "./cid";
import { sha256Hex } from "./provenance";
import { sanitizeSvg, svgToDataUri } from "./sanitize";
import { checkImage, decodeDataUri, isImageError, MAX_IPFS_BYTES, MAX_ONCHAIN_SVG_BYTES, svgDims, type Mime } from "./upload";

/**
 * Fetch-and-verify for uploaded artworks (design §12.3).
 *
 * - Gateways from the chain profile, tried in order (recently bad ones last),
 *   at most 4 artwork fetches in flight, lazy (callers start it in view).
 * - Raw CIDs: GET /ipfs/<cid>?format=raw, Accept application/vnd.ipld.raw;
 *   UnixFS: GET /ipfs/<cid> (not from trustless-only gateways).
 * - AbortController: 10 s to the first body byte, 30 s in total; the stream
 *   is aborted as soon as it exceeds the on-chain size.
 * - sha256 (WebCrypto) must equal the on-chain value, then the header is
 *   sniffed with the chain's rules (same MIME, ≤ 4096 px). A mismatch marks
 *   the gateway bad and the next one is tried.
 * - Display: raster bytes become a blob: URL (useBlobUrl, revoked on
 *   unmount); SVG is sanitized into a data: URI and never becomes a blob
 *   (a blob of SVG would run script if opened as a document here).
 * - Verified bytes are kept in Cache Storage keyed by sha256 (immutable);
 *   hits are re-hashed before use.
 * - Gateway URLs never reach <img src>; requests carry no credentials and
 *   no referrer.
 */

export const FIRST_BYTE_MS = 10_000;
export const TOTAL_MS = 30_000;
export const CONCURRENCY = 4;
const BAD_GATEWAY_MS = 10 * 60_000;
const CACHE_NAME = "sinopia-media-v1";

export interface MediaSpec {
  /** IPFS CIDv1 (raw or dag-pb). */
  cid: string;
  /** On-chain sha256 of the file bytes. */
  sha256: string;
  /** On-chain size in bytes. */
  size: number;
  /** On-chain MIME. */
  mime: Mime;
}

export interface VerifiedMedia {
  mime: Mime;
  sha256: string;
  size: number;
  width: number;
  height: number;
  /** Raster bytes (shown through a blob: URL); null for SVG. */
  bytes: Uint8Array | null;
  /** Sanitized data:image/svg+xml URI; null for raster. */
  svgDataUri: string | null;
}

export type MediaResult =
  | { status: "verified"; media: VerifiedMedia; source: string; cached: boolean }
  /** Some gateway served bytes that do not hash to the on-chain value (red). */
  | { status: "mismatch"; source: string; detail: string }
  /** The bytes hash correctly but are not a valid image of the declared type (red). */
  | { status: "invalid"; source: string; detail: string }
  /** No configured gateway delivered the file in time (availability, not integrity). */
  | { status: "unavailable"; detail: string };

export class MediaInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MediaInvalidError";
  }
}

// ---- verification shared by chain and IPFS bytes ---------------------------

/**
 * Checks bytes against the on-chain record: exact size, sha256, then the
 * header (same MIME, dims 1..4096, media.CheckImage rules). SVG: on-chain
 * files are held to AssertSVG (they passed it at upload); IPFS SVG is not
 * checked by the chain, so it only has to survive the display sanitizer
 * (D5 "svg sanitized on display"). Throws MediaInvalidError / HeaderError.
 */
export async function verifyBytes(
  bytes: Uint8Array,
  spec: Pick<MediaSpec, "sha256" | "size" | "mime">,
  { strictSvg = false }: { strictSvg?: boolean } = {},
): Promise<VerifiedMedia> {
  if (bytes.length !== spec.size) throw new MediaInvalidError(`size ${bytes.length} B, chain says ${spec.size} B`);
  const sha = await sha256Hex(bytes);
  if (sha !== spec.sha256) throw new MediaInvalidError(`sha256 ${sha.slice(0, 12)}… ≠ on-chain ${spec.sha256.slice(0, 12)}…`);
  return describeVerified(bytes, spec.mime, sha, strictSvg);
}

class HeaderError extends Error {}

function describeVerified(bytes: Uint8Array, mime: Mime, sha: string, strictSvg: boolean): VerifiedMedia {
  if (mime === "image/svg+xml") {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (strictSvg) checkImage(mime, bytes, MAX_ONCHAIN_SVG_BYTES);
    } catch (e) {
      if (isImageError(e)) throw new HeaderError(e.message);
      throw new HeaderError("svg: invalid UTF-8");
    }
    const clean = sanitizeSvg(text);
    if (!clean.ok) throw new HeaderError(`svg: ${clean.reason}`);
    const [width, height] = svgDims(text);
    return { mime, sha256: sha, size: bytes.length, width, height, bytes: null, svgDataUri: svgToDataUri(clean.svg) };
  }
  let info;
  try {
    info = checkImage(mime, bytes);
  } catch (e) {
    if (isImageError(e)) throw new HeaderError(e.message);
    throw e;
  }
  return { mime, sha256: sha, size: bytes.length, width: info.width, height: info.height, bytes, svgDataUri: null };
}

/** An on-chain artwork (`upload.TokenImage` data URI) verified like gateway bytes. */
export async function verifyDataUri(uri: string, spec: Pick<MediaSpec, "sha256" | "size" | "mime">): Promise<MediaResult> {
  const d = decodeDataUri(uri);
  if (!d) return { status: "invalid", source: "chain", detail: "the chain returned no image data URI" };
  if (d.mime !== spec.mime) return { status: "invalid", source: "chain", detail: `data URI is ${d.mime}, record says ${spec.mime}` };
  try {
    // On-chain SVG passed AssertSVG ≤ 16 KiB at upload; re-checked here, and the display sanitizer runs anyway.
    return { status: "verified", media: await verifyBytes(d.bytes, spec, { strictSvg: true }), source: "chain", cached: false };
  } catch (e) {
    if (e instanceof MediaInvalidError) return { status: "mismatch", source: "chain", detail: e.message };
    if (e instanceof HeaderError) return { status: "invalid", source: "chain", detail: e.message };
    throw e;
  }
}

// ---- gateways ------------------------------------------------------------------

const badUntil = new Map<string, number>();

export function gatewayHost(g: IpfsGateway): string {
  return new URL(g.url).host;
}

/** URL for one gateway, or null when it cannot serve this CID kind. */
export function gatewayUrl(g: IpfsGateway, cid: string, raw: boolean): string | null {
  if (!raw && g.trustless) return null;
  const u = new URL(g.url);
  const q = raw ? "?format=raw" : "";
  return g.style === "subdomain" ? `${u.protocol}//${cid}.ipfs.${u.host}/${q}` : `${u.origin}/ipfs/${cid}${q}`;
}

function orderGateways(gateways: readonly IpfsGateway[], now: number): IpfsGateway[] {
  const good = gateways.filter((g) => (badUntil.get(g.url) ?? 0) <= now);
  const bad = gateways.filter((g) => (badUntil.get(g.url) ?? 0) > now);
  return [...good, ...bad];
}

export function resetGatewayHealth(): void {
  badUntil.clear();
}

export class TimeoutError extends Error {}
export class TooLargeError extends Error {}

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Streams one gateway response with the byte cap and both timeouts (first
 * byte, total); the caller's signal is chained. Throws TimeoutError,
 * TooLargeError, an "HTTP <status>" Error, or the network error. Shared by
 * `fetchVerified` and the wizard's two-gateway pre-seal check
 * (components/create/lib/gateway.ts), which passes `noStore`.
 */
export async function fetchGatewayBytes(
  fetchFn: FetchFn,
  url: string,
  raw: boolean,
  cap: number,
  outer: AbortSignal | undefined,
  timing: { firstByteMs: number; totalMs: number },
  opts: { noStore?: boolean } = {},
): Promise<Uint8Array> {
  const ctl = new AbortController();
  const abortFromOuter = () => ctl.abort(outer?.reason);
  if (outer?.aborted) throw outer.reason;
  outer?.addEventListener("abort", abortFromOuter, { once: true });
  const first = setTimeout(() => ctl.abort(new TimeoutError("no first byte within 10 s")), timing.firstByteMs);
  const total = setTimeout(() => ctl.abort(new TimeoutError("not complete within 30 s")), timing.totalMs);
  try {
    const res = await fetchFn(url, {
      signal: ctl.signal,
      headers: raw ? { Accept: "application/vnd.ipld.raw" } : {},
      credentials: "omit",
      referrerPolicy: "no-referrer",
      mode: "cors",
      redirect: "follow",
      ...(opts.noStore ? { cache: "no-store" as const } : {}),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const declared = Number(res.headers.get("content-length") ?? "");
    if (Number.isFinite(declared) && declared > cap) throw new TooLargeError(`gateway announces ${declared} B`);
    if (!res.body) {
      const buf = new Uint8Array(await res.arrayBuffer());
      clearTimeout(first);
      if (buf.length > cap) throw new TooLargeError(`more than ${cap} B`);
      return buf;
    }
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let n = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        clearTimeout(first);
        if (done) break;
        n += value.length;
        if (n > cap) throw new TooLargeError(`more than ${cap} B`);
        parts.push(value);
      }
    } catch (e) {
      void reader.cancel().catch(() => {});
      throw e;
    }
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  } catch (e) {
    // An abort reports the reason we gave it (timeout) or the caller's.
    if (ctl.signal.aborted && ctl.signal.reason instanceof TimeoutError) throw ctl.signal.reason;
    throw e;
  } finally {
    clearTimeout(first);
    clearTimeout(total);
    outer?.removeEventListener("abort", abortFromOuter);
  }
}

// ---- Cache Storage (immutable by sha256) ----------------------------------

const cacheKey = (sha: string) => `https://media.sinopia.invalid/sha256/${sha}`;

async function openCache(): Promise<Cache | null> {
  try {
    return typeof caches !== "undefined" ? await caches.open(CACHE_NAME) : null;
  } catch {
    return null;
  }
}

async function cacheGet(sha: string): Promise<Uint8Array | null> {
  const c = await openCache();
  if (!c) return null;
  try {
    const hit = await c.match(cacheKey(sha));
    return hit ? new Uint8Array(await hit.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

async function cachePut(sha: string, bytes: Uint8Array): Promise<void> {
  const c = await openCache();
  if (!c) return;
  try {
    await c.put(cacheKey(sha), new Response(bytes as BodyInit, { headers: { "content-type": "application/octet-stream" } }));
  } catch {
    // quota or private mode: not cached, nothing else changes
  }
}

// ---- the public entry point ---------------------------------------------

export interface FetchDeps {
  gateways: readonly IpfsGateway[];
  fetch?: FetchFn;
  /** Cache Storage on/off (off in tests and mock mode). */
  cache?: boolean;
  signal?: AbortSignal;
  /** Lower first (0 = the page's main artwork). */
  priority?: number;
  timing?: { firstByteMs: number; totalMs: number };
}

const queue = createTaskQueue(CONCURRENCY);

export async function fetchVerified(spec: MediaSpec, deps: FetchDeps): Promise<MediaResult> {
  let raw: boolean;
  try {
    const parsed = parseCidV1(spec.cid);
    raw = parsed.codec === CODEC_RAW;
    // A raw CID's digest is the file's sha256 (assets/v1 checks this on chain; re-checked here).
    if (raw && parsed.digestHex !== spec.sha256) return { status: "invalid", source: "chain", detail: "raw CID does not match the on-chain sha256" };
  } catch (e) {
    return { status: "invalid", source: "chain", detail: (e as Error).message };
  }
  if (!Number.isSafeInteger(spec.size) || spec.size < 1 || spec.size > MAX_IPFS_BYTES) {
    return { status: "invalid", source: "chain", detail: "size out of range" };
  }

  if (deps.cache) {
    const hit = await cacheGet(spec.sha256);
    if (hit) {
      try {
        return { status: "verified", media: await verifyBytes(hit, spec), source: "cache", cached: true };
      } catch {
        // stale or corrupted entry: fall through to the gateways
      }
    }
  }

  const fetchFn = deps.fetch ?? ((u, i) => globalThis.fetch(u, i));
  const timing = deps.timing ?? { firstByteMs: FIRST_BYTE_MS, totalMs: TOTAL_MS };
  return queue.run(
    async () => {
      const failures: string[] = [];
      let mismatch: { source: string; detail: string } | null = null;
      for (const g of orderGateways(deps.gateways, Date.now())) {
        const url = gatewayUrl(g, spec.cid, raw);
        if (!url) continue;
        const host = gatewayHost(g);
        let bytes: Uint8Array;
        try {
          bytes = await fetchGatewayBytes(fetchFn, url, raw, spec.size, deps.signal, timing);
        } catch (e) {
          if (deps.signal?.aborted) throw e;
          if (e instanceof TooLargeError) {
            badUntil.set(g.url, Date.now() + BAD_GATEWAY_MS);
            mismatch ??= { source: host, detail: `${host}: ${e.message}` };
          } else {
            failures.push(`${host}: ${(e as Error).message || "network error"}`);
          }
          continue;
        }
        try {
          const media = await verifyBytes(bytes, spec);
          if (deps.cache) void cachePut(spec.sha256, bytes);
          return { status: "verified", media, source: host, cached: false } satisfies MediaResult;
        } catch (e) {
          if (e instanceof MediaInvalidError) {
            badUntil.set(g.url, Date.now() + BAD_GATEWAY_MS);
            mismatch ??= { source: host, detail: `${host}: ${e.message}` };
            continue;
          }
          if (e instanceof HeaderError) {
            // Correct bytes (hash matched) but not a valid image: no gateway can fix that.
            return { status: "invalid", source: host, detail: e.message } satisfies MediaResult;
          }
          throw e;
        }
      }
      if (mismatch) return { status: "mismatch", ...mismatch } satisfies MediaResult;
      return {
        status: "unavailable",
        detail: failures.length ? failures.join("; ") : "no configured gateway can serve this CID",
      } satisfies MediaResult;
    },
    deps.priority ?? 1,
    deps.signal,
  );
}

// ---- blob: URLs for verified raster bytes --------------------------------

interface BlobEntry {
  url: string;
  refs: number;
  timer: ReturnType<typeof setTimeout> | null;
}

const blobs = new Map<string, BlobEntry>();
const ownBlobUrls = new Set<string>();
const blobListeners = new Set<() => void>();
const notifyBlobs = () => blobListeners.forEach((l) => l());

/** useSyncExternalStore subscription: fires when a blob URL is created or revoked. */
export function subscribeBlobs(listener: () => void): () => void {
  blobListeners.add(listener);
  return () => blobListeners.delete(listener);
}

/** The live blob: URL for a verified file, if one exists right now. */
export function blobUrlFor(sha256: string): string | undefined {
  return blobs.get(sha256)?.url;
}
/** Short grace period so a remount (tab switch, list re-render) reuses the URL. */
const REVOKE_DELAY_MS = 5_000;

/** A blob: URL for verified raster bytes, ref-counted by sha256. Call `releaseBlobUrl` on unmount. */
export function acquireBlobUrl(media: VerifiedMedia): string | null {
  if (!media.bytes || typeof URL.createObjectURL !== "function") return null;
  let e = blobs.get(media.sha256);
  if (!e) {
    const url = URL.createObjectURL(new Blob([media.bytes as BlobPart], { type: media.mime }));
    e = { url, refs: 0, timer: null };
    blobs.set(media.sha256, e);
    ownBlobUrls.add(url);
    queueMicrotask(notifyBlobs);
  }
  if (e.timer) {
    clearTimeout(e.timer);
    e.timer = null;
  }
  e.refs++;
  return e.url;
}

export function releaseBlobUrl(sha256: string): void {
  const e = blobs.get(sha256);
  if (!e) return;
  e.refs--;
  if (e.refs > 0 || e.timer) return;
  e.timer = setTimeout(() => {
    if (e.refs > 0) return;
    blobs.delete(sha256);
    ownBlobUrls.delete(e.url);
    URL.revokeObjectURL(e.url);
    notifyBlobs();
  }, REVOKE_DELAY_MS);
}

/** True only for blob: URLs this module created from verified bytes (Art.tsx refuses any other). */
export function isOwnBlobUrl(url: string): boolean {
  return ownBlobUrls.has(url);
}
