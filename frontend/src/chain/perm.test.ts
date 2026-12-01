import { describe, expect, it } from "vitest";
import { assignToken, permKey, permute, PERM_DOMAIN, slotArtwork, slotEndsOf } from "./perm";
import { sha256Hex } from "./provenance";

const K = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";

describe("Permute (design §7)", () => {
  it("is a bijection on [0, n) for every size in the spec's list", async () => {
    for (const n of [1, 2, 3, 4, 5, 7, 8, 127, 128, 129, 1000]) {
      const seen = new Set<number>();
      for (let x = 0; x < n; x++) {
        const y = await permute(K, n, x);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThan(n);
        seen.add(y);
      }
      expect(seen.size, `n=${n}`).toBe(n);
    }
  }, 60_000);

  it("spot-checks distinctness up to the 10,000 cap", async () => {
    const n = 10_000;
    const xs = [0, 1, 2, 4_999, 5_000, 9_998, 9_999];
    const ys = await Promise.all(xs.map((x) => permute(K, n, x)));
    expect(new Set(ys).size).toBe(xs.length);
    for (const y of ys) expect(y).toBeLessThan(n);
  });

  it("depends on the key and is deterministic", async () => {
    const a = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map((x) => permute(K, 100, x)));
    const b = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map((x) => permute(K, 100, x)));
    const c = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map((x) => permute(K.replace(/^9/, "8"), 100, x)));
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it("rejects out-of-range input", async () => {
    await expect(permute(K, 0, 0)).rejects.toThrow();
    await expect(permute(K, 5, 5)).rejects.toThrow();
    await expect(permute(K, 5, -1)).rejects.toThrow();
  });

  it("derives K from the collection id and salt under the upload domain", async () => {
    expect(PERM_DOMAIN).toBe("art|upload|perm|v1|");
    expect(await permKey("7", "ab")).toBe(await sha256Hex("art|upload|perm|v1|7|ab"));
  });
});

describe("slots → artworks", () => {
  const ends = slotEndsOf([1, 4, 2, 3]); // [1, 5, 7, 10]

  it("maps every slot into its artwork's range with a 1-based edition", () => {
    expect(ends).toEqual([1, 5, 7, 10]);
    expect(slotArtwork(ends, 0)).toEqual({ index: 0, edition: 1, editions: 1 });
    expect(slotArtwork(ends, 1)).toEqual({ index: 1, edition: 1, editions: 4 });
    expect(slotArtwork(ends, 4)).toEqual({ index: 1, edition: 4, editions: 4 });
    expect(slotArtwork(ends, 5)).toEqual({ index: 2, edition: 1, editions: 2 });
    expect(slotArtwork(ends, 9)).toEqual({ index: 3, edition: 3, editions: 3 });
    expect(() => slotArtwork(ends, 10)).toThrow();
  });

  it("assigns a single-artwork store by edition, without shuffling", async () => {
    expect(await assignToken("3", "salt", 3, [50])).toMatchObject({ slot: 2, index: 0, edition: 3, editions: 50, mode: "edition" });
  });

  it("gives every token of a sold-out collection a distinct slot", async () => {
    const all = await Promise.all(Array.from({ length: 10 }, (_, i) => assignToken("9", "s", i + 1, ends)));
    expect(new Set(all.map((a) => a.slot)).size).toBe(10);
    const perArtwork = all.reduce<Record<number, number>>((m, a) => ({ ...m, [a.index]: (m[a.index] ?? 0) + 1 }), {});
    expect(perArtwork).toEqual({ 0: 1, 1: 4, 2: 2, 3: 3 });
  });
});
