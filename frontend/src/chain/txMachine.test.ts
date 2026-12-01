import { afterEach, describe, expect, it } from "vitest";
import { humanizeChainError, describeError, PreflightError, TxFailedError, WalletError } from "./errors";
import { __clearPendingForTests, forgetPending, PENDING_TTL_MS, pendingFor, rememberPending } from "./pending";
import type { PreparedTx } from "./tx";
import { INITIAL_TX, isBusy, txReducer, type TxEvent, type TxState } from "./txMachine";

const prepared = { plan: { key: "buy:1", caller: "g1x", messages: [] } } as unknown as PreparedTx;
const run = (events: TxEvent[], from: TxState = INITIAL_TX) => events.reduce(txReducer, from);

describe("tx state machine", () => {
  it("walks the happy path", () => {
    const s = run([
      { type: "connect" },
      { type: "prepare" },
      { type: "prepared", prepared },
      { type: "confirm" },
      { type: "broadcast", hash: "h" },
      { type: "confirmed", hash: "h", height: 7 },
    ]);
    expect(s).toEqual({ phase: "confirmed", hash: "h", height: 7 });
  });

  it("never signs without a review step", () => {
    expect(run([{ type: "connect" }, { type: "prepare" }, { type: "confirm" }]).phase).toBe("preparing");
    expect(run([{ type: "confirm" }]).phase).toBe("idle");
  });

  it("ignores events that do not fit (late callbacks cannot rewind)", () => {
    const confirmed: TxState = { phase: "confirmed", hash: "h", height: 1 };
    expect(txReducer(confirmed, { type: "broadcast", hash: "x" })).toBe(confirmed);
    expect(txReducer(confirmed, { type: "prepared", prepared })).toBe(confirmed);
    const review: TxState = { phase: "review", prepared };
    expect(txReducer(review, { type: "connect" })).toBe(review); // double click
  });

  it("cancel only before signing", () => {
    expect(txReducer({ phase: "review", prepared }, { type: "cancel" }).phase).toBe("idle");
    const waiting: TxState = { phase: "awaiting-signature", prepared };
    expect(txReducer(waiting, { type: "cancel" })).toBe(waiting);
    expect(txReducer(waiting, { type: "reset" })).toBe(waiting);
  });

  it("an unknown outcome is sticky until confirmed, proven failed, or acknowledged", () => {
    const u = run([{ type: "unknown", hash: "h", detail: "lost" }], { phase: "confirming", prepared, hash: "h" });
    expect(u).toMatchObject({ phase: "unknown", hash: "h", key: "buy:1" });
    expect(txReducer(u, { type: "connect" })).toBe(u); // no new attempt
    expect(txReducer(u, { type: "fail", title: "x", detail: "y" })).toBe(u); // unrelated failure
    expect(txReducer(u, { type: "fail", title: "x", detail: "y", hash: "h" }).phase).toBe("failed");
    expect(txReducer(u, { type: "confirmed", hash: "other", height: 1 })).toBe(u);
    expect(txReducer(u, { type: "confirmed", hash: "h", height: 1 }).phase).toBe("confirmed");
    expect(txReducer(u, { type: "reset" }).phase).toBe("idle");
    expect(isBusy(u)).toBe(false);
  });

  it("restores a pending attempt instead of preparing a new one", () => {
    const s = run([{ type: "connect" }, { type: "prepare" }, { type: "pending", hash: null, detail: "d", key: "mint:1:g1x" }]);
    expect(s).toMatchObject({ phase: "unknown", hash: null, key: "mint:1:g1x" });
  });

  it("marks active phases busy", () => {
    expect(isBusy({ phase: "review", prepared })).toBe(true);
    expect(isBusy({ phase: "awaiting-signature", prepared })).toBe(true);
    expect(isBusy(INITIAL_TX)).toBe(false);
  });
});

describe("pending registry", () => {
  afterEach(__clearPendingForTests);
  it("remembers, expires and forgets", () => {
    rememberPending("k", "h", "d", 1_000);
    expect(pendingFor("k", 1_000 + PENDING_TTL_MS)?.hash).toBe("h");
    expect(pendingFor("k", 1_001 + PENDING_TTL_MS)).toBeNull();
    rememberPending("k", null, "d");
    forgetPending("k");
    expect(pendingFor("k")).toBeNull();
  });
});

describe("chain error decoding", () => {
  it.each([
    ["wallet cap: 3 per wallet, already minted 2", /allows 3 per wallet.*minted 2/],
    ["unit price at this block is 3000000ugnot, above maxUnitPrice 2500000", /moved to 3 GNOT.*at most 2.5 GNOT/],
    ["price is 10000000ugnot, expected 9999999", /changed the price to 10 GNOT/],
    ["listing is stale: the token moved or approval was revoked since it was listed", /no longer valid/],
    ["VM panic: unknown listing 1", /sold or cancelled/],
    ["no sale phase is open at height 799999", /No sale phase/],
    ["paused: trade", /paused “trade”/],
    ["not enough deposit to cover the storage usage: requires 900000ugnot for 9000 bytes", /cap was too low.*0.9 GNOT/],
    ["insufficient funds to pay for fees; 10ugnot < 30000ugnot", /balance is not enough/],
    ["out of gas in location: x", /ran out of gas/],
  ])("%s", (log, re) => {
    expect(humanizeChainError(log)).toMatch(re);
  });

  it("falls back to the realm's panic text, stripped of hidden characters", () => {
    expect(humanizeChainError('panic: "creator‮ only"')).toBe("Creator only");
    expect(humanizeChainError("garbage")).toBe("The chain rejected this transaction.");
  });

  it("maps every error class to a title", () => {
    expect(describeError(new WalletError("rejected", "no")).title).toBe("Declined in Adena");
    expect(describeError(new TxFailedError("h", "wallet cap: 1 per wallet, already minted 1")).detail).toMatch(/per wallet/);
    expect(describeError(new PreflightError("Sold out.")).detail).toBe("Sold out. Nothing was signed.");
  });
});
