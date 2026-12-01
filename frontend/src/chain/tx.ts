import { chain, parseGasPrice } from "@/config/chain";
import { assertSigner, ensureNetwork, signAndBroadcast, withWalletBusy } from "./adena";
import { mulDivCeil } from "./amounts";
import { TransportError, TxFailedError, WalletError } from "./errors";
import { formatGnot, shortAddress } from "./format";
import { eventsOf, normalizeHash, txByHash, type GnoEvent } from "./indexer";
import { assertAllowed, type CheckedMsg, type MsgCall } from "./msgs";
import { accountOnChain, gasPrice, txByHashRpc, type GasPrice } from "./rpc";
import { argDigests, describeTx, type SummaryContext, type TxSummary } from "./summary";

/**
 * Transaction pipeline (design §6.3), in two halves so the user always sees
 * what they sign before the wallet is asked:
 *
 *   prepareTx:   allowlist check → gas (calibrated table) × live
 *                `auth/gasprice` → balance check (fee + send + deposit) →
 *                human summary.                               [state: review]
 *   sendPrepared: guided network switch → fail-closed signer check →
 *                Adena DoContract (one multi-message tx) → confirmation by
 *                hash on the RPC nodes, then the indexer.
 *
 * Idempotency: a transaction is never re-sent by this code. When the
 * outcome is unknown (timeout, lost connection) the result is "unconfirmed"
 * or "uncertain", and the UI offers to look the hash up again instead of
 * signing a second copy.
 */

export type TxStage = "awaiting-signature" | "confirming";

export type TxOutcome =
  | { status: "confirmed"; hash: string; height: number; events: GnoEvent[] }
  | { status: "unconfirmed"; hash: string; detail: string }
  | { status: "uncertain"; hash: null; detail: string };

export interface TxPlan {
  caller: string;
  messages: MsgCall[];
  /** Stable fingerprint of the user's intent (action + target), for the duplicate guard. */
  key: string;
  context?: SummaryContext;
}

export interface TxQuote {
  gasWanted: number;
  gasPrice: GasPrice;
  feeUgnot: bigint;
}

export interface PreparedTx {
  plan: TxPlan;
  checked: CheckedMsg[];
  quote: TxQuote;
  summary: TxSummary;
}

const MIN_FEE_UGNOT = 1_000n;

export function estimateGas(messages: CheckedMsg[]): number {
  return messages.reduce((sum, m) => sum + m.gas, 0);
}

/**
 * Fee = gas wanted × live gas price, rounded up, at least MIN_FEE. The
 * safety margin lives in the gas table (~1.5× measured gas used); Adena
 * then sets the exact fee from its own simulation (≤ 1.2× gas used on its
 * "Fast" tier), so this is an upper bound.
 */
export function feeFor(gasWanted: number, price: GasPrice): bigint {
  if (!Number.isSafeInteger(gasWanted) || gasWanted <= 0) throw new Error("bad gas wanted");
  const fee = mulDivCeil(BigInt(gasWanted), BigInt(price.ugnot), BigInt(price.gas));
  return fee > MIN_FEE_UGNOT ? fee : MIN_FEE_UGNOT;
}

async function livePrice(): Promise<GasPrice> {
  try {
    return await gasPrice();
  } catch {
    return parseGasPrice(chain.gasPrice);
  }
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object") {
    Object.values(o as Record<string, unknown>).forEach(deepFreeze);
    Object.freeze(o);
  }
  return o;
}

export interface PrepareOptions {
  /** Mock mode: fixed gas price and no on-chain balance read. */
  offline?: boolean;
}

export async function prepareTx(plan: TxPlan, opts: PrepareOptions = {}): Promise<PreparedTx> {
  // Copy, then freeze: what the user reviews is exactly what gets signed.
  const messages = deepFreeze(plan.messages.map((m) => ({ type: m.type, value: { ...m.value, args: [...m.value.args] } })));
  const checked = await assertAllowed(messages, plan.caller);

  const gasWanted = estimateGas(checked);
  const price = opts.offline ? parseGasPrice(chain.gasPrice) : await livePrice();
  const feeUgnot = feeFor(gasWanted, price);
  const summary = describeTx(checked, plan.caller, feeUgnot, plan.context, await argDigests(checked));

  if (!opts.offline) {
    // Fails open: null means the read failed, not that funds are missing.
    const acc = await accountOnChain(plan.caller);
    const needed = summary.totalEstimateUgnot;
    if (acc && (!acc.exists || acc.balanceUgnot < needed)) {
      throw new WalletError(
        "insufficient-funds",
        acc.exists
          ? `${shortAddress(plan.caller)} holds ${formatGnot(acc.balanceUgnot)} on ${chain.label}; this needs about ${formatGnot(needed)} including the network fee and storage deposit. Nothing was signed.`
          : `${shortAddress(plan.caller)} has no balance on ${chain.label} yet. Fund it first — nothing was signed.`,
      );
    }
  }

  return deepFreeze({ plan: { ...plan, messages }, checked, quote: { gasWanted, gasPrice: price, feeUgnot }, summary });
}

/** How long a "refused" hash is looked up before the refusal is believed. */
const REFUSED_LOOKUP_MS = 8_000;

export async function sendPrepared(p: PreparedTx, onStage: (s: TxStage, hash?: string) => void = () => {}): Promise<TxOutcome> {
  return withWalletBusy(async () => {
    await ensureNetwork();
    await assertSigner(p.plan.caller);
    onStage("awaiting-signature");
    const fee = Number(p.quote.feeUgnot);
    const r = await signAndBroadcast(p.plan.messages, p.quote.gasWanted, fee);

    if (r.kind === "uncertain" && r.hash === null) return { status: "uncertain", hash: null, detail: r.reason };

    const hash = normalizeHash(r.hash!);
    onStage("confirming", hash);
    if (r.kind === "refused") {
      const seen = await confirm(hash, REFUSED_LOOKUP_MS);
      if (seen.status === "confirmed") return seen;
      throw new TxFailedError(hash, r.error);
    }
    return confirm(hash);
  });
}

const POLL_START_MS = 1_000;
const POLL_MAX_MS = 4_000;

/**
 * Waits for a hash to be included. Asks the RPC nodes first (our own node
 * answers in ~0.4 s and has tx_index on), the indexer only if no node
 * answered. A hash not seen inside the window is "unconfirmed" — never
 * success, never failure.
 */
export async function confirm(hash: string, windowMs = Math.max(30_000, chain.avgBlockMs * 8)): Promise<TxOutcome> {
  const deadline = Date.now() + windowMs;
  let wait = POLL_START_MS;
  for (;;) {
    try {
      const tx = await lookup(hash);
      if (tx) {
        if (!tx.success) throw new TxFailedError(hash, tx.log);
        return { status: "confirmed", hash, height: tx.height, events: tx.events };
      }
    } catch (err) {
      if (err instanceof TxFailedError) throw err;
      // Every node and the indexer failed this round: keep polling.
    }
    if (Date.now() + wait > deadline) break;
    await new Promise((r) => setTimeout(r, wait));
    wait = Math.min(POLL_MAX_MS, Math.round(wait * 1.5));
  }
  return {
    status: "unconfirmed",
    hash,
    detail: "Submitted but not seen in a block yet. It may still land — check again before trying a second time.",
  };
}

async function lookup(hash: string): Promise<{ height: number; success: boolean; log: string; events: GnoEvent[] } | null> {
  try {
    return await txByHashRpc(hash);
  } catch (err) {
    if (!(err instanceof TransportError)) throw err;
  }
  const tx = await txByHash(hash);
  if (!tx) return null;
  return {
    height: tx.block_height,
    success: tx.success,
    log: tx.response?.error || tx.response?.log || "",
    events: eventsOf(tx),
  };
}

/** One-shot pipeline for scripts/tests: prepare then send, no review step. */
export async function submitTx(plan: TxPlan, onStage?: (s: TxStage, hash?: string) => void): Promise<TxOutcome> {
  return sendPrepared(await prepareTx(plan), onStage);
}
