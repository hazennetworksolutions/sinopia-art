import { z } from "zod";
import { chain } from "@/config/chain";
import { TransportError } from "./errors";
import type { HistoryEvent } from "./schemas";

/**
 * tx-indexer GraphQL client. Used for history, and for transaction
 * confirmation only when no RPC node answers `/tx` (chain/tx.ts; checked
 * 2026-10-31: our Onyx RPC serves `/tx?hash=`). Every request has a
 * timeout, checks res.ok and fails over across `chain.indexer`.
 *
 * Measured 2026-10-31: our own Onyx indexer answers but sends no CORS
 * headers, so browsers fall through to the public indexer.
 */

const TIMEOUT_MS = 10_000;

async function graphql<T>(query: string, variables: Record<string, unknown>, schema: z.ZodType<T>): Promise<T> {
  const failures: string[] = [];
  for (const endpoint of chain.indexer) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, variables }),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { data?: unknown; errors?: { message?: string }[] };
      if (json.errors?.length) throw new Error(json.errors[0]?.message ?? "graphql error");
      return schema.parse(json.data);
    } catch (err) {
      failures.push(`${new URL(endpoint).host}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new TransportError(`indexer unavailable (${failures.join("; ")})`);
}

const EventSchema = z.union([
  z.object({
    type: z.string(),
    pkg_path: z.string(),
    attrs: z.array(z.object({ key: z.string(), value: z.string() })).nullable().transform((a) => a ?? []),
  }),
  z.object({}).transform(() => null),
]);
export type GnoEvent = NonNullable<z.infer<typeof EventSchema>>;

const TxSchema = z.object({
  hash: z.string(),
  block_height: z.number(),
  success: z.boolean(),
  response: z
    .object({ error: z.string().nullable().optional(), log: z.string().nullable().optional(), events: z.array(EventSchema).nullable() })
    .nullable(),
});
export type IndexedTx = z.infer<typeof TxSchema>;

const TX_FIELDS = `hash block_height success
  response { error log events { ... on GnoEvent { type pkg_path attrs { key value } } } }`;

/** Looks up one transaction by hash; null while the indexer has not seen it yet. */
export async function txByHash(hash: string): Promise<IndexedTx | null> {
  const data = await graphql(
    `query($h: String!) { getTransactions(where: { hash: { eq: $h } }) { ${TX_FIELDS} } }`,
    { h: hash },
    z.object({ getTransactions: z.array(TxSchema).nullable() }),
  );
  return data.getTransactions?.[0] ?? null;
}

export function eventsOf(tx: IndexedTx): GnoEvent[] {
  return (tx.response?.events ?? []).filter((e): e is GnoEvent => e !== null);
}

export function attr(e: GnoEvent, key: string): string | undefined {
  return e.attrs.find((a) => a.key === key)?.value;
}

/**
 * Adena returns the tx hash as base64 (same as the indexer); tolerate hex
 * in case that changes.
 */
export function normalizeHash(hash: string): string {
  if (/^[0-9a-fA-F]{64}$/.test(hash)) {
    const bytes = hash.match(/../g)!.map((h) => parseInt(h, 16));
    return btoa(String.fromCharCode(...bytes));
  }
  return hash;
}

/** How far back token history looks; a pkg_path filter is a linear scan (≈5 s / 20k blocks). */
const HISTORY_WINDOW_BLOCKS = 200_000;

/**
 * Mint/transfer/sale events for one token, from transactions sent to core,
 * the minter or the market. Best effort:
 * this is a slow scan, so callers show it in its own loading state.
 */
export async function tokenHistory(cid: string, tid: string, sinceHeight: number): Promise<HistoryEvent[]> {
  const since = Math.max(0, sinceHeight - HISTORY_WINDOW_BLOCKS);
  const data = await graphql(
    `query($since: Int!, $core: String!, $mint: String!, $market: String!) {
      getTransactions(
        where: {
          success: { eq: true }
          block_height: { gt: $since }
          _or: [
            { messages: { value: { MsgCall: { pkg_path: { eq: $core } } } } }
            { messages: { value: { MsgCall: { pkg_path: { eq: $mint } } } } }
            { messages: { value: { MsgCall: { pkg_path: { eq: $market } } } } }
          ]
        }
        order: { heightAndIndex: DESC }
      ) { ${TX_FIELDS} }
    }`,
    // Minted events come from core but inside mint/v1 transactions.
    { since, core: chain.realms.core, mint: chain.realms.mint, market: chain.realms.market },
    z.object({ getTransactions: z.array(TxSchema).nullable() }),
  );
  const out: HistoryEvent[] = [];
  for (const tx of data.getTransactions ?? []) {
    for (const e of eventsOf(tx)) {
      if (attr(e, "cid") !== cid || attr(e, "tid") !== tid) continue;
      const kind = EVENT_KINDS[e.type];
      if (!kind) continue;
      const price = Number(attr(e, "price"));
      out.push({
        kind,
        height: tx.block_height,
        from: attr(e, "from"),
        to: attr(e, "to"),
        price: Number.isFinite(price) ? price : undefined,
        hash: tx.hash,
      });
    }
  }
  return out;
}

/** Event type names emitted by core/market (to align with the realms). */
const EVENT_KINDS: Record<string, HistoryEvent["kind"]> = {
  Minted: "mint",
  Transfer: "transfer",
  Bought: "sale",
  Listed: "list",
};
