import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chain } from "@/config/chain";
import { mockRealms } from "./mock/realms.mock";
import { DEMO_ADDRESS } from "./mock/fixtures";
import type { PreparedTx } from "./tx";

/**
 * The live IPFS drop of mock mode (#10 "Smalti", store 5): minting at a fixed
 * price, every file on IPFS; selling it out reveals it a few blocks later and
 * the mock gateways serve bytes that pass the sha256 check.
 */

/** Runs a mock read while the fake clock advances (the adapter simulates latency with timers). */
async function settle<T>(p: Promise<T>, ms = 4_000): Promise<T> {
  await vi.advanceTimersByTimeAsync(ms);
  return p;
}

const mintTx = (count: number, unitPrice: number) =>
  ({ plan: { caller: DEMO_ADDRESS, messages: [{ value: { func: "Mint", args: ["10", String(count), String(unitPrice)] } }] } }) as unknown as PreparedTx;

describe("mock IPFS drop (#10)", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("is live at a fixed price with an all-IPFS sealed store", async () => {
    const c = await settle(mockRealms.collection("10"));
    expect(c).toMatchObject({ state: "minting", params: "store:5", maxSupply: 24 });
    expect(c.minted).toBeGreaterThan(0);
    const [phase] = await settle(mockRealms.phases("10"));
    expect(phase).toMatchObject({ kind: "public", startPrice: phase!.floorPrice, stepAmount: 0 });
    expect(await settle(mockRealms.uploadStatus("10"))).toMatchObject({ ready: true, badge: "ipfs", slots: 24 });
    const arts = await settle(mockRealms.storeArtworks("5", 0, 20));
    expect(arts.every((a) => a.kind === "ipfs" && a.cid !== "")).toBe(true);
    expect((await settle(mockRealms.tokenArtwork("10", "1"))).revealed).toBe(false);
  });

  it("reveals after selling out, and the IPFS bytes verify against the chain's sha256", async () => {
    const before = await settle(mockRealms.collection("10"));
    const left = before.maxSupply - before.minted;
    const out = await settle(mockRealms.send(mintTx(left, 3_000_000)), 5_000);
    expect(out.status).toBe("confirmed");
    expect((await settle(mockRealms.collection("10"))).state).toBe("closed");

    await vi.advanceTimersByTimeAsync(7 * chain.avgBlockMs);
    const after = await settle(mockRealms.collection("10"));
    expect(after.state).toBe("final");

    const tid = String(after.maxSupply);
    expect(await settle(mockRealms.ownerOf("10", tid))).toBe(DEMO_ADDRESS);
    const art = await settle(mockRealms.tokenArtwork("10", tid));
    if (!art.revealed) throw new Error("unrevealed");
    expect(art.kind).toBe("ipfs");
    expect(art.uri).toBe(`ipfs://${art.cid}`);
    const res = await settle(mockRealms.fetchMedia({ cid: art.cid, sha256: art.sha256, size: art.size, mime: art.mime }), 10_000);
    expect(res.status).toBe("verified");

    // every file of the store (raw CIDs and the UnixFS root) is served and verifies
    const all = await settle(mockRealms.storeArtworks("5", 0, 20));
    const checked = await settle(Promise.all(all.map((x) => mockRealms.fetchMedia({ cid: x.cid, sha256: x.sha256, size: x.size, mime: x.mime }))), 10_000);
    expect(checked.map((r) => r.status)).toEqual(all.map(() => "verified"));
  });
});
