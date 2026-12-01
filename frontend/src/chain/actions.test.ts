import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Collection, Listing } from "./schemas";

const BUYER = "g1nelq24z8gwzmusc82fhacxpe9s785s68l8l2ap";
const SELLER = "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06";
const MARKET = "g15va3g3d4r3u7m6eageja6s62258llfm69m3ws7";

const state = {
  collection: {} as Collection,
  height: 799_350,
  price: 3_000_000,
  eligible: { phase: 0, kind: "public", eligible: true, reason: "public", remainingCap: 3, price: 3_000_000 },
  listing: null as Listing | null,
  owner: SELLER,
  approved: null as string | null,
  approvedAll: false,
  paused: false,
  uploadStatus: { ready: true, reason: "ready" } as { ready: boolean; reason: string },
  compositionFails: false,
  beaconCommit: "ab".repeat(32) as string | null,
};

vi.mock("./realms", () => ({
  realms: {
    collection: async () => state.collection,
    height: async () => state.height,
    price: async () => state.price,
    eligible: async () => state.eligible,
    tokenListing: async () => state.listing,
    ownerOf: async () => state.owner,
    approvedFor: async () => state.approved,
    approvedForAll: async () => state.approvedAll,
    paused: async () => state.paused,
    uploadStatus: async () => state.uploadStatus,
    provenance: async () => ({ beaconCommit: state.beaconCommit }),
    setComposition: async () => {
      if (state.compositionFails) throw new Error("query gas exceeded");
      return {};
    },
  },
}));

const { planBuy, planCancel, planList, planMint, planTransfer, recheckPlan } = await import("./actions");
const { realmAddress } = await import("./address");
const { chain } = await import("@/config/chain");

const base: Collection = {
  id: "1", name: "Onyx E2E", symbol: "OE2E", description: "", creator: SELLER, engineID: "genesis", params: "",
  maxSupply: 24, minted: 4, royaltyBps: 500, state: "minting", startHeight: 1, endHeight: 2, revealDeadline: 0,
  badge: "pending", minter: "", engineAuthor: SELLER, engineFeeBps: 0, beaconSource: "committed",
};
const listing: Listing = { id: "1", cid: "1", tid: "4", seller: SELLER, price: 10_000_000, deposit: 407_700, moves: 1, engineFeeBps: 0 };

beforeEach(() => {
  state.collection = { ...base };
  state.price = 3_000_000;
  state.eligible = { ...state.eligible, eligible: true, remainingCap: 3 };
  state.listing = { ...listing };
  state.owner = SELLER;
  state.approved = null;
  state.approvedAll = false;
  state.paused = false;
  state.uploadStatus = { ready: true, reason: "ready" };
  state.compositionFails = false;
  state.beaconCommit = "ab".repeat(32);
});

describe("pre-flight: mint", () => {
  const intent = (over = {}) => ({ collection: base, count: 2, maxUnitPrice: 3_000_000, proof: "", ...over });
  it("refuses an uploaded collection whose artwork set is not ready (T14), allows a ready one", async () => {
    const { chain } = await import("@/config/chain");
    state.collection = { ...base, engineID: chain.uploadEngine!, params: "store:3" };
    state.uploadStatus = { ready: false, reason: "unbound" };
    await expect(planMint(BUYER, intent())).rejects.toThrow(/not locked to it \(unbound\)/);
    state.uploadStatus = { ready: true, reason: "ready" };
    expect((await planMint(BUYER, intent())).messages).toHaveLength(1);
    state.compositionFails = true; // odds unreadable (upload review M1): no mint
    await expect(planMint(BUYER, intent())).rejects.toThrow(/odds .* could not be read/);
  });
  it("refuses while the platform beacon has not committed (core MintTo would refuse), not for other sources", async () => {
    state.beaconCommit = null;
    await expect(planMint(BUYER, intent())).rejects.toThrow(/Waiting for the platform beacon/);
    state.collection = { ...base, beaconSource: "gno.land/r/x/randomness/drand" };
    expect((await planMint(BUYER, intent())).messages).toHaveLength(1);
    state.collection = { ...base };
    state.beaconCommit = "cd".repeat(32);
    expect((await planMint(BUYER, intent())).messages).toHaveLength(1);
  });
  it("plans Mint with the reviewed price as the ceiling", async () => {
    const p = await planMint(BUYER, intent());
    expect(p.messages[0]!.value.args).toEqual(["1", "2", "3000000", ""]);
    expect(p.key).toBe(`mint:1:${BUYER}`);
  });
  it.each([
    ["price rose above the reviewed one", () => (state.price = 3_500_000), /above the 3 GNOT you reviewed/],
    ["no phase open", () => (state.price = -1), /No sale phase/],
    ["not eligible", () => (state.eligible = { ...state.eligible, eligible: false, reason: "allowlist only" }), /not eligible: allowlist only/],
    ["over the wallet cap", () => (state.eligible = { ...state.eligible, remainingCap: 1 }), /can mint 1 more/],
    ["sold out", () => (state.collection = { ...base, minted: 23 }), /Only 1 tokens are left/],
    ["sale over", () => (state.collection = { ...base, state: "closed" }), /not on sale/],
  ])("refuses: %s", async (_n, setup, re) => {
    setup();
    await expect(planMint(BUYER, intent())).rejects.toThrow(re);
  });
});

describe("pre-flight: market", () => {
  it("buys at the listing's live price", async () => {
    const p = await planBuy(BUYER, base, listing);
    expect(p.messages[0]!.value).toMatchObject({ func: "Buy", args: ["1", "4", "10000000"], send: "10407700ugnot" });
  });
  it("refuses a buy when the price changed, the listing is gone, or it is your own", async () => {
    state.listing = { ...listing, price: 12_000_000 };
    await expect(planBuy(BUYER, base, listing)).rejects.toThrow(/changed the price from 10 GNOT to 12 GNOT/);
    state.listing = null;
    await expect(planBuy(BUYER, base, listing)).rejects.toThrow(/no longer available/);
    state.listing = { ...listing };
    await expect(planBuy(SELLER, base, listing)).rejects.toThrow(/your own/);
    state.listing = { ...listing, deposit: 5_000_001 };
    await expect(planBuy(BUYER, base, listing)).rejects.toThrow(/deposit return .* outside the platform's bounds/);
    state.listing = { ...listing };
    state.paused = true;
    await expect(planBuy(BUYER, base, listing)).rejects.toThrow(/paused/);
  });
  it("lists with Approve, or List alone when the market is already approved", async () => {
    state.collection = { ...base, state: "final" };
    state.listing = null;
    expect((await planList(SELLER, base, "4", 10_000_000)).messages.map((m) => m.value.func)).toEqual(["Approve", "List"]);
    state.approved = MARKET;
    expect((await planList(SELLER, base, "4", 10_000_000)).messages.map((m) => m.value.func)).toEqual(["List"]);
    state.approved = null;
    state.approvedAll = true;
    expect((await planList(SELLER, base, "4", 10_000_000)).messages.map((m) => m.value.func)).toEqual(["List"]);
  });
  it("refuses to list before Final, for a non-owner, or twice", async () => {
    state.listing = null;
    await expect(planList(SELLER, base, "4", 1)).rejects.toThrow(/locked until the reveal/);
    state.collection = { ...base, state: "final" };
    await expect(planList(BUYER, base, "4", 1)).rejects.toThrow(/not the owner/);
    state.listing = { ...listing };
    await expect(planList(SELLER, base, "4", 1)).rejects.toThrow(/already listed/);
  });
  it("sends a token in this core's argument order, cancelling the owner's own listing in the same tx", async () => {
    state.collection = { ...base, state: "final" };
    state.listing = null;
    const plain = await planTransfer(SELLER, base, "4", `  ${BUYER} `);
    expect(plain.messages.map((m) => m.value.func)).toEqual(["TransferFrom"]);
    expect(plain.messages[0]!.value.args).toEqual(["1", "4", SELLER, BUYER]); // sinopia3 (cid, tid, from, to)
    expect(plain.messages[0]!.value.send).toBe("");
    state.listing = { ...listing };
    expect((await planTransfer(SELLER, base, "4", BUYER)).messages.map((m) => m.value.func)).toEqual(["Cancel", "TransferFrom"]);
    state.listing = { ...listing, seller: BUYER }; // a stale listing of an earlier owner is not ours to cancel
    expect((await planTransfer(SELLER, base, "4", BUYER)).messages.map((m) => m.value.func)).toEqual(["TransferFrom"]);
  });
  it("refuses a bad, own or platform-realm recipient, a non-owner and a locked collection", async () => {
    state.listing = null;
    await expect(planTransfer(SELLER, { ...base, state: "final" }, "4", "g1short")).rejects.toThrow(/not a gno.land address/);
    await expect(planTransfer(SELLER, base, "4", SELLER)).rejects.toThrow(/your own address/);
    await expect(planTransfer(SELLER, base, "4", await realmAddress(chain.realms.market))).rejects.toThrow(/Sinopia realm/);
    await expect(planTransfer(SELLER, base, "4", await realmAddress(chain.realms.core))).rejects.toThrow(/Sinopia realm/);
    await expect(planTransfer(SELLER, base, "4", BUYER)).rejects.toThrow(/locked until the reveal/);
    state.collection = { ...base, state: "final" };
    await expect(planTransfer(BUYER, base, "4", SELLER)).rejects.toThrow(/not the owner/);
    state.collection = { ...base, state: "final", soulbound: true };
    await expect(planTransfer(SELLER, base, "4", BUYER)).rejects.toThrow(/non-transferable/);
  });
  it("cancels only the seller's live listing", async () => {
    expect((await planCancel(SELLER, base, listing)).messages[0]!.value.args).toEqual(["1", "4"]);
    await expect(planCancel(BUYER, base, listing)).rejects.toThrow(/Only the seller/);
  });
});

describe("re-check right before the wallet opens", () => {
  it("passes when nothing changed since the summary was built", async () => {
    const planner = (c: string) => planBuy(c, base, listing);
    const reviewed = await planner(BUYER);
    await expect(recheckPlan(planner, reviewed)).resolves.toBeUndefined();
  });
  it("refuses in plain language when the seller changed the price meanwhile (QA step 18)", async () => {
    const planner = (c: string) => planBuy(c, base, listing);
    const reviewed = await planner(BUYER);
    state.listing = { ...listing, price: 12_500_000 };
    await expect(recheckPlan(planner, reviewed)).rejects.toThrow(/changed the price from 10 GNOT to 12.5 GNOT/);
  });
  it("refuses when the listing sold while the summary was open", async () => {
    const planner = (c: string) => planBuy(c, base, listing);
    const reviewed = await planner(BUYER);
    state.listing = null;
    await expect(recheckPlan(planner, reviewed)).rejects.toThrow(/no longer available/);
  });
  it("refuses a plan that would now be built differently", async () => {
    state.collection = { ...base, state: "final" };
    state.listing = null;
    const planner = (c: string) => planList(c, { ...base, state: "final" }, "4", 10_000_000);
    const reviewed = await planner(SELLER); // Approve + List
    expect(reviewed.messages.map((m) => m.value.func)).toEqual(["Approve", "List"]);
    state.listing = null;
    state.approved = MARKET; // approval landed meanwhile: the plan would now be List only
    await expect(recheckPlan(planner, reviewed)).rejects.toThrow(/details changed/);
  });
});
