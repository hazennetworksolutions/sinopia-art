import type { FailureCode, WalletErrorCode } from "./errors";
import type { GnoEvent } from "./indexer";
import { DEPOSIT_PER_TOKEN_UGNOT, MINT_DEPOSIT_BASE_UGNOT, primarySplit } from "./price";
import type { Collection, Phase } from "./schemas";
import type { TxState } from "./txMachine";
import { isUploadEngine } from "./upload";
import { mulDivCeil } from "./amounts";

/**
 * Pure logic of the mint experience (docs/mint-experience.md): wallet
 * onboarding stage, cost breakdown, transaction progress, minted ids, sale
 * timing and what happens after the mint. No React, no chain reads: every
 * input is what the screens already have.
 */

// ---------------------------------------------------------------------------
// Wallet onboarding

export type WalletStage = "checking" | "no-extension" | "disconnected" | "locked" | "wrong-network" | "account-changed" | "ready";

export interface WalletInput {
  /** null while the page still waits for the extension to inject. */
  installed: boolean | null;
  account: { address: string; chainId: string } | null;
  errorCode: WalletErrorCode | null;
  chainId: string;
}

/** Which guided state the mint box shows. Browsing never depends on it. */
export function walletStage(w: WalletInput): WalletStage {
  if (w.account) {
    if (w.account.chainId !== w.chainId) return "wrong-network";
    if (w.errorCode === "account-changed") return "account-changed";
    return "ready";
  }
  if (w.errorCode === "not-installed") return "no-extension";
  if (w.installed === null) return "checking";
  if (!w.installed) return "no-extension";
  if (w.errorCode === "locked" || w.errorCode === "timeout" || w.errorCode === "no-account") return "locked";
  if (w.errorCode === "wrong-network") return "wrong-network";
  return "disconnected";
}

// ---------------------------------------------------------------------------
// Cost before signing

/** sinopia4 core-final round (price.ts): a new first-owner run (41 B) and the first mint of a 128-token bucket (1,068 B). */
export const FIRST_OWNER_RUN_UGNOT = 4_100;
export const BUCKET_UGNOT = 107_000;
export const BUCKET_TOKENS = 128;

export interface CostInput {
  unitPrice: number;
  count: number;
  engineFeeBps: number;
  /** Protocol fee (core.PrimaryFeeBps); undefined while it loads. */
  primaryBps?: number;
  /** Tokens this wallet already minted in the collection (mint.MintedBy); undefined = unknown or no wallet. */
  mintedBefore?: number;
  /** Tokens minted so far in the collection (to count new 128-token buckets). */
  collectionMinted: number;
  /** sinopia4 storage layout (first-owner runs, buckets). */
  core4: boolean;
  /** Gas the site budgets for this mint and the chain's gas price. */
  gasWanted: number;
  gasPrice: { ugnot: number; gas: number };
  /** Spendable balance; null = unknown (read failed or no wallet). */
  balance: bigint | null;
}

export interface CostBreakdown {
  subtotal: bigint;
  split: { protocol: bigint; engine: bigint; creator: bigint } | null;
  /** Storage deposit estimate (locked, not paid to anyone). */
  deposit: bigint;
  /** Part of `deposit` that only a wallet's first mint in this collection pays; 0 when it is not the first. */
  firstMintDeposit: bigint;
  /** true / false, or null when it is not known yet (no wallet). */
  firstMint: boolean | null;
  /** Network fee upper estimate (Adena sets the exact fee). */
  fee: bigint;
  total: bigint;
  balance: bigint | null;
  /** How much is missing; 0 when the balance covers the total or is unknown. */
  shortfall: bigint;
  enough: boolean | null;
}

const MIN_FEE_UGNOT = 1_000n;

/** New 128-token buckets the tokens minted+1 … minted+count open (each costs one bucket entry). */
export function newBuckets(collectionMinted: number, count: number): number {
  let n = 0;
  for (let tid = collectionMinted + 1; tid <= collectionMinted + count; tid++) if ((tid - 1) % BUCKET_TOKENS === 0) n++;
  return n;
}

export function mintCost(i: CostInput): CostBreakdown {
  const count = Math.max(1, Math.floor(i.count));
  const subtotal = BigInt(i.unitPrice) * BigInt(count);
  const split = i.primaryBps === undefined ? null : primarySplit(Number(subtotal), i.primaryBps, i.engineFeeBps);
  const firstMint = i.mintedBefore === undefined ? null : i.mintedBefore <= 0;
  // Unknown counts as first: the estimate stays an upper bound.
  const firstMintDeposit = firstMint === false ? 0n : BigInt(MINT_DEPOSIT_BASE_UGNOT);
  let deposit = firstMintDeposit + BigInt(DEPOSIT_PER_TOKEN_UGNOT) * BigInt(count);
  if (i.core4) deposit += BigInt(FIRST_OWNER_RUN_UGNOT) + BigInt(BUCKET_UGNOT) * BigInt(newBuckets(i.collectionMinted, count));
  const rawFee = mulDivCeil(BigInt(Math.max(1, i.gasWanted)), BigInt(i.gasPrice.ugnot), BigInt(i.gasPrice.gas));
  const fee = rawFee > MIN_FEE_UGNOT ? rawFee : MIN_FEE_UGNOT;
  const total = subtotal + deposit + fee;
  const enough = i.balance === null ? null : i.balance >= total;
  return {
    subtotal,
    split,
    deposit,
    firstMintDeposit: firstMint === false ? 0n : firstMintDeposit,
    firstMint,
    fee,
    total,
    balance: i.balance,
    shortfall: i.balance !== null && i.balance < total ? total - i.balance : 0n,
    enough,
  };
}

// ---------------------------------------------------------------------------
// Transaction progress

export type StepId = "wallet" | "broadcast" | "block" | "ready";
export type StepStatus = "todo" | "active" | "done" | "error" | "unknown";

export interface MintStep {
  id: StepId;
  label: string;
  status: StepStatus;
  detail?: string;
}

const STEP_LABEL: Record<StepId, string> = {
  wallet: "Approve in Adena",
  broadcast: "Broadcast to the network",
  block: "Included in a block",
  ready: "Your tokens are ready",
};

/**
 * The four steps the mint panel shows once the collector pressed "Continue
 * in Adena". `tokensReady`: the minted ids are known (from the tx events)
 * and the collection was read again.
 */
export function mintSteps(s: TxState, tokensReady: boolean): MintStep[] {
  const order: StepId[] = ["wallet", "broadcast", "block", "ready"];
  const at = (active: number, status: StepStatus = "active", detail?: string): MintStep[] =>
    order.map((id, i) => ({
      id,
      label: STEP_LABEL[id],
      status: i < active ? "done" : i === active ? status : "todo",
      ...(i === active && detail ? { detail } : {}),
    }));
  switch (s.phase) {
    case "awaiting-signature":
      return at(0, "active", "The Adena window shows the same realm, function and amounts as the summary.");
    case "confirming":
      return at(2, "active", "Usually one or two blocks (a few seconds).");
    case "confirmed": {
      const steps = at(3, tokensReady ? "done" : "active", tokensReady ? undefined : "Reading your tokens from the chain…");
      steps[2]!.detail = `Block ${s.height}`;
      return steps;
    }
    case "unknown":
      return at(s.hash ? 2 : 0, "unknown", "Signed, but not seen in a block yet. Do not sign again before checking.");
    case "failed":
      // A hash means the chain refused it; without one, nothing left the wallet.
      return at(s.hash ? 2 : 0, "error", s.title);
    default:
      return at(-1);
  }
}

/** Whether pressing the mint button again can create a second, unwanted mint. */
export function retryAdvice(code: FailureCode | undefined): { safe: boolean; next: string } {
  switch (code) {
    case "rejected":
      return { safe: true, next: "Nothing was signed. You can start again whenever you are ready." };
    case "sold-out":
      return { safe: false, next: "The collection is sold out: no more tokens can be minted." };
    case "not-open":
      return { safe: false, next: "Wait for the next phase; the countdown above shows when it opens." };
    case "limit":
      return { safe: false, next: "This wallet has used its allowance for this sale. Another phase may allow more." };
    case "not-eligible":
      return { safe: false, next: "This account is not on the list for the current phase. Switch to the account that is, or wait for the public phase." };
    case "insufficient-funds":
      return { safe: true, next: "Add GNOT to this account, then try again." };
    case "price-moved":
      return { safe: true, next: "Check the new price, then mint again." };
    case "beacon":
      return { safe: true, next: "Minting opens as soon as the platform beacon commits; this page updates by itself." };
    case "locked":
      return { safe: true, next: "Unlock Adena (click its icon in the toolbar), then try again." };
    case "wrong-network":
      return { safe: true, next: "Switch Adena to this site's network, then try again." };
    case "account-changed":
      return { safe: true, next: "Adena switched accounts. Start again with the account you want to mint with." };
    case "pending-popup":
      return { safe: false, next: "Adena already has a request open. Finish or reject it in the Adena window first." };
    case "network":
      return { safe: true, next: "The network did not answer. Try again in a moment." };
    case "not-installed":
      return { safe: true, next: "Install Adena, reload this page and try again." };
    default:
      return { safe: true, next: "Nothing was minted. You can try again." };
  }
}

// ---------------------------------------------------------------------------
// Minted token ids from the transaction's events

export interface MintedRange {
  first: number;
  last: number;
  /** The mint sold the collection out (core CollectionState → closed in the same tx). */
  soldOut: boolean;
}

const attr = (e: GnoEvent, k: string) => e.attrs.find((a) => a.key === k)?.value;

/**
 * mint/v1 `Sale{cid, buyer, first, last, …}` (or core `MintBatch` with the
 * same keys) of this collection in a confirmed transaction. Events of other
 * packages are ignored, so a realm cannot fake a range. null when absent.
 */
export function mintedRange(events: readonly GnoEvent[] | undefined, cid: string, pkgs: { mint: string; core: string }): MintedRange | null {
  if (!events?.length) return null;
  const pick = (type: string, pkg: string) => events.find((e) => e.type === type && e.pkg_path === pkg && attr(e, "cid") === cid);
  const ev = pick("Sale", pkgs.mint) ?? pick("MintBatch", pkgs.core);
  if (!ev) return null;
  const first = Number(attr(ev, "first"));
  const last = Number(attr(ev, "last"));
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 1 || last < first || last - first >= 10) return null;
  const soldOut = events.some((e) => e.type === "CollectionState" && e.pkg_path === pkgs.core && attr(e, "cid") === cid && attr(e, "state") === "closed");
  return { first, last, soldOut };
}

export function rangeIds(r: MintedRange): string[] {
  return Array.from({ length: r.last - r.first + 1 }, (_, i) => String(r.first + i));
}

// ---------------------------------------------------------------------------
// Sale timing and countdowns

/** Milliseconds until `target`, from the last head seen and the time since. Never negative. */
export function msUntil(targetHeight: number, head: number, avgBlockMs: number, sinceHeadMs = 0): number {
  return Math.max(0, (targetHeight - head) * avgBlockMs - Math.max(0, sinceHeadMs));
}

/** "2 d 03:04:05", "03:04:05" or "04:05". */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86_400);
  const h = Math.floor((total % 86_400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  if (d > 0) return `${d} d ${p(h)}:${p(m)}:${p(s)}`;
  if (h > 0) return `${p(h)}:${p(m)}:${p(s)}`;
  return `${p(m)}:${p(s)}`;
}

export type SaleStatus = "upcoming" | "live" | "ended" | "sold-out" | "none";

export interface SaleClock {
  status: SaleStatus;
  /** The phase open now, or the next one. */
  phase: Phase | null;
  /** What the countdown counts to. */
  target: { height: number; kind: "start" | "end" } | null;
}

export function saleClock(phases: readonly Phase[], head: number, c: Pick<Collection, "minted" | "maxSupply" | "state">): SaleClock {
  if (c.minted >= c.maxSupply) return { status: "sold-out", phase: null, target: null };
  if (!phases.length) return { status: "none", phase: null, target: null };
  const live = phases.find((p) => head >= p.startHeight && head <= p.endHeight);
  if (live && (c.state === "minting" || c.state === "scheduled")) {
    return { status: "live", phase: live, target: { height: live.endHeight + 1, kind: "end" } };
  }
  const next = [...phases].filter((p) => p.startHeight > head).sort((a, b) => a.startHeight - b.startHeight)[0];
  if (next && (c.state === "minting" || c.state === "scheduled")) return { status: "upcoming", phase: next, target: { height: next.startHeight, kind: "start" } };
  return { status: "ended", phase: null, target: null };
}

export type PhaseRowStatus = "done" | "live" | "next" | "later";

export interface PhaseRow {
  phase: Phase;
  status: PhaseRowStatus;
  /** What this wallet may still mint in this phase; null = unknown (no wallet) or not limited. */
  allowance: number | null;
}

/**
 * Phase list with the wallet's remaining allowance. mint/v1 checks
 * `walletCap` against MintedBy over the whole collection, so a later phase's
 * allowance is `walletCap − minted so far`; the open phase uses Eligible's
 * own `remainingCap` (it also knows the allowlist).
 */
export function phaseRows(phases: readonly Phase[], head: number, wallet: { mintedBefore?: number; liveRemaining?: number | null } = {}): PhaseRow[] {
  const nextStart = phases.filter((p) => p.startHeight > head).sort((a, b) => a.startHeight - b.startHeight)[0]?.startHeight;
  return phases.map((p) => {
    const status: PhaseRowStatus =
      head > p.endHeight ? "done" : head >= p.startHeight ? "live" : p.startHeight === nextStart ? "next" : "later";
    let allowance: number | null = null;
    if (status === "live" && wallet.liveRemaining !== undefined && wallet.liveRemaining !== null) {
      allowance = wallet.liveRemaining >= Number.MAX_SAFE_INTEGER ? null : wallet.liveRemaining;
    } else if (status !== "done" && wallet.mintedBefore !== undefined && p.walletCap > 0) {
      allowance = Math.max(0, p.walletCap - wallet.mintedBefore);
    } else if (status === "done") {
      allowance = 0;
    }
    return { phase: p, status, allowance };
  });
}

// ---------------------------------------------------------------------------
// After the mint

export interface RevealOutlook {
  kind: "final" | "open" | "reveal";
  headline: string;
  detail: string;
  /** Block the sale ends at (the art can follow from then on), if still ahead. */
  saleEnds?: number;
  /** Block after which anyone can finalize (reveal mode). */
  deadline?: number;
}

/** Uploaded collections, before the reveal: which of the artist's files a token gets. */
export const UPLOAD_ART_BEFORE =
  "Your token gets one of the artist’s uploaded artworks, assigned by the reveal; nobody, the creator included, can choose which.";
/** Uploaded collections, after the reveal: where the image comes from and how it is checked. */
export const UPLOAD_ART_AFTER =
  "On-chain files are read from the chain; IPFS files are fetched from public gateways and checked against the sha256 stored on chain.";

/**
 * What a collector should expect after minting. Reveal mode: the art is hidden
 * until the creator and the beacon reveal after the sale closes; anyone can
 * finalize after `revealDeadline`. Open mode (sinopia4): the salt is public
 * from Launch, so every token's art is already fixed; the chain shows it once
 * the sale closes and anyone calls Finalize. Uploaded collections
 * (`isUploadEngine`) get one of the artist's files instead of a rendering.
 */
export function revealOutlook(
  c: Pick<Collection, "state" | "mode" | "endHeight" | "revealDeadline" | "engineID">,
  head: number | undefined,
): RevealOutlook {
  const upload = isUploadEngine(c.engineID);
  if (c.state === "final") {
    return {
      kind: "final",
      headline: "The art is final",
      detail: upload
        ? `The reveal is done: your token holds one of the artist’s uploaded artworks, and the assignment never changes. ${UPLOAD_ART_AFTER}`
        : "The reveal is done: what you see is the chain’s own rendering of your token, and it never changes.",
    };
  }
  const saleOpen = c.state === "minting" || c.state === "scheduled";
  const saleEnds = saleOpen && (head === undefined || c.endHeight > head) ? c.endHeight : undefined;
  if (c.mode === "open") {
    return {
      kind: "open",
      headline: "Open edition: no reveal step",
      detail: upload
        ? saleOpen
          ? "There are no secrets in this collection: a public salt already fixes which of the artist’s uploaded artworks each token gets, and nobody can choose it. The chain shows it as soon as the sale closes and anyone finalizes the collection."
          : "The sale is over and there are no secrets to wait for: as soon as anyone finalizes the collection, the chain shows which of the artist’s uploaded artworks each token holds."
        : saleOpen
          ? "There are no secrets in this collection: each token’s art is already fixed by a public salt. The chain shows it as soon as the sale closes and anyone finalizes the collection."
          : "The sale is over and there are no secrets to wait for: as soon as anyone finalizes the collection, the chain shows every token’s art.",
      ...(saleEnds ? { saleEnds } : {}),
    };
  }
  const deadline = c.revealDeadline > 0 ? c.revealDeadline : undefined;
  return {
    kind: "reveal",
    headline: "Hidden until the reveal",
    detail: upload
      ? saleOpen
        ? `${UPLOAD_ART_BEFORE} When the sale ends or sells out, the creator reveals a secret and the platform beacon reveals another; together they assign every token at once.`
        : `The sale is over. The creator reveals first, then the platform beacon. ${UPLOAD_ART_BEFORE}`
      : saleOpen
        ? "Nobody, the creator included, can know which art your token gets yet. When the sale ends or sells out, the creator reveals a secret and the platform beacon reveals another; together they fix every token’s art at once."
        : "The sale is over. The creator reveals first, then the platform beacon; the art appears the moment the collection is final.",
    ...(saleEnds ? { saleEnds } : {}),
    ...(deadline ? { deadline } : {}),
  };
}

// ---------------------------------------------------------------------------
// Polling

/** Poll interval with exponential backoff after failed reads: base, 2×, 4× … up to max. */
export function pollDelay(baseMs: number, failures: number, maxMs: number): number {
  const f = Math.max(0, Math.min(10, Math.floor(failures)));
  return Math.min(maxMs, baseMs * 2 ** f);
}
