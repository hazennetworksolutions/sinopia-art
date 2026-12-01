import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/chain/provenance";
import { LIMITS, rawCidFromSha256 } from "@/chain/uploadTx";
import { defaultStorageFor, inspectBytes, storageIssue, tidySvg } from "./files";
import { jpeg, png, svg } from "./fixtures.test-util";
import { hasMetadata, mimeMatches, sniffKind, stripMetadata } from "./image";

describe("inspectBytes (client checks before anything is uploaded)", () => {
  it("accepts a PNG, reads its header size, hashes it and computes the raw CID", async () => {
    const b = png(64, 32);
    const r = await inspectBytes("a.png", "image/png", b, { strip: false });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.file).toMatchObject({ mime: "png", width: 64, height: 32, size: b.length });
    expect(r.file.sha256).toBe(await sha256Hex(b));
    expect(r.file.rawCid).toBe(rawCidFromSha256(r.file.sha256));
    expect(r.file.preview?.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("refuses images above 4096 px per side (decompression-bomb guard)", async () => {
    const r = await inspectBytes("big.png", "image/png", png(5000, 10), { strip: false });
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/4096/) });
  });

  it("trusts bytes over the browser's type, and says so", async () => {
    const r = await inspectBytes("a.jpg", "image/jpeg", png(8, 8), { strip: false });
    expect(r.ok && r.file.mime).toBe("png");
    expect(r.ok && r.file.warnings[0]).toMatch(/bytes win/);
  });

  it("refuses GIF / unknown types", async () => {
    expect(await inspectBytes("a.gif", "image/gif", new TextEncoder().encode("GIF89a......"), { strip: false })).toMatchObject({ ok: false, error: /GIF/ });
    expect(await inspectBytes("a.bin", "", new Uint8Array([1, 2, 3, 4]), { strip: false })).toMatchObject({ ok: false });
  });

  it("strips EXIF (GPS) from JPEG and text chunks from PNG before hashing", async () => {
    const withExif = jpeg(10, 20, { exif: true });
    expect(hasMetadata("jpeg", withExif)).toBe(true);
    const r = await inspectBytes("a.jpg", "image/jpeg", withExif, { strip: true });
    expect(r.ok && r.file).toMatchObject({ width: 10, height: 20, stripped: 1, metadata: false });
    expect(r.ok && new TextDecoder().decode(r.file.bytes).includes("GPS")).toBe(false);
    expect(r.ok && r.file.sha256).toBe(await sha256Hex(stripMetadata("jpeg", withExif).bytes));

    const p = png(4, 4, { text: "secret location" });
    const s = stripMetadata("png", p);
    expect(s.removed).toBe(1);
    expect(new TextDecoder().decode(s.bytes).includes("secret")).toBe(false);
    const kept = await inspectBytes("a.png", "image/png", p, { strip: false });
    expect(kept.ok && kept.file.metadata).toBe(true);
  });

  it("runs the chain's SVG allowlist and offers safe fixes", async () => {
    const good = await inspectBytes("a.svg", "image/svg+xml", svg(), { strip: false });
    expect(good.ok && good.file.svgError).toBeNull();
    const styled = await inspectBytes("b.svg", "image/svg+xml", svg('<rect style="fill:red" width="1" height="1"/>'), { strip: false });
    expect(styled.ok && styled.file.svgError).toMatch(/style/);
    expect(styled.ok && styled.file.svgHint).toBeTruthy();

    const exported = new TextEncoder().encode(`<?xml version="1.0"?>\n<!-- Generator: X -->\n${new TextDecoder().decode(svg())}\n`);
    const raw = await inspectBytes("c.svg", "image/svg+xml", exported, { strip: false });
    expect(raw.ok && raw.file.svgError).toBeTruthy();
    const fixed = await inspectBytes("c.svg", "image/svg+xml", exported, { strip: false, tidy: true });
    expect(fixed.ok && fixed.file.svgError).toBeNull();
    expect(tidySvg(" ﻿<?xml?><svg></svg>\n")).toBe("<svg></svg>");
  });
});

describe("storage rules (D4)", () => {
  const f = (mime: "svg" | "png", size: number, svgError: string | null = null) => ({ mime, size, svgError });
  it("caps on-chain SVG at 16,384 B and raster at 262,144 B; IPFS up to 50 MiB", () => {
    expect(storageIssue(f("svg", LIMITS.maxSvgBytes), "chain")).toBeNull();
    expect(storageIssue(f("svg", LIMITS.maxSvgBytes + 1), "chain")).toMatch(/16,384/);
    expect(storageIssue(f("png", LIMITS.maxRasterBytes + 1), "chain")).toMatch(/262,144/);
    expect(storageIssue(f("png", LIMITS.maxRasterBytes + 1), "ipfs")).toBeNull();
    expect(storageIssue(f("svg", 100, "svg: element <image> is not allowed"), "chain")).toMatch(/refuses/);
    expect(storageIssue(f("svg", 100, "svg: element <image> is not allowed"), "ipfs")).toBeNull();
  });

  it("refuses an IPFS SVG the site could never display (upload review L3): over 64 KiB or refused by the sanitizer", async () => {
    const big = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg">${"<rect width=\"1\" height=\"1\"/>".repeat(3000)}</svg>`);
    const r = await inspectBytes("big.svg", "image/svg+xml", big, { strip: false });
    expect(r.ok && r.file.displayError).toMatch(/at most 65,536 bytes/);
    if (r.ok) expect(storageIssue(r.file, "ipfs")).toMatch(/can not be shown from IPFS/);
    const small = await inspectBytes("s.svg", "image/svg+xml", new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>'), { strip: false });
    expect(small.ok && small.file.displayError).toBeNull();
    if (small.ok) expect(storageIssue(small.file, "ipfs")).toBeNull();
    expect(storageIssue({ mime: "svg", size: 100, svgError: null, displayError: "this site's SVG sanitizer refuses it (x)" }, "ipfs")).toMatch(/sanitizer/);
  });

  it("mixed mode puts what fits on chain and the rest on IPFS", () => {
    expect(defaultStorageFor(f("png", 1000), "mixed")).toBe("chain");
    expect(defaultStorageFor(f("png", LIMITS.maxRasterBytes + 1), "mixed")).toBe("ipfs");
    expect(defaultStorageFor(f("png", 1000), "ipfs")).toBe("ipfs");
  });

  it("sniffs and compares types", () => {
    expect(sniffKind(svg())).toBe("svg");
    expect(sniffKind(new TextEncoder().encode('<?xml version="1.0"?><svg xmlns="x">'))).toBe("svg");
    expect(sniffKind(jpeg(1, 1))).toBe("jpeg");
    expect(mimeMatches("image/svg+xml", "svg")).toBe(true);
    expect(mimeMatches("image/png", "jpeg")).toBe(false);
  });
});
