import { BRAND } from "@/config/brand";
import { chain } from "@/config/chain";
import { WalletError, type WalletErrorCode } from "./errors";
import { shortAddress } from "./format";
import type { MsgCall } from "./msgs";

export type { MsgCall } from "./msgs";

/**
 * Wrapper around the injected `window.adena` API.
 *
 * Checked against the Adena extension source (onbloc/adena-wallet, main,
 * 2026-10): packages/adena-extension/src/inject.ts (method list),
 * src/inject/types/transactions.ts (`TransactionParams`),
 * src/pages/popup/wallet/approve-transaction-main/index.tsx (fee, deposit,
 * broadcast) and the error table at docs.adena.app/integrations/errors.
 *
 * - Every call has a bounded wait; a timeout never cancels the request in
 *   Adena, so a timed-out signature is reported as "uncertain", never
 *   retried automatically.
 * - Chain and account are checked immediately before signing (fail closed).
 * - One signature request at a time per page (Adena itself refuses a second
 *   popup with 1001 UNRESOLVED_TRANSACTION_EXISTS).
 * - `changedAccount` / `changedNetwork` are subscribed once per page: Adena
 *   has no `Off`, so listeners are multiplexed here.
 */

export interface AdenaResponse<T = unknown> {
  code: number;
  status: "success" | "failure";
  type: string;
  message: string;
  data: T;
}

export interface AdenaAccount {
  address: string;
  chainId: string;
  coins: string;
  status: string;
}

/** DoContract input. Adena re-simulates and sets the final fee itself; gasFee/gasWanted only seed the document. */
export interface DoContractParams {
  messages: MsgCall[];
  memo?: string;
  gasFee?: number;
  gasWanted?: number;
}

/** DoContract result data: a broadcast_tx_sync result on success, `{hash, error, log}` on a failed broadcast. */
export interface DoContractData {
  hash?: string;
  height?: string;
  error?: string | null;
  log?: string;
}

interface AdenaApi {
  AddEstablish(name: string): Promise<AdenaResponse>;
  GetAccount(): Promise<AdenaResponse<AdenaAccount>>;
  DoContract(params: DoContractParams, options?: { withNotification?: boolean; isVisibleResult?: boolean }): Promise<AdenaResponse<DoContractData>>;
  AddNetwork(n: { chainId: string; chainName: string; rpcUrl: string }): Promise<AdenaResponse>;
  SwitchNetwork(chainId: string): Promise<AdenaResponse>;
  On(event: "changedAccount" | "changedNetwork", cb: (data: unknown) => void): unknown;
}

declare global {
  interface Window {
    adena?: AdenaApi;
  }
}

/** Adena response codes (docs.adena.app/integrations/errors). */
export const ADENA_CODE = {
  SUCCESS: 0,
  NOT_CONNECTED: 1000,
  UNRESOLVED_TRANSACTION_EXISTS: 1001,
  INVALID_FORMAT: 1002,
  WALLET_LOCKED: 2000,
  ACCOUNT_MISMATCH: 3001,
  NO_ACCOUNT: 3002,
  REJECTED: 4000,
  FAILED: 4001,
  UNSUPPORTED_TYPE: 4005,
  UNEXPECTED_ERROR: 9000,
} as const;

export const TIMEOUTS = {
  human: 45_000,
  sign: 180_000,
  silent: 2_500,
  accountWindow: 25_000,
  accountAttempt: 3_500,
  accountRetry: 1_200,
};

export function isAdenaInstalled(): boolean {
  return typeof window !== "undefined" && Boolean(window.adena);
}

function adena(): AdenaApi {
  if (!isAdenaInstalled()) {
    throw new WalletError("not-installed", "Adena wallet is not installed. Get it from adena.app, then reload this page.");
  }
  return window.adena!;
}

export class AdenaTimeoutError extends WalletError {
  constructor(step: string) {
    super("timeout", `Adena did not respond while ${step}. It may be locked or its window or side panel may be closed — open it from the toolbar and try again.`);
  }
}

function withTimeout<T>(p: Promise<T>, step: string, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new AdenaTimeoutError(step)), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/**
 * Maps a failed Adena response to a WalletError. `step` tells the user what
 * was declined ("the connection", "the network switch", "the transaction").
 */
export function walletErrorFrom(res: Pick<AdenaResponse, "code" | "type" | "message">, step: string): WalletError {
  const t = res.type ?? "";
  const pick = (code: WalletErrorCode, msg: string) => new WalletError(code, msg);
  switch (res.code) {
    case ADENA_CODE.NOT_CONNECTED:
      return pick("not-connected", "This site is not connected to Adena yet. Connect and try again — nothing was signed.");
    case ADENA_CODE.UNRESOLVED_TRANSACTION_EXISTS:
      return pick("pending-popup", "Adena already has a request open. Approve or reject it in Adena first — nothing new was signed.");
    case ADENA_CODE.INVALID_FORMAT:
    case ADENA_CODE.UNSUPPORTED_TYPE:
      return pick("invalid-request", "Adena refused the request format, so nothing was signed. Please report this.");
    case ADENA_CODE.WALLET_LOCKED:
      return pick("locked", "Adena is locked. Unlock it and try again — nothing was signed.");
    case ADENA_CODE.ACCOUNT_MISMATCH:
      return pick("account-changed", "The account selected in Adena is not the one this page is acting as. Reconnect — nothing was signed.");
    case ADENA_CODE.NO_ACCOUNT:
      return pick("no-account", "Adena has no account yet. Create or import one first.");
    case ADENA_CODE.REJECTED:
      return pick("rejected", `You declined ${step} in Adena. Nothing was signed.`);
    default:
      if (/REJECT/i.test(t)) return pick("rejected", `You declined ${step} in Adena. Nothing was signed.`);
      return pick("unknown", `Adena could not complete ${step}${t ? ` (${t.slice(0, 40)})` : ""}.`);
  }
}

let busy = 0;

/** True while the user is connecting or signing; background reads step aside. */
export function isWalletBusy(): boolean {
  return busy > 0;
}

export async function withWalletBusy<T>(run: () => Promise<T>): Promise<T> {
  busy++;
  try {
    return await run();
  } finally {
    busy--;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function readAccount(step: string, ms = TIMEOUTS.human): Promise<AdenaAccount> {
  let res: AdenaResponse<AdenaAccount>;
  try {
    res = await withTimeout(adena().GetAccount(), step, ms);
  } catch (err) {
    if (err instanceof WalletError) throw err;
    throw new WalletError("locked", "Could not read your wallet, so nothing was signed. Unlock Adena and try again.");
  }
  if (res.code !== 0) throw walletErrorFrom(res, "the account request");
  if (!res.data?.address || !res.data.chainId) {
    throw new WalletError("locked", "Could not read your wallet, so nothing was signed. Unlock Adena and try again.");
  }
  return res.data;
}

/**
 * Guided network switch: if Adena is not on this site's chain, ask it to
 * switch; if Adena does not know the chain (UNADDED_NETWORK), ask it to add
 * it with our own RPC first, then switch. Each step is a popup the user
 * approves. Resolves only when Adena reports the expected chain id.
 */
export async function ensureNetwork(): Promise<AdenaAccount> {
  const a = adena();
  const before = await readAccount("checking your network");
  if (before.chainId === chain.chainId) return before;

  const askSwitch = () => withTimeout(a.SwitchNetwork(chain.chainId), "waiting for you to approve the network switch", TIMEOUTS.human);
  let res = await askSwitch();
  if (res.code !== 0 && res.type === "UNADDED_NETWORK") {
    const add = await withTimeout(
      a.AddNetwork({ chainId: chain.chainId, chainName: chain.label, rpcUrl: chain.rpc[0]! }),
      "waiting for you to approve adding the network",
      TIMEOUTS.human,
    );
    if (add.code !== 0 && add.type !== "NETWORK_ALREADY_EXISTS") {
      throw add.code === ADENA_CODE.REJECTED
        ? new WalletError("wrong-network", `You declined adding ${chain.label} to Adena, so nothing was signed.`)
        : walletErrorFrom(add, "adding the network");
    }
    res = await askSwitch();
  }
  if (res.code !== 0 && res.type !== "REDUNDANT_CHANGE_REQUEST") {
    throw res.code === ADENA_CODE.REJECTED
      ? new WalletError("wrong-network", `You declined the switch to ${chain.label} (${chain.chainId}). Nothing was signed.`)
      : new WalletError("wrong-network", `Adena could not switch to ${chain.label} (${chain.chainId}). Switch networks in Adena — nothing was signed.`);
  }
  const after = await readAccount("checking your network");
  if (after.chainId !== chain.chainId) {
    throw new WalletError("wrong-network", `Adena is still on “${after.chainId}”, not ${chain.label} (${chain.chainId}). Nothing was signed.`);
  }
  return after;
}

async function connectInner(): Promise<AdenaAccount> {
  const a = adena();
  try {
    const existing = await withTimeout(a.GetAccount(), "checking your wallet", TIMEOUTS.silent);
    if (existing.code === 0 && existing.data?.address && existing.data.chainId === chain.chainId) return existing.data;
  } catch {
    // Not permitted yet, asleep or locked: fall through to the full setup.
  }

  const est = await withTimeout(a.AddEstablish(BRAND.name), "waiting for you to approve the connection", TIMEOUTS.human);
  if (est.code !== 0 && est.type !== "ALREADY_CONNECTED") throw walletErrorFrom(est, "the connection request");

  try {
    await ensureNetwork();
  } catch (err) {
    // Declining the switch still leaves a connected (read-only) wallet; the
    // pre-signing check asks again and refuses on the wrong chain.
    if (err instanceof WalletError && err.code !== "wrong-network" && err.code !== "timeout" && err.code !== "rejected") throw err;
  }

  // A locked wallet parks GetAccount until the user types a password, so
  // this polls for a human-sized window instead of a fixed retry count.
  const deadline = Date.now() + TIMEOUTS.accountWindow;
  do {
    try {
      const res = await withTimeout(a.GetAccount(), "reading your account", TIMEOUTS.accountAttempt);
      if (res.code === 0 && res.data?.address) return res.data;
    } catch {
      // keep polling
    }
    await sleep(TIMEOUTS.accountRetry);
  } while (Date.now() < deadline);
  throw new WalletError("locked", "Adena approved the connection but did not return an account. Unlock it and try again.");
}

export function connectAdena(): Promise<AdenaAccount> {
  return withWalletBusy(connectInner);
}

/** Background re-check: null on any failure, never throws. */
export async function getAccountSilently(): Promise<AdenaAccount | null> {
  if (!isAdenaInstalled()) return null;
  try {
    const res = await withTimeout(window.adena!.GetAccount(), "checking your wallet", TIMEOUTS.silent);
    return res.code === 0 && res.data?.address ? res.data : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Events: one registration per page, fanned out to subscribers.

const listeners = new Set<(kind: "account" | "network") => void>();
let subscribedTo: AdenaApi | null = null;

/** Subscribes to Adena's account/network change events; returns an unsubscribe function. */
export function subscribeWallet(cb: (kind: "account" | "network") => void): () => void {
  listeners.add(cb);
  if (isAdenaInstalled() && subscribedTo !== window.adena) {
    subscribedTo = window.adena!;
    try {
      subscribedTo.On("changedAccount", () => listeners.forEach((l) => l("account")));
      subscribedTo.On("changedNetwork", () => listeners.forEach((l) => l("network")));
    } catch {
      // Older Adena builds: focus/visibility re-checks still cover this.
    }
  }
  return () => {
    listeners.delete(cb);
  };
}

/** Test hook: forget the event registration (a new mocked window.adena is installed per test). */
export function __resetAdenaForTests(): void {
  listeners.clear();
  subscribedTo = null;
  signing = false;
  busy = 0;
}

/**
 * Fail-closed guard: reads the live wallet state immediately before a
 * signature and refuses if the chain or the account is not what the page
 * believes it is acting as.
 */
export async function assertSigner(expected: string): Promise<AdenaAccount> {
  const acc = await readAccount("verifying your wallet");
  if (acc.chainId !== chain.chainId) {
    throw new WalletError(
      "wrong-network",
      `Adena is on “${acc.chainId}”, but this site runs on ${chain.label} (${chain.chainId}). Switch networks in Adena — nothing was signed.`,
    );
  }
  if (acc.address !== expected) {
    throw new WalletError(
      "account-changed",
      `Adena now has ${shortAddress(acc.address)} selected, but this page is acting as ${shortAddress(expected)}. Reconnect to continue — nothing was signed.`,
    );
  }
  return acc;
}

// ---------------------------------------------------------------------------
// Signing.

/**
 * What came back from DoContract:
 * - `broadcast`: Adena signed and the node accepted it into the mempool
 *   (broadcast_tx_sync). Inclusion still has to be confirmed.
 * - `uncertain`: signed, but the outcome is unknown (Adena's RPC timed out,
 *   or our wait expired while the popup was still open). Never resend
 *   blindly; look the hash up first (or, with no hash, check the effect).
 * - `refused`: Adena reports a broadcast error for a hash; the caller must
 *   still look the hash up once, because a network error can hide a tx
 *   that did reach the mempool.
 */
export type SignResult =
  | { kind: "broadcast"; hash: string }
  | { kind: "uncertain"; hash: string | null; reason: string }
  | { kind: "refused"; hash: string; error: string };

const HASH_B64 = /^[A-Za-z0-9+/]{43}=$/;
const HASH_HEX = /^[0-9a-fA-F]{64}$/;
const validHash = (h: unknown): h is string => typeof h === "string" && (HASH_B64.test(h) || HASH_HEX.test(h));

let signing = false;

export async function signAndBroadcast(messages: MsgCall[], gasWanted: number, gasFee: number): Promise<SignResult> {
  if (signing) throw new WalletError("busy", "A transaction is already waiting for your signature. Finish it in Adena first.");
  signing = true;
  try {
    let res: AdenaResponse<DoContractData>;
    try {
      res = await withTimeout(
        adena().DoContract({ messages, gasWanted, gasFee }, { withNotification: true, isVisibleResult: true }),
        "waiting for the transaction to be signed",
        TIMEOUTS.sign,
      );
    } catch (err) {
      if (err instanceof AdenaTimeoutError) {
        return {
          kind: "uncertain",
          hash: null,
          reason: "Adena did not answer in time. If you approved the transaction, it may still land — check before trying again.",
        };
      }
      throw err instanceof WalletError ? err : new WalletError("unknown", "Adena could not submit the transaction.");
    }

    if (res.code === 0) {
      const hash = res.data?.hash;
      if (!validHash(hash)) {
        return { kind: "uncertain", hash: null, reason: "Adena reported success but returned no valid transaction hash." };
      }
      return { kind: "broadcast", hash };
    }

    const hash = res.data?.hash;
    if (res.type === "TRANSACTION_FAILED" || res.type === "NETWORK_TIMEOUT") {
      if (validHash(hash)) {
        const error = typeof res.data?.error === "string" ? res.data.error : "";
        const log = typeof res.data?.log === "string" ? res.data.log : "";
        // error === null: Adena got no answer from its RPC — the tx may be in flight.
        if (!error && !log) return { kind: "uncertain", hash, reason: "Adena lost contact with its node after signing." };
        return { kind: "refused", hash, error: `${error}\n${log}`.trim() };
      }
      if (res.type === "NETWORK_TIMEOUT") {
        return { kind: "uncertain", hash: null, reason: "Adena's node timed out. If you approved the transaction, it may still land." };
      }
      // TRANSACTION_FAILED without a hash: failed while building/signing, nothing was broadcast.
      throw new WalletError("unknown", "Adena could not sign the transaction, so nothing was sent.");
    }
    throw walletErrorFrom(res, "the transaction");
  } finally {
    signing = false;
  }
}
