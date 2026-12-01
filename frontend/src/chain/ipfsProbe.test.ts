import { describe, expect, it } from "vitest";
import { IPFS_PROBE, probeStoreIpfs, type ProbeDeps } from "./ipfsProbe";
import type { MediaResult } from "./ipfs";
import type { Artwork } from "./schemas";

const rec = (index: number, kind: "chain" | "ipfs"): Artwork => ({
  index, kind, mime: "image/png", size: 100, have: 100, editions: 1, slotStart: index, slotEnd: index + 1,
  sha256: index.toString(16).padStart(64, "0"), digest: "", cid: kind === "ipfs" ? `b${"a".repeat(58)}` : "", title: "", tier: "", traits: [], complete: true,
});

function deps(n: number, result: (i: number) => MediaResult["status"]) {
  const reads: [number, number][] = [];
  const fetched: string[] = [];
  const d: ProbeDeps = {
    storeArtworks: async (_s, off, lim) => {
      reads.push([off, lim]);
      return Array.from({ length: Math.max(0, Math.min(lim, n - off)) }, (_, i) => rec(off + i, (off + i) % 3 === 0 ? "chain" : "ipfs"));
    },
    fetchMedia: async (spec) => {
      fetched.push(spec.sha256);
      const st = result(parseInt(spec.sha256, 16));
      return st === "verified"
        ? ({ status: "verified", source: "g", cached: false, media: { mime: spec.mime, sha256: spec.sha256, size: spec.size, width: 1, height: 1, bytes: null, svgDataUri: null } } as MediaResult)
        : st === "unavailable" ? { status: "unavailable", detail: "x" } : ({ status: st, source: "g", detail: "x" } as MediaResult);
    },
  };
  return { d, reads, fetched };
}

describe("pre-sale IPFS probe (upload review L2)", () => {
  it("reads a bounded number of pages and files, spread over a large store", async () => {
    const { d, reads, fetched } = deps(10_000, () => "verified");
    const p = await probeStoreIpfs(d, "1", 10_000, 6_666);
    expect(reads.length).toBeLessThanOrEqual(IPFS_PROBE.pages);
    expect(reads.map((r) => r[0])).toEqual([0, 2500, 5000, 7500]);
    expect(fetched.length).toBe(IPFS_PROBE.files);
    expect(p).toEqual({ total: 6_666, checked: 6, verified: 6, unreachable: 0, mismatched: 0 });
  });

  it("counts unreachable and mismatched files", async () => {
    const { d } = deps(30, (i) => (i % 4 === 1 ? "unavailable" : i % 4 === 2 ? "mismatch" : "verified"));
    const p = await probeStoreIpfs(d, "1", 30, 20);
    expect(p.checked).toBe(6);
    expect(p.unreachable + p.mismatched).toBeGreaterThan(0);
    expect(p.verified + p.unreachable + p.mismatched).toBe(6);
  });
});
