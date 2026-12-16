import { chain } from "@/config/chain";
import { classifyRealmLog, RealmError, TransportError } from "./errors";

/**
 * Read-only Tendermint2 RPC client.
 *
 * - Walks `chain.rpc` in order and sticks to the first endpoint that answers.
 * - The first endpoint (the profile's preferred node) gets a tight budget so
 *   failover is fast; the others get more time.
 * - A sticky fallback is dropped after PRIMARY_REPROBE_MS so one slow moment
 *   does not pin the whole session to the slow node; long enough that a node
 *   that is down does not stall a read every few seconds.
 * - A read pinned to one node (Verify reads from an independent node on
 *   purpose) still falls back to the others when that node does not answer,
 *   and `answeredHost` tells the page which node did.
 * - A chain-side error is a real answer and is never retried elsewhere.
 * - Identical in-flight requests share one fetch; at most MAX_CONCURRENT
 *   requests run at once so a gallery page can not flood the node.
 */

const PRIMARY_TIMEOUT_MS = 8_000;
const FALLBACK_TIMEOUT_MS = 20_000;
const PRIMARY_REPROBE_MS = 120_000;
const MAX_CONCURRENT = 6;

let preferred = 0;
let preferredSince = 0;

let active = 0;
const waiting: (() => void)[] = [];

async function withSlot<T>(run: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
  try {
    return await run();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

const inflight = new Map<string, Promise<string>>();

/** For a pinned read: which endpoint index last answered it. */
const answeredBy = new Map<number, number>();

/** Host of the node that last answered reads pinned to `index`, or null before any answer. */
export function answeredHost(index: number): string | null {
  const i = answeredBy.get(index);
  const ep = i === undefined ? undefined : chain.rpc[i];
  return ep ? new URL(ep).host : null;
}

function toBase64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function fromBase64(s: string): string {
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

interface AbciResponse {
  result?: { response?: { ResponseBase?: { Data: string | null; Error: unknown; Log: string } } };
}

async function queryEndpoint(endpoint: string, path: string, data: string, timeoutMs: number): Promise<string> {
  const url =
    `${endpoint}/abci_query?path=${encodeURIComponent(JSON.stringify(path))}` +
    `&data=${encodeURIComponent(JSON.stringify(toBase64(data)))}`;
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    throw new TransportError(err instanceof Error ? err.message : String(err));
  }
  if (!res.ok) throw new TransportError(`HTTP ${res.status}`);
  let json: AbciResponse;
  try {
    json = (await res.json()) as AbciResponse;
  } catch {
    throw new TransportError("malformed JSON-RPC response");
  }
  const base = json.result?.response?.ResponseBase;
  if (!base) throw new TransportError("unexpected JSON-RPC response shape");
  if (base.Error) throw new RealmError(classifyRealmLog(base.Log ?? ""), base.Log ?? "");
  return base.Data ? fromBase64(base.Data) : "";
}

export interface QueryOptions {
  /** Pin the query to one endpoint (Verify reads from a different node on purpose). */
  endpoint?: number;
}

async function abciQuery(path: string, data: string, opts: QueryOptions = {}): Promise<string> {
  const endpoints = chain.rpc;
  if (opts.endpoint !== undefined) {
    const pin = opts.endpoint;
    if (!endpoints[pin]) throw new TransportError("no such endpoint");
    // The pinned node first, with the tight budget; if it does not answer, the others in order.
    const order = [pin, ...endpoints.map((_, i) => i).filter((i) => i !== pin)];
    return withSlot(async () => {
      const failures: string[] = [];
      for (const [k, index] of order.entries()) {
        const endpoint = endpoints[index]!;
        try {
          const out = await queryEndpoint(endpoint, path, data, k === 0 ? PRIMARY_TIMEOUT_MS : FALLBACK_TIMEOUT_MS);
          answeredBy.set(pin, index);
          return out;
        } catch (err) {
          if (!(err instanceof TransportError)) throw err;
          failures.push(`${new URL(endpoint).host}: ${err.message}`);
        }
      }
      throw new TransportError(`all RPC endpoints failed (${failures.join("; ")})`);
    });
  }

  const key = `${path}\u0000${data}`;
  const existing = inflight.get(key);
  if (existing) return existing;

  const run = withSlot(async () => {
    if (preferred !== 0 && Date.now() - preferredSince > PRIMARY_REPROBE_MS) preferred = 0;
    const failures: string[] = [];
    for (let i = 0; i < endpoints.length; i++) {
      const index = (preferred + i) % endpoints.length;
      const endpoint = endpoints[index]!;
      try {
        const out = await queryEndpoint(
          endpoint,
          path,
          data,
          index === 0 ? PRIMARY_TIMEOUT_MS : FALLBACK_TIMEOUT_MS,
        );
        if (index !== preferred) {
          preferred = index;
          preferredSince = Date.now();
        }
        return out;
      } catch (err) {
        if (!(err instanceof TransportError)) throw err;
        failures.push(`${new URL(endpoint).host}: ${err.message}`);
      }
    }
    throw new TransportError(`all RPC endpoints failed (${failures.join("; ")})`);
  });

  inflight.set(key, run);
  try {
    return await run;
  } finally {
    inflight.delete(key);
  }
}

/** `vm/qeval`: payload is `<pkgpath>.<expr>` (dot, not newline). */
export function qeval(pkgPath: string, expr: string, opts?: QueryOptions): Promise<string> {
  return abciQuery("vm/qeval", `${pkgPath}.${expr}`, opts);
}

/** `vm/qrender`: payload is `<pkgpath>:<path>`. */
export function qrender(pkgPath: string, path = "", opts?: QueryOptions): Promise<string> {
  return abciQuery("vm/qrender", `${pkgPath}:${path}`, opts);
}

/** `vm/qfile`: a package path lists files; `<pkg>/<file>` returns the source. */
export function qfile(pathOrFile: string): Promise<string> {
  return abciQuery("vm/qfile", pathOrFile);
}

export interface GasPrice {
  ugnot: number;
  gas: number;
}

/** Live minimum gas price (`auth/gasprice`), e.g. {gas:"1000", price:"1ugnot"}. */
export async function gasPrice(): Promise<GasPrice> {
  const raw = await abciQuery("auth/gasprice", "");
  const j = JSON.parse(raw) as { gas?: string; price?: string };
  const m = /^(\d+)ugnot$/.exec(j.price ?? "");
  const gas = Number(j.gas);
  if (!m || !Number.isFinite(gas) || gas <= 0) throw new TransportError("unexpected gas price shape");
  return { ugnot: Number(m[1]), gas };
}

export interface OnChainAccount {
  exists: boolean;
  balanceUgnot: bigint;
  sequence: number;
}

/**
 * Balance + nonce as our own node sees it. Only the primary is asked: a
 * public node could answer about another network's copy of the address.
 * `null` means "could not tell", never "no funds".
 */
export async function accountOnChain(address: string, timeoutMs = 2_000): Promise<OnChainAccount | null> {
  let raw: string;
  try {
    raw = await queryEndpoint(chain.rpc[0]!, `auth/accounts/${address}`, "", timeoutMs);
  } catch {
    return null;
  }
  if (!raw.trim()) return { exists: false, balanceUgnot: 0n, sequence: 0 };
  try {
    const base = (JSON.parse(raw) as { BaseAccount?: { address?: string; coins?: string; sequence?: string } })
      .BaseAccount;
    if (!base?.address) return { exists: false, balanceUgnot: 0n, sequence: 0 };
    const m = /(\d+)ugnot/.exec(base.coins ?? "");
    return { exists: true, balanceUgnot: BigInt(m?.[1] ?? "0"), sequence: Number(base.sequence ?? 0) || 0 };
  } catch {
    return null;
  }
}

export interface RpcTxEvent {
  type: string;
  pkg_path: string;
  attrs: { key: string; value: string }[];
}

export interface RpcTxResult {
  height: number;
  success: boolean;
  log: string;
  events: RpcTxEvent[];
}

/**
 * `/tx?hash=` on one endpoint. `null` = the node does not know the hash
 * (yet); throws TransportError when the node could not answer.
 */
async function txOnEndpoint(endpoint: string, hashB64: string, timeoutMs: number): Promise<RpcTxResult | null> {
  let res: Response;
  try {
    res = await fetch(`${endpoint}/tx?hash=${encodeURIComponent(hashB64)}`, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    throw new TransportError(err instanceof Error ? err.message : String(err));
  }
  if (!res.ok) throw new TransportError(`HTTP ${res.status}`);
  let j: {
    error?: { data?: string; message?: string };
    result?: {
      height?: string;
      tx_result?: { ResponseBase?: { Error: unknown; Log?: string; Events?: unknown[] | null } };
    };
  };
  try {
    j = (await res.json()) as typeof j;
  } catch {
    throw new TransportError("malformed JSON-RPC response");
  }
  if (j.error) {
    if (/could not find|not found/i.test(`${j.error.data ?? ""} ${j.error.message ?? ""}`)) return null;
    throw new TransportError(j.error.message ?? "rpc error");
  }
  const base = j.result?.tx_result?.ResponseBase;
  const height = Number(j.result?.height);
  if (!base || !Number.isSafeInteger(height)) throw new TransportError("unexpected tx result shape");
  const events: RpcTxEvent[] = [];
  for (const e of base.Events ?? []) {
    const ev = e as { "@type"?: string; type?: unknown; pkg_path?: unknown; attrs?: unknown };
    if (ev["@type"] !== "/tm.Event" || typeof ev.type !== "string" || typeof ev.pkg_path !== "string") continue;
    const attrs = Array.isArray(ev.attrs)
      ? ev.attrs.filter((a): a is { key: string; value: string } => typeof a?.key === "string" && typeof a?.value === "string")
      : [];
    events.push({ type: ev.type, pkg_path: ev.pkg_path, attrs });
  }
  return { height, success: base.Error === null || base.Error === undefined, log: base.Log ?? "", events };
}

/**
 * Looks a transaction up on every RPC endpoint (ours first). Returns the
 * first definitive answer; `null` when every node that answered does not
 * know the hash. Throws TransportError only if no node answered at all.
 */
export async function txByHashRpc(hashB64: string): Promise<RpcTxResult | null> {
  let answered = false;
  for (let i = 0; i < chain.rpc.length; i++) {
    try {
      const r = await txOnEndpoint(chain.rpc[i]!, hashB64, i === 0 ? 5_000 : 10_000);
      answered = true;
      if (r) return r;
    } catch {
      // next endpoint
    }
  }
  if (!answered) throw new TransportError("no RPC endpoint answered the tx lookup");
  return null;
}

/**
 * Retries a read on transport failures with exponential backoff. Chain
 * answers (RealmError etc.) are returned/thrown at once.
 */
export async function withRetry<T>(read: () => Promise<T>, attempts = 3, baseMs = 300): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await read();
    } catch (err) {
      if (!(err instanceof TransportError)) throw err;
      last = err;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, baseMs * 2 ** i));
    }
  }
  throw last;
}

/** Latest block height from `/status`, using the same failover order. */
export async function latestHeight(): Promise<number> {
  const endpoints = chain.rpc;
  for (let i = 0; i < endpoints.length; i++) {
    const ep = endpoints[(preferred + i) % endpoints.length]!;
    try {
      const res = await fetch(`${ep}/status`, { cache: "no-store", signal: AbortSignal.timeout(6_000) });
      if (!res.ok) continue;
      const j = (await res.json()) as { result?: { sync_info?: { latest_block_height?: string } } };
      const h = Number(j.result?.sync_info?.latest_block_height);
      if (Number.isSafeInteger(h) && h > 0) return h;
    } catch {
      // try the next endpoint
    }
  }
  throw new TransportError("no endpoint returned a block height");
}

export function rpcEndpointCount(): number {
  return chain.rpc.length;
}

export function endpointHost(index: number): string {
  const ep = chain.rpc[index];
  return ep ? new URL(ep).host : "unknown";
}

/** A plain GET link to a qeval on our primary node, so anyone can re-run it. */
export function qevalUrl(pkgPath: string, expr: string): string {
  return (
    `${chain.rpc[0]}/abci_query?path=${encodeURIComponent(JSON.stringify("vm/qeval"))}` +
    `&data=${encodeURIComponent(JSON.stringify(toBase64(`${pkgPath}.${expr}`)))}`
  );
}
