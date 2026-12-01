import { describe, expect, it } from "vitest";
import { failureCode, humanizeChainError, PreflightError, TransportError, TxFailedError, WalletError } from "./errors";
import type { GnoEvent } from "./indexer";
import {
  formatCountdown,
  mintCost,
  mintedRange,
  mintSteps,
  msUntil,
  newBuckets,
  phaseRows,
  pollDelay,
  rangeIds,
  retryAdvice,
  revealOutlook,
  saleClock,
  walletStage,
  type CostInput,
} from "./mintFlow";
import { chain } from "@/config/chain";
import type { PreparedTx } from "./tx";
import type { Phase } from "./schemas";

const GNOT = 1_000_000;

describe("mint error mapping", () => {
  it("humanizes the mint-path panics of mint/v1 and core", () => {
    expect(humanizeChainError("panic: only 0 tokens left")).toMatch(/^Sold out/);
    expect(humanizeChainError("panic: only 2 tokens left")).toMatch(/Only 2 tokens were left/);
    expect(humanizeChainError('panic: collection is not minting (state closed)')).toMatch(/collection is closed/);
    expect(humanizeChainError("panic: waiting for the beacon commitment; minting has not opened")).toMatch(/beacon/);
    expect(humanizeChainError("panic: wallet cap: 3 per wallet, already minted 3")).toMatch(/3 per wallet/);
  });

  it.each([
    [new TxFailedError("h", "panic: only 0 tokens left"), "sold-out"],
    [new TxFailedError("h", "panic: only 3 tokens left"), "limit"],
    [new TxFailedError("h", "panic: no sale phase is open at height 9"), "not-open"],
    [new TxFailedError("h", "panic: collection is not minting (state closed)"), "not-open"],
    [new TxFailedError("h", "panic: wallet cap: 2 per wallet, already minted 2"), "limit"],
    [new TxFailedError("h", "panic: address is not in this phase's allowlist (users)"), "not-eligible"],
    [new TxFailedError("h", "panic: unit price at this block is 5ugnot, above maxUnitPrice 4"), "price-moved"],
    [new TxFailedError("h", "insufficient funds to pay for fees"), "insufficient-funds"],
    [new TxFailedError("h", "panic: waiting for the beacon commitment; minting has not opened"), "beacon"],
    [new WalletError("rejected", "You declined"), "rejected"],
    [new WalletError("locked", "locked"), "locked"],
    [new WalletError("timeout", "no answer"), "locked"],
    [new WalletError("insufficient-funds", "x"), "insufficient-funds"],
    [new WalletError("wrong-network", "x"), "wrong-network"],
    [new PreflightError("Only 0 tokens are left."), "sold-out"],
    [new PreflightError("This wallet can mint 0 more in this sale."), "limit"],
    [new PreflightError("This collection is not on sale right now."), "not-open"],
    [new PreflightError("This wallet is not eligible: address is not in this phase's allowlist (users)."), "not-eligible"],
    [new PreflightError("This wallet is not eligible: wallet cap reached."), "limit"],
    [new TransportError("down"), "network"],
    [new Error("boom"), "unknown"],
  ] as const)("classifies %s", (err, code) => {
    expect(failureCode(err)).toBe(code);
  });

  it("says whether a retry is safe", () => {
    expect(retryAdvice("rejected").safe).toBe(true);
    expect(retryAdvice("sold-out").safe).toBe(false);
    expect(retryAdvice("pending-popup").safe).toBe(false);
    expect(retryAdvice(undefined).next).toMatch(/Nothing was minted/);
  });
});

describe("cost breakdown", () => {
  const base: CostInput = {
    unitPrice: 10 * GNOT,
    count: 2,
    engineFeeBps: 100,
    primaryBps: 250,
    collectionMinted: 5,
    core4: false,
    gasWanted: 37_000_000,
    gasPrice: { ugnot: 1, gas: 1000 },
    balance: null,
  };

  it("adds price, deposit and fee; a wallet's first mint pays the balance entry once", () => {
    const c = mintCost({ ...base, mintedBefore: 0 });
    expect(c.subtotal).toBe(20_000_000n);
    expect(c.split).toEqual({ protocol: 500_000n, engine: 200_000n, creator: 19_300_000n });
    expect(c.firstMint).toBe(true);
    expect(c.firstMintDeposit).toBe(205_000n);
    expect(c.deposit).toBe(205_000n + 2n * 206_000n);
    expect(c.fee).toBe(37_000n);
    expect(c.total).toBe(20_000_000n + 617_000n + 37_000n);
    expect(c.enough).toBeNull();
    expect(c.shortfall).toBe(0n);
  });

  it("drops the first-mint part for a wallet that already minted", () => {
    const c = mintCost({ ...base, mintedBefore: 1 });
    expect(c.firstMint).toBe(false);
    expect(c.firstMintDeposit).toBe(0n);
    expect(c.deposit).toBe(412_000n);
  });

  it("treats an unknown wallet as a first mint (upper estimate)", () => {
    const c = mintCost(base);
    expect(c.firstMint).toBeNull();
    expect(c.deposit).toBe(617_000n);
    expect(c.split).not.toBeNull();
    expect(mintCost({ ...base, primaryBps: undefined }).split).toBeNull();
  });

  it("adds sinopia4's first-owner run and new 128-token buckets", () => {
    expect(newBuckets(0, 1)).toBe(1);
    expect(newBuckets(127, 2)).toBe(1); // tid 129 opens bucket 2
    expect(newBuckets(5, 10)).toBe(0);
    expect(newBuckets(120, 10)).toBe(1);
    const c = mintCost({ ...base, core4: true, collectionMinted: 127, mintedBefore: 1 });
    expect(c.deposit).toBe(412_000n + 4_100n + 107_000n);
  });

  it("compares the balance with the total", () => {
    const total = mintCost({ ...base, mintedBefore: 1 }).total;
    expect(mintCost({ ...base, mintedBefore: 1, balance: total }).enough).toBe(true);
    const short = mintCost({ ...base, mintedBefore: 1, balance: total - 5n });
    expect(short.enough).toBe(false);
    expect(short.shortfall).toBe(5n);
  });

  it("never quotes a fee below the floor", () => {
    expect(mintCost({ ...base, gasWanted: 10 }).fee).toBe(1_000n);
  });
});

describe("progress stepper", () => {
  const prepared = { plan: { key: "mint:1:g1x", caller: "g1x", messages: [] } } as unknown as PreparedTx;
  const statuses = (s: Parameters<typeof mintSteps>[0], ready = false) => mintSteps(s, ready).map((x) => x.status);

  it("follows the transaction", () => {
    expect(statuses({ phase: "idle" })).toEqual(["todo", "todo", "todo", "todo"]);
    expect(statuses({ phase: "awaiting-signature", prepared })).toEqual(["active", "todo", "todo", "todo"]);
    expect(statuses({ phase: "confirming", prepared, hash: "h" })).toEqual(["done", "done", "active", "todo"]);
    expect(statuses({ phase: "confirmed", hash: "h", height: 42 })).toEqual(["done", "done", "done", "active"]);
    expect(statuses({ phase: "confirmed", hash: "h", height: 42 }, true)).toEqual(["done", "done", "done", "done"]);
    expect(mintSteps({ phase: "confirmed", hash: "h", height: 42 }, true)[2]!.detail).toBe("Block 42");
  });

  it("marks where it failed or became uncertain", () => {
    expect(statuses({ phase: "failed", title: "Declined in Adena", detail: "" })).toEqual(["error", "todo", "todo", "todo"]);
    expect(statuses({ phase: "failed", title: "Transaction failed on chain", detail: "", hash: "h" })).toEqual(["done", "done", "error", "todo"]);
    expect(statuses({ phase: "unknown", hash: "h", detail: "", key: "k" })).toEqual(["done", "done", "unknown", "todo"]);
    expect(statuses({ phase: "unknown", hash: null, detail: "", key: "k" })).toEqual(["unknown", "todo", "todo", "todo"]);
  });
});

describe("minted ids from events", () => {
  const pkgs = { mint: "gno.land/r/x/mint/v1", core: "gno.land/r/x/core" };
  const ev = (type: string, pkg: string, attrs: Record<string, string>): GnoEvent => ({
    type,
    pkg_path: pkg,
    attrs: Object.entries(attrs).map(([key, value]) => ({ key, value })),
  });

  it("reads mint/v1 Sale of this collection", () => {
    const r = mintedRange([ev("Sale", pkgs.mint, { cid: "4", first: "12", last: "14" })], "4", pkgs);
    expect(r).toEqual({ first: 12, last: 14, soldOut: false });
    expect(rangeIds(r!)).toEqual(["12", "13", "14"]);
  });

  it("falls back to core MintBatch and notices a sell-out", () => {
    const r = mintedRange(
      [ev("MintBatch", pkgs.core, { cid: "4", first: "7", last: "7" }), ev("CollectionState", pkgs.core, { cid: "4", state: "closed" })],
      "4",
      pkgs,
    );
    expect(r).toEqual({ first: 7, last: 7, soldOut: true });
  });

  it("ignores other packages, other collections and nonsense", () => {
    expect(mintedRange([ev("Sale", "gno.land/r/evil", { cid: "4", first: "1", last: "1" })], "4", pkgs)).toBeNull();
    expect(mintedRange([ev("Sale", pkgs.mint, { cid: "5", first: "1", last: "1" })], "4", pkgs)).toBeNull();
    expect(mintedRange([ev("Sale", pkgs.mint, { cid: "4", first: "9", last: "2" })], "4", pkgs)).toBeNull();
    expect(mintedRange([ev("Sale", pkgs.mint, { cid: "4", first: "1", last: "500" })], "4", pkgs)).toBeNull();
    expect(mintedRange(undefined, "4", pkgs)).toBeNull();
  });
});

describe("countdown and phase math", () => {
  const phase = (index: number, start: number, end: number, walletCap = 3, kind: Phase["kind"] = "public"): Phase => ({
    index, kind, set: "", startHeight: start, endHeight: end, startPrice: GNOT, floorPrice: GNOT, stepBlocks: 0, stepAmount: 0, walletCap,
  });
  const phases = [phase(0, 100, 199, 1, "allow"), phase(1, 200, 400, 3)];
  const live = { minted: 10, maxSupply: 100, state: "minting" as const };

  it("counts down from the last head, minus the time since", () => {
    expect(msUntil(110, 100, 3500)).toBe(35_000);
    expect(msUntil(110, 100, 3500, 5_000)).toBe(30_000);
    expect(msUntil(100, 110, 3500)).toBe(0);
    expect(msUntil(101, 100, 3500, 99_000)).toBe(0);
  });

  it("formats durations", () => {
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(65_400)).toBe("01:05");
    expect(formatCountdown(3_723_000)).toBe("01:02:03");
    expect(formatCountdown(90_061_000)).toBe("1 d 01:01:01");
    expect(formatCountdown(-5)).toBe("00:00");
  });

  it("knows what the sale clock counts to", () => {
    expect(saleClock(phases, 50, { ...live, state: "scheduled" })).toMatchObject({ status: "upcoming", target: { height: 100, kind: "start" } });
    expect(saleClock(phases, 150, live)).toMatchObject({ status: "live", phase: { index: 0 }, target: { height: 200, kind: "end" } });
    expect(saleClock(phases, 400, live)).toMatchObject({ status: "live", phase: { index: 1 } });
    expect(saleClock(phases, 401, live).status).toBe("ended");
    expect(saleClock(phases, 150, { ...live, minted: 100 }).status).toBe("sold-out");
    expect(saleClock([], 150, live).status).toBe("none");
    expect(saleClock(phases, 150, { ...live, state: "closed" }).status).toBe("ended");
  });

  it("lists phases with the wallet's remaining allowance", () => {
    const rows = phaseRows(phases, 150, { mintedBefore: 1, liveRemaining: 0 });
    expect(rows.map((r) => r.status)).toEqual(["live", "next"]);
    expect(rows.map((r) => r.allowance)).toEqual([0, 2]);
    const later = phaseRows([...phases, phase(2, 500, 600, 5)], 50, { mintedBefore: 0 });
    expect(later.map((r) => r.status)).toEqual(["next", "later", "later"]);
    expect(later.map((r) => r.allowance)).toEqual([1, 3, 5]);
    expect(phaseRows(phases, 300).map((r) => [r.status, r.allowance])).toEqual([["done", 0], ["live", null]]);
    // "no cap" from Eligible (-1 → MAX_SAFE_INTEGER) shows as unlimited
    expect(phaseRows(phases, 300, { liveRemaining: Number.MAX_SAFE_INTEGER })[1]!.allowance).toBeNull();
  });

  it("backs off polling after failures, up to a ceiling", () => {
    expect(pollDelay(4000, 0, 60_000)).toBe(4000);
    expect(pollDelay(4000, 2, 60_000)).toBe(16_000);
    expect(pollDelay(4000, 9, 60_000)).toBe(60_000);
    expect(pollDelay(4000, -3, 60_000)).toBe(4000);
  });
});

describe("after the mint", () => {
  const c = { state: "minting" as const, endHeight: 1000, revealDeadline: 5000, mode: undefined, engineID: "gno.land/r/demo/engines/genesis" };
  const uploaded = { ...c, engineID: chain.uploadEngine! };

  it("explains the reveal mode", () => {
    const o = revealOutlook(c, 900);
    expect(o.kind).toBe("reveal");
    expect(o.saleEnds).toBe(1000);
    expect(o.deadline).toBe(5000);
    expect(revealOutlook({ ...c, state: "revealing" }, 1200).saleEnds).toBeUndefined();
  });

  it("explains open mode and final collections", () => {
    const o = revealOutlook({ ...c, mode: "open", revealDeadline: 0 }, 900);
    expect(o.kind).toBe("open");
    expect(o.deadline).toBeUndefined();
    expect(o.detail).toMatch(/public salt/);
    expect(revealOutlook({ ...c, state: "final" }, 900).kind).toBe("final");
    expect(revealOutlook({ ...c, state: "final" }, 900).detail).toMatch(/chain’s own rendering/);
  });

  it("speaks of the artist's uploaded artworks for uploaded collections", () => {
    expect(chain.uploadEngine).toBeTruthy();
    const before = revealOutlook(uploaded, 900);
    expect(before.kind).toBe("reveal");
    expect(before.saleEnds).toBe(1000);
    expect(before.detail).toMatch(/one of the artist’s uploaded artworks, assigned by the reveal; nobody, the creator included, can choose which/);
    expect(before.detail).not.toMatch(/rendering/);
    expect(revealOutlook({ ...uploaded, state: "revealing" }, 1200).detail).toMatch(/assigned by the reveal/);
    const after = revealOutlook({ ...uploaded, state: "final" }, 900);
    expect(after.kind).toBe("final");
    expect(after.detail).not.toMatch(/rendering/);
    expect(after.detail).toMatch(/On-chain files are read from the chain; IPFS files are fetched from public gateways and checked against the sha256 stored on chain/);
    const open = revealOutlook({ ...uploaded, mode: "open", revealDeadline: 0 }, 900);
    expect(open.kind).toBe("open");
    expect(open.detail).toMatch(/uploaded artworks/);
  });
});

describe("wallet onboarding stage", () => {
  const w = { installed: true, account: null, errorCode: null, chainId: "onyx-1" } as const;
  it.each([
    [{ ...w, installed: null }, "checking"],
    [{ ...w, installed: false }, "no-extension"],
    [{ ...w, errorCode: "not-installed" as const }, "no-extension"],
    [w, "disconnected"],
    [{ ...w, errorCode: "locked" as const }, "locked"],
    [{ ...w, errorCode: "timeout" as const }, "locked"],
    [{ ...w, errorCode: "wrong-network" as const }, "wrong-network"],
    [{ ...w, account: { address: "g1x", chainId: "test5" } }, "wrong-network"],
    [{ ...w, account: { address: "g1x", chainId: "onyx-1" }, errorCode: "account-changed" as const }, "account-changed"],
    [{ ...w, account: { address: "g1x", chainId: "onyx-1" } }, "ready"],
  ])("%o → %s", (input, stage) => {
    expect(walletStage(input)).toBe(stage);
  });
});
