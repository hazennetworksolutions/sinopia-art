import { describe, expect, it } from "vitest";
import { chain } from "@/config/chain";
import { realmAddress } from "./address";
import {
  approveMarketMsg,
  assertAllowed,
  buyMsg,
  cancelListingMsg,
  listMsgs,
  mintMsg,
  MsgValidationError,
  updatePriceMsg,
  type MsgCall,
} from "./msgs";

/**
 * Golden messages: the exact MsgCall JSON Adena receives, checked against
 * the realm signatures and the calls that succeeded on onyx-1
 * (docs/onyx-mvp-results.md, "sinopia3 deployment"):
 *   mint.Mint ×2 (buyer, 3 GNOT)      args ["1","2","3000000",""] send 6 GNOT
 *   core.Approve tid 4 → market       args ["1","4","g15va3g…m3ws7"]
 *   market.List tid 4 @ 3 GNOT        args ["1","4","3000000"]
 *   market.Buy                        args ["1","4","3000000"] send 3.407 GNOT (price + deposit return)
 */

const BUYER = "g1nelq24z8gwzmusc82fhacxpe9s785s68l8l2ap";
const DEPLOYER = "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06";
const MARKET_ADDR = "g15va3g3d4r3u7m6eageja6s62258llfm69m3ws7"; // onyx-mvp-results package table (sinopia3)
const { core, mint, market } = chain.realms;

describe("golden MsgCall JSON", () => {
  it("market realm address matches the deployed address", async () => {
    expect(await realmAddress(market)).toBe(MARKET_ADDR);
  });

  it("mint.Mint(cid, count, maxUnitPrice, proof) sends count × maxUnitPrice", () => {
    expect(mintMsg(BUYER, "1", 2, 3_000_000, "")).toEqual({
      type: "/vm.m_call",
      value: {
        caller: BUYER,
        send: "6000000ugnot",
        max_deposit: "925500ugnot",
        pkg_path: mint,
        func: "Mint",
        args: ["1", "2", "3000000", ""],
      },
    });
  });

  it("market.Buy(cid, tid, expectedPrice) sends the price plus the listing's pinned deposit return", () => {
    expect(chain.listingDepositUgnot).toBe(407_700);
    expect(chain.listingDepositMaxUgnot).toBe(5_000_000);
    expect(buyMsg(BUYER, { cid: "1", tid: "4", price: 3_000_000, deposit: 407_700 })).toEqual({
      type: "/vm.m_call",
      value: { caller: BUYER, send: "3407700ugnot", max_deposit: "310000ugnot", pkg_path: market, func: "Buy", args: ["1", "4", "3000000"] },
    });
    // code review L2: a listing pinned under another listing.deposit sends its own value
    expect(buyMsg(BUYER, { cid: "1", tid: "4", price: 3_000_000, deposit: 4_077_000 }).value.send).toBe("7077000ugnot");
    expect(buyMsg(BUYER, { cid: "1", tid: "4", price: 3_000_000, deposit: 0 }).value.send).toBe("3000000ugnot");
  });

  it("market.Buy refuses a deposit return outside 0..listingDepositMaxUgnot", () => {
    expect(() => buyMsg(BUYER, { cid: "1", tid: "4", price: 1, deposit: 5_000_001 })).toThrow(MsgValidationError);
    expect(() => buyMsg(BUYER, { cid: "1", tid: "4", price: 1, deposit: -1 })).toThrow(MsgValidationError);
  });

  it("core.Approve + market.List in one transaction, no coins attached", async () => {
    expect(await listMsgs(DEPLOYER, "1", "4", 10_000_000)).toEqual([
      {
        type: "/vm.m_call",
        value: { caller: DEPLOYER, send: "", max_deposit: "310000ugnot", pkg_path: core, func: "Approve", args: ["1", "4", MARKET_ADDR] },
      },
      {
        type: "/vm.m_call",
        value: { caller: DEPLOYER, send: "", max_deposit: "620000ugnot", pkg_path: market, func: "List", args: ["1", "4", "10000000"] },
      },
    ]);
    // Already approved (pre-flight read): List only.
    expect((await listMsgs(DEPLOYER, "1", "4", 10_000_000, true)).map((m) => m.value.func)).toEqual(["List"]);
  });

  it("market.Cancel / UpdatePrice take the token (cid, tid)", () => {
    const l = { cid: "1", tid: "12" };
    expect(cancelListingMsg(DEPLOYER, l).value).toMatchObject({ func: "Cancel", args: ["1", "12"], send: "", pkg_path: market });
    expect(updatePriceMsg(DEPLOYER, l, 5).value).toMatchObject({ func: "UpdatePrice", args: ["1", "12", "5"], send: "" });
  });
});

describe("storage deposit caps cover every measured deposit", () => {
  // Measured on onyx-1 (sinopia2, StorageDepositEvent) and in the realms' z_bytes_* filetests.
  const cases: [string, MsgCall, number][] = [
    ["Mint 1 (first mint of a wallet)", mintMsg(BUYER, "1", 1, 1, ""), 410_800],
    ["Mint 2 (first mint of a wallet)", mintMsg(BUYER, "1", 2, 1, ""), 616_100],
    ["List", (() => listMsgsSync())(), 410_100],
    ["Buy (buyer's first token of the collection)", buyMsg(BUYER, { cid: "1", tid: "4", price: 1, deposit: 407_700 }), 205_000],
  ];
  function listMsgsSync(): MsgCall {
    return { type: "/vm.m_call", value: { caller: BUYER, send: "", max_deposit: "620000ugnot", pkg_path: market, func: "List", args: ["1", "4", "1"] } };
  }
  for (const [name, m, measured] of cases) {
    it(name, () => {
      const cap = Number(/^(\d+)ugnot$/.exec(m.value.max_deposit)?.[1]);
      expect(cap).toBeGreaterThanOrEqual(measured * 1.3);
    });
  }
  it("Approve", async () => {
    const m = await approveMarketMsg(BUYER, "1", "4");
    expect(Number(m.value.max_deposit.replace("ugnot", ""))).toBeGreaterThanOrEqual(204_400 * 1.3);
  });
});

describe("builders refuse bad input", () => {
  it.each([
    () => mintMsg(BUYER, "1", 0, 1, ""),
    () => mintMsg(BUYER, "1", 11, 1, ""),
    () => mintMsg(BUYER, "1", 1.5, 1, ""),
    () => mintMsg(BUYER, "1", 1, 1.5, ""),
    () => mintMsg(BUYER, "1", 1, -1, ""),
    () => mintMsg(BUYER, "01", 1, 1, ""),
    () => mintMsg(BUYER, "1", 1, 1, "not-hex"),
    () => mintMsg(BUYER, "1", 1, 1_000_000_000_000_001, ""),
    () => mintMsg("g1notanaddress", "1", 1, 1, ""),
    () => buyMsg(BUYER, { cid: "1-4", tid: "1", price: 1, deposit: 0 }),
    () => buyMsg(BUYER, { cid: "1", tid: "0", price: 1, deposit: 0 }),
    () => buyMsg(BUYER, { cid: "1", tid: "1", price: Number.MAX_SAFE_INTEGER + 2, deposit: 0 }),
    () => cancelListingMsg(BUYER, { cid: "1", tid: "1\n2" }),
  ])("case %#", (f) => {
    expect(f).toThrow();
  });

  it("does integer math beyond 2^53 for count × price", () => {
    const m = mintMsg(BUYER, "1", 10, 1_000_000_000_000_000, "");
    expect(m.value.send).toBe("10000000000000000ugnot");
  });

  it("builds a free mint (a phase priced 0) with an empty send", () => {
    const m = mintMsg(BUYER, "1", 3, 0, "");
    expect(m.value.args).toEqual(["1", "3", "0", ""]);
    expect(m.value.send).toBe("");
  });

  it("still refuses a market price of 0", () => {
    expect(() => buyMsg(BUYER, { cid: "1", tid: "1", price: 0, deposit: 0 })).toThrow();
  });

  it("accepts a merkle proof of hex hashes", () => {
    const h = "a".repeat(64);
    expect(mintMsg(BUYER, "1", 1, 1, `${h},${h}`).value.args[3]).toBe(`${h},${h}`);
  });
});

describe("allowlist (assertAllowed)", () => {
  const good = () => buyMsg(BUYER, { cid: "1", tid: "4", price: 10_000_000, deposit: 407_700 });
  const tamper = (f: (v: MsgCall["value"]) => void): MsgCall => {
    const m = structuredClone(good());
    f(m.value);
    return m;
  };

  it("passes builder output and totals coins", async () => {
    const [c] = await assertAllowed([good()], BUYER);
    expect(c!.sendUgnot).toBe(10_407_700n);
    expect(c!.maxDepositUgnot).toBe(310_000n);
  });

  it.each([
    ["foreign pkg_path", tamper((v) => (v.pkg_path = "gno.land/r/evil/market"))],
    ["user-chosen realm", tamper((v) => (v.pkg_path = chain.realms.gallery))],
    ["unknown func", tamper((v) => (v.func = "Withdraw"))],
    ["other caller", tamper((v) => (v.caller = DEPLOYER))],
    ["overpaying send", tamper((v) => (v.send = "20000000ugnot"))],
    ["less than the price", tamper((v) => (v.send = "9999999ugnot"))],
    ["deposit return above the platform cap", tamper((v) => (v.send = "15000001ugnot"))],
    ["other denom", tamper((v) => (v.send = "10000000foo"))],
    ["no deposit cap", tamper((v) => (v.max_deposit = ""))],
    ["deposit cap above the table", tamper((v) => (v.max_deposit = "100000000ugnot"))],
    ["extra argument", tamper((v) => v.args.push("x"))],
  ])("refuses %s", async (_name, m) => {
    await expect(assertAllowed([m], BUYER)).rejects.toBeInstanceOf(MsgValidationError);
  });

  it("refuses an Approve that names anyone but the market", async () => {
    const m = await approveMarketMsg(BUYER, "1", "4");
    m.value.args[2] = DEPLOYER;
    await expect(assertAllowed([m], BUYER)).rejects.toThrow(/market realm/);
  });

  it("refuses extra fields and non-call messages", async () => {
    const extra = { ...good(), value: { ...good().value, memo: "x" } } as unknown as MsgCall;
    await expect(assertAllowed([extra], BUYER)).rejects.toThrow(/fields/);
    const send = { type: "/bank.MsgSend", value: {} } as unknown as MsgCall;
    await expect(assertAllowed([send], BUYER)).rejects.toThrow(/realm calls/);
    await expect(assertAllowed([], BUYER)).rejects.toThrow(/no messages/);
  });
});
