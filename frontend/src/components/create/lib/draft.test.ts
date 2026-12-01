import { describe, expect, it } from "vitest";
import { rawCidFromSha256 } from "@/chain/uploadTx";
import { acceptCid, addTraitType, applyCsv, composition, draftProblems, EMPTY_DRAFT, lineOfArtwork, moveArtwork, parseCsv, removeTraitType, setStorageMode, setTiers, toCsv, type Draft, type DraftArtwork } from "./draft";
import type { LocalFile } from "./files";

const file = (name: string, sha: string, size = 100): LocalFile => ({
  key: sha, name, mime: "png", size, width: 1, height: 1, bytes: new Uint8Array(size), sha256: sha, rawCid: size <= 1024 * 1024 ? rawCidFromSha256(sha) : "",
  svgError: null, svgHint: null, displayError: null, metadata: false, stripped: 0, preview: null, warnings: [],
});
const art = (name: string, sha: string, over: Partial<DraftArtwork> = {}): DraftArtwork => ({ file: file(name, sha), storage: "chain", ipfsCid: rawCidFromSha256(sha), title: name, tier: "", editions: 1, values: [], ...over });
const SHA = (c: string) => c.repeat(64);
const base: Draft = { ...EMPTY_DRAFT, label: "Set", artworks: [art("a.png", SHA("a")), art("b.png", SHA("b")), art("c.png", SHA("c"))] };

describe("CSV import", () => {
  it("parses quotes, separators and blank lines", () => {
    expect(parseCsv('file,title\n"a.png","Hello, ""world"""\n\nb.png;x\r\n')).toEqual([["file", "title"], ["a.png", 'Hello, "world"'], ["b.png", "x"]]);
  });

  it("matches rows by file name or index, adds trait columns and tiers", () => {
    const r = applyCsv(base, "file,title,tier,editions,Background,Mood\na.png,Dawn,Rare,3,Blue,calm\nC.PNG,Dusk,Legendary,1,Red,\nzzz.png,x,,,,\n");
    expect(r.matched).toBe(2);
    expect(r.unmatched).toEqual(["zzz.png"]);
    expect(r.draft.traitTypes).toEqual(["Background", "Mood"]);
    expect(r.draft.tiers).toEqual(["Rare", "Legendary"]);
    expect(r.draft.artworks[0]).toMatchObject({ title: "Dawn", tier: "Rare", editions: 3, values: ["Blue", "calm"] });
    expect(r.draft.artworks[1]).toMatchObject({ title: "b.png", values: ["", ""] });
    expect(r.draft.artworks[2]).toMatchObject({ title: "Dusk", tier: "Legendary", values: ["Red", ""] });
    const byIndex = applyCsv(base, "index,title\n2,Second\n");
    expect(byIndex.draft.artworks[1]!.title).toBe("Second");
  });

  it("refuses a CSV without a file/index column and reports bad editions", () => {
    expect(applyCsv(base, "title\nx\n").errors[0]).toMatch(/file/);
    expect(applyCsv(base, "file,editions\na.png,two\n").errors[0]).toMatch(/editions/);
  });

  it("round-trips through export", () => {
    const d = applyCsv(base, "file,title,tier,Background\na.png,\"A, b\",Rare,Blue\n").draft;
    expect(applyCsv({ ...d, artworks: d.artworks.map((a) => ({ ...a, title: "", values: [""] })) }, toCsv(d)).draft.artworks.map((a) => [a.title, a.tier, a.values])).toEqual(
      d.artworks.map((a) => [a.title, a.tier, a.values]),
    );
  });
});

describe("table edits and set composition", () => {
  it("keeps values aligned with trait columns", () => {
    let d = addTraitType(base, "Mood");
    d = addTraitType(d, "Light");
    d = { ...d, artworks: d.artworks.map((a, i) => ({ ...a, values: [`m${i}`, `l${i}`] })) };
    d = removeTraitType(d, 0);
    expect(d.traitTypes).toEqual(["Light"]);
    expect(d.artworks.map((a) => a.values)).toEqual([["l0"], ["l1"], ["l2"]]);
    expect(lineOfArtwork(d.artworks[0]!, d.traitTypes).values).toEqual(["l0"]);
  });

  it("drops a tier that no longer exists and counts slots per tier, highest first", () => {
    let d: Draft = { ...base, tiers: ["Common", "Rare"], artworks: base.artworks.map((a, i) => ({ ...a, tier: i === 0 ? "Rare" : "Common", editions: i === 0 ? 1 : 4 })) };
    expect(composition(d)).toEqual([
      { tier: "Rare", slots: 1, artworks: 1 },
      { tier: "Common", slots: 8, artworks: 2 },
    ]);
    d = setTiers(d, ["Common"]);
    expect(d.artworks[0]!.tier).toBe("");
  });

  it("reorders and switches storage", () => {
    expect(moveArtwork(base, 0, 2).artworks.map((a) => a.file.name)).toEqual(["b.png", "c.png", "a.png"]);
    expect(setStorageMode(base, "ipfs").artworks.every((a) => a.storage === "ipfs" && a.ipfsCid)).toBe(true);
  });

  it("lists the problems that block the summary", () => {
    expect(draftProblems(base)).toEqual([]);
    expect(draftProblems({ ...base, label: "" })[0]).toMatch(/name/);
    const big = { ...base, artworks: [{ ...art("big.png", SHA("d")), storage: "ipfs" as const, ipfsCid: "", file: file("big.png", SHA("d"), 2 * 1024 * 1024) }] };
    expect(draftProblems(big)[0]).toMatch(/needs a CID/);
    expect(draftProblems({ ...base, traitTypes: ["Tier"], artworks: base.artworks.map((a) => ({ ...a, values: [""] })) })[0]).toMatch(/reserved/);
  });
});

describe("pasted CIDs", () => {
  it("accepts the file's own raw CID or a dag-pb CID, refuses a raw CID of other bytes", () => {
    const a = art("a.png", SHA("a"));
    expect(acceptCid(a, rawCidFromSha256(SHA("a")))).toEqual({ ok: true, cid: rawCidFromSha256(SHA("a")) });
    expect(acceptCid(a, rawCidFromSha256(SHA("b")))).toMatchObject({ ok: false, error: /different bytes/ });
    const v0 = acceptCid(a, "QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG");
    expect(v0.ok && v0.cid.startsWith("bafybei")).toBe(true);
  });
});
