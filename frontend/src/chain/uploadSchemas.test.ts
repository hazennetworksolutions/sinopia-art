import { describe, expect, it } from "vitest";
import { mockRealms } from "./mock/realms.mock";
import { ArtworkSchema, SetCompositionSchema, TokenArtworkSchema, UploadStatusSchema, UploadStoreSchema } from "./schemas";

const A = "g1c9ghmlhspgnmql8s4vk8u46y43mkd0v4en5d4w";
const SHA = "ab".repeat(32);
const CID = "bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku";

describe("upload schemas (fail closed, OA S2)", () => {
  it("never reports ready unless bound and reason is ready", () => {
    expect(UploadStatusSchema.parse({ cid: "7", upload: true, store: "4", bound: true, ready: true, reason: "ready", badge: "mixed", settled: true }))
      .toMatchObject({ ready: true, badge: "mixed" });
    expect(UploadStatusSchema.parse({ cid: "7", upload: true, bound: false, ready: true, reason: "ready", badge: "ipfs" }).ready).toBe(false);
    expect(UploadStatusSchema.parse({ cid: "7", upload: true, bound: true, ready: true, reason: "supply-mismatch", badge: "ipfs" }).ready).toBe(false);
    expect(UploadStatusSchema.parse({ cid: "7", upload: true, bound: true, ready: true, reason: "ready", badge: "weird" }).badge).toBe("unbound");
  });

  it("returns only {revealed:false} before Final or when not ready, whatever else is present", () => {
    expect(TokenArtworkSchema.parse({ revealed: false, sha256: SHA, tier: "Legendary" })).toEqual({ revealed: false, notReady: false, reason: "" });
    expect(TokenArtworkSchema.parse({ status: "Unrevealed" })).toEqual({ revealed: false, notReady: false, reason: "" });
    // realm shape: Final but not ready → no art fields
    expect(TokenArtworkSchema.parse({ collection: "7", tid: "1", revealed: true, ready: false, reason: "unbound" })).toEqual({ revealed: false, notReady: true, reason: "unbound" });
  });

  it("reads the realm's TokenArtwork JSON (engines/upload reads.gno)", () => {
    const t = TokenArtworkSchema.parse({
      collection: "7", tid: "3", revealed: true, ready: true, reason: "ready", store: "4", artwork: 1, slot: 6, edition: 2, editions: 5,
      assignment: "shuffled", kind: "ipfs", mime: "png", mimeType: "image/png", size: 1200, sha256: SHA, digest: "", cid: CID,
      uri: `ipfs://${CID}`, tier: "Common", tierSource: "creator", title: "Amber",
      traits: [{ trait_type: "Tier", value: "Common" }, { trait_type: "Colour", value: "Amber" }, { trait_type: "Edition", value: "2/5" }, { trait_type: "Storage", value: "IPFS" }],
    });
    expect(t).toMatchObject({ revealed: true, kind: "ipfs", mime: "image/png", cid: CID, assignment: "shuffled", edition: 2 });
    const chainArt = TokenArtworkSchema.parse({ revealed: true, ready: true, store: "3", artwork: 0, slot: 0, edition: 1, editions: 1, kind: "chain", mime: "svg", size: 10, sha256: SHA, cid: "", uri: "" });
    expect(chainArt).toMatchObject({ kind: "chain", mime: "image/svg+xml", cid: "" });
  });

  it("lifts the realm's SetComposition wrapper and trait arrays", () => {
    const c = SetCompositionSchema.parse({
      collection: "6", store: "3", ready: true, reason: "ready",
      set: {
        store: "3", sealed: true, artworks: 3, slots: 10,
        tiers: [{ name: "Common", artworks: 2, slots: 9 }, { name: "Legendary", artworks: 1, slots: 1 }],
        untiered: { artworks: 0, slots: 0 },
        traits: [{ trait_type: "Glaze", values: [{ value: "Matte", artworks: 2, slots: 9 }, { value: "Gold", artworks: 1, slots: 1 }], none: { artworks: 0, slots: 0 } }],
      },
    });
    expect(c).toMatchObject({ store: "3", slots: 10, ready: true, tiers: [{ name: "Common", slots: 9 }, { name: "Legendary", slots: 1 }], traits: { Glaze: { Matte: 9, Gold: 1 } } });
  });

  it("normalizes a revealed token's kind, mime and CID spellings", () => {
    const t = TokenArtworkSchema.parse({
      revealed: true, store: 4, artwork: 2, slot: "9", edition: 1, editions: 3, kind: 3, mime: "png", size: 1200, sha256: SHA,
      cid: "7", uri: `ipfs://${CID}`, tier: "Rare", title: "Smoke", traits: [{ trait_type: "Colour", value: "Grey" }],
    });
    expect(t).toMatchObject({ revealed: true, store: "4", slot: 9, kind: "ipfs", mime: "image/png", cid: CID });
    expect(() => TokenArtworkSchema.parse({ revealed: true, store: "4", artwork: 0, slot: 0, edition: 1, editions: 1, kind: "chain", mime: "gif", size: 1, sha256: SHA })).toThrow();
  });

  it("reads tier composition as rows or as a map", () => {
    const rows = SetCompositionSchema.parse({ store: "3", slots: 40, artworks: 10, tiers: [{ tier: "Common", count: 30 }, { name: "Legendary", slots: 10, artworks: 1 }] });
    expect(rows.tiers).toEqual([{ name: "Common", slots: 30, artworks: 0 }, { name: "Legendary", slots: 10, artworks: 1 }]);
    const map = SetCompositionSchema.parse({ total: 5, tiers: { Common: 4, Rare: 1 }, traits: { Glaze: { Matte: 3 } } });
    expect(map).toMatchObject({ slots: 5, tiers: [{ name: "Common", slots: 4 }, { name: "Rare", slots: 1 }], traits: { Glaze: { Matte: 3 } } });
  });

  it("reads store headers with sealed flag or state string", () => {
    const base = { id: "3", owner: A, artworks: 2, slots: 5, badge: "onchain" };
    expect(UploadStoreSchema.parse({ ...base, sealed: true }).sealed).toBe(true);
    expect(UploadStoreSchema.parse({ ...base, state: "sealed" }).sealed).toBe(true);
    expect(UploadStoreSchema.parse({ ...base, state: "draft" }).sealed).toBe(false);
    expect(UploadStoreSchema.parse({ ...base, badge: "empty" }).badge).toBe("unbound");
    expect(ArtworkSchema.parse({ idx: 0, kind: "chain", mime: 1, size: 10, slot_end: 2, sha256: SHA }).index).toBe(0);
  });
});

describe("mock uploaded collections", () => {
  it("keeps the pre-reveal collection's artworks hidden and exposes the set composition", async () => {
    expect((await mockRealms.tokenArtwork("6", "1")).revealed).toBe(false);
    expect(await mockRealms.tokenImage("6", "1")).toBe("");
    const comp = await mockRealms.setComposition("6");
    expect(comp.slots).toBe(40);
    expect(comp.tiers.map((t) => t.name)).toEqual(["Common", "Uncommon", "Rare", "Epic", "Legendary"]);
    expect(comp.tiers.reduce((n, t) => n + t.slots, 0)).toBe(40);
    expect(await mockRealms.uploadStatus("6")).toMatchObject({ ready: true, badge: "onchain" });
    expect(await mockRealms.uploadStatus("1")).toMatchObject({ upload: false, badge: "computed" });
  });

  it("assigns every token of the Final collection a distinct slot and serves verifiable bytes", async () => {
    const arts = await Promise.all(Array.from({ length: 18 }, (_, i) => mockRealms.tokenArtwork("7", String(i + 1))));
    const slots = arts.map((a) => (a.revealed ? a.slot : -1));
    expect(new Set(slots).size).toBe(18);
    expect((await mockRealms.uploadStatus("7")).badge).toBe("mixed");
    const chainToken = arts.findIndex((a) => a.revealed && a.kind === "chain");
    const ipfsToken = arts.findIndex((a) => a.revealed && a.kind === "ipfs" && a.title === "Murano Blue");
    expect(chainToken).toBeGreaterThanOrEqual(0);
    expect(await mockRealms.tokenImage("7", String(chainToken + 1))).toMatch(/^data:image\//);
    const a = arts[ipfsToken]!;
    if (!a.revealed) throw new Error("unrevealed");
    const res = await mockRealms.fetchMedia({ cid: a.cid, sha256: a.sha256, size: a.size, mime: a.mime });
    expect(res.status).toBe("verified");
  });
});
