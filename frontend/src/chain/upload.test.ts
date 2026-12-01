import { describe, expect, it } from "vitest";
import { encodePng } from "./mock/png";
import { checkImage, decodeDataUri, editionLabel, ipfsUriCid, normalizeKind, normalizeMime, oddsLabel, sniffMime, storeIdOf } from "./upload";

const png = (w: number, h: number) => encodePng(w, h, () => [10, 20, 30]);

function riffSize(b: Uint8Array): Uint8Array {
  const n = b.length - 8;
  b.set([n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24], 4);
  return b;
}

function webpVp8x(w: number, h: number): Uint8Array {
  const b = new Uint8Array(30);
  b.set([..."RIFF"].map((c) => c.charCodeAt(0)), 0);
  b.set([..."WEBP"].map((c) => c.charCodeAt(0)), 8);
  b.set([..."VP8X"].map((c) => c.charCodeAt(0)), 12);
  b.set([(w - 1) & 255, ((w - 1) >> 8) & 255, (w - 1) >> 16, (h - 1) & 255, ((h - 1) >> 8) & 255, (h - 1) >> 16], 24);
  return riffSize(b);
}

function webpVp8l(w: number, h: number): Uint8Array {
  const b = new Uint8Array(30);
  b.set([..."RIFF"].map((c) => c.charCodeAt(0)), 0);
  b.set([..."WEBP"].map((c) => c.charCodeAt(0)), 8);
  b.set([..."VP8L"].map((c) => c.charCodeAt(0)), 12);
  b[20] = 0x2f;
  const bits = ((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14);
  b.set([bits & 255, (bits >>> 8) & 255, (bits >>> 16) & 255, (bits >>> 24) & 255], 21);
  return riffSize(b);
}

function jpeg(w: number, h: number): Uint8Array {
  // SOI, APP0 (len 16), SOF0 (len 17)
  return Uint8Array.of(
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0,
    0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1,
    0xff, 0xd9,
  );
}

describe("checkImage (media.CheckImage port)", () => {
  it("reads PNG, WebP (VP8L, VP8X) and JPEG dimensions", () => {
    expect(checkImage("image/png", png(7, 5))).toEqual({ mime: "image/png", width: 7, height: 5 });
    expect(checkImage("image/webp", webpVp8x(640, 480))).toMatchObject({ width: 640, height: 480 });
    expect(checkImage("image/webp", webpVp8l(300, 200))).toMatchObject({ width: 300, height: 200 });
    expect(checkImage("image/jpeg", jpeg(1024, 768))).toMatchObject({ width: 1024, height: 768 });
  });

  it("refuses wrong magic, oversized and truncated headers", () => {
    expect(() => checkImage("image/png", jpeg(10, 10))).toThrow(/png: bad signature/);
    expect(() => checkImage("image/jpeg", png(10, 10))).toThrow(/jpeg: bad SOI/);
    expect(() => checkImage("image/webp", png(10, 10))).toThrow(/webp: bad RIFF/);
    expect(() => checkImage("image/webp", webpVp8x(5000, 10))).toThrow(/4096/);
    expect(() => checkImage("image/webp", Uint8Array.of(...webpVp8x(10, 10), 0, 0))).toThrow(/RIFF size/);
    expect(() => checkImage("image/jpeg", jpeg(4097, 1))).toThrow(/4096/);
    expect(() => checkImage("image/png", png(10, 10).subarray(0, 20))).toThrow();
    expect(() => checkImage("image/jpeg", jpeg(10, 10).subarray(0, 24))).toThrow();
  });

  it("checks SVG with the AssertSVG rules and the on-chain cap", () => {
    const ok = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="1" height="1"/></svg>`);
    expect(checkImage("image/svg+xml", ok)).toMatchObject({ width: 300, height: 200 });
    expect(() => checkImage("image/svg+xml", new TextEncoder().encode(`<svg><script/></svg>`))).toThrow(/not allowed/);
    expect(() => checkImage("image/svg+xml", ok, 10)).toThrow(/larger than 10/);
  });

  it("sniffs types independently of the declared one", () => {
    expect(sniffMime(png(1, 1))).toBe("image/png");
    expect(sniffMime(jpeg(1, 1))).toBe("image/jpeg");
    expect(sniffMime(webpVp8x(1, 1))).toBe("image/webp");
    expect(sniffMime(new TextEncoder().encode("GIF89a.."))).toBe("image/gif");
  });
});

describe("realm value normalization", () => {
  it("maps mime and kind spellings, refusing gif", () => {
    expect(normalizeMime("png")).toBe("image/png");
    expect(normalizeMime(4)).toBe("image/jpeg");
    expect(normalizeMime("image/svg+xml")).toBe("image/svg+xml");
    expect(normalizeMime("gif")).toBeNull();
    expect(normalizeMime(5)).toBeNull();
    expect(normalizeKind(3)).toBe("ipfs");
    expect(normalizeKind("chain")).toBe("chain");
    expect(normalizeKind("web")).toBeNull();
  });

  it("reads store params, editions, odds, data and ipfs URIs", () => {
    expect(storeIdOf("store:12")).toBe("12");
    expect(storeIdOf("store:012")).toBeNull();
    expect(storeIdOf("{}")).toBeNull();
    expect(editionLabel(3, 10)).toBe("3/10");
    expect(editionLabel(1, 1)).toBeNull();
    expect(oddsLabel(1, 100)).toBe("1 in 100");
    expect(oddsLabel(25, 100)).toBe("25.0%");
    expect(oddsLabel(100, 100)).toBe("100%");
    expect(decodeDataUri("data:image/png;base64,iVBORw==")?.mime).toBe("image/png");
    expect(decodeDataUri("data:text/html;base64,PGI+")).toBeNull();
    expect(ipfsUriCid("ipfs://bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku")).toMatch(/^bafkrei/);
    expect(ipfsUriCid("https://ipfs.io/ipfs/x")).toBeNull();
  });
});
