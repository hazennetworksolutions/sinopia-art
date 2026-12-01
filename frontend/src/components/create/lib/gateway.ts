import type { IpfsGateway } from "@/config/chain";
import { fetchGatewayBytes, FIRST_BYTE_MS, gatewayHost, gatewayUrl, TimeoutError, TooLargeError, TOTAL_MS, type FetchFn } from "@/chain/ipfs";
import { sha256Hex } from "@/chain/provenance";
import { CODEC_RAW, tryParseCid } from "@/chain/uploadTx";

/**
 * Pre-seal IPFS check (§12.5 step 7): every IPFS artwork must come back
 * byte-identical (sha256 and size) from two configured gateways before
 * Seal is enabled. Raw CIDs use the trustless `?format=raw` block request;
 * UnixFS CIDs the plain path. Streams are cut above the declared size.
 *
 * Uses chain/ipfs.ts for gateway URLs (path/subdomain/trustless styles) and
 * its streaming fetch (`fetchGatewayBytes`: size cap + timeouts). Not
 * `fetchVerified`: that returns the first good copy and caches it; this
 * check needs two independent gateways and must not read any cache.
 * CSP: the gateways must be in connect-src (scripts/csp.mjs).
 */

export interface VerifyTarget {
  cid: string;
  sha256: string;
  size: number;
}

export interface GatewayAttempt {
  gateway: string;
  ok: boolean;
  reason: string;
}

export interface VerifyResult {
  ok: boolean;
  passed: string[];
  attempts: GatewayAttempt[];
}

async function fetchOne(g: IpfsGateway, t: VerifyTarget, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<GatewayAttempt> {
  const gateway = gatewayHost(g);
  const p = tryParseCid(t.cid);
  if (!p) return { gateway, ok: false, reason: "not a CIDv1" };
  const raw = p.codec === CODEC_RAW;
  const url = gatewayUrl(g, t.cid, raw);
  if (!url) return { gateway, ok: false, reason: "this gateway serves raw blocks only" };
  let bytes: Uint8Array;
  try {
    // chain/ipfs.ts streaming fetch: cut above the declared size, 10 s to first byte, 30 s total, no HTTP cache
    bytes = await fetchGatewayBytes(fetchImpl as FetchFn, url, raw, t.size, signal, { firstByteMs: FIRST_BYTE_MS, totalMs: TOTAL_MS }, { noStore: true });
  } catch (e) {
    if (e instanceof TooLargeError) return { gateway, ok: false, reason: "more bytes than declared" };
    if (e instanceof TimeoutError) return { gateway, ok: false, reason: "timed out" };
    if (signal?.aborted) return { gateway, ok: false, reason: "cancelled" };
    if (e instanceof Error && /^HTTP \d+$/.test(e.message)) return { gateway, ok: false, reason: e.message };
    return { gateway, ok: false, reason: "unreachable (network or content policy)" };
  }
  if (bytes.length !== t.size) return { gateway, ok: false, reason: `${bytes.length} bytes, expected ${t.size}` };
  const h = await sha256Hex(bytes);
  return h === t.sha256 ? { gateway, ok: true, reason: "hash matches" } : { gateway, ok: false, reason: "different bytes (hash mismatch)" };
}

/** Tries gateways in order until `need` distinct ones returned the exact bytes. */
export async function verifyOnGateways(
  t: VerifyTarget,
  gateways: readonly IpfsGateway[],
  opts: { need?: number; fetchImpl?: typeof fetch; signal?: AbortSignal } = {},
): Promise<VerifyResult> {
  const need = opts.need ?? 2;
  const fetchImpl = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const attempts: GatewayAttempt[] = [];
  const passed: string[] = [];
  for (const g of gateways) {
    if (passed.length >= need || opts.signal?.aborted) break;
    const a = await fetchOne(g, t, fetchImpl, opts.signal);
    attempts.push(a);
    if (a.ok) passed.push(a.gateway);
  }
  return { ok: passed.length >= need, passed, attempts };
}
