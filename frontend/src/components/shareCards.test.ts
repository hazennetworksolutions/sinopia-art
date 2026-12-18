import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain .mjs build script without type declarations
import { artBox, cardSvg, gnoString, imageSize, pageHtml } from "../../scripts/share-cards.mjs";

const png = (w: number, h: number) => {
  const b = Buffer.alloc(33);
  b.writeUInt32BE(0x89504e47, 0);
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};

describe("share cards", () => {
  it("reads the first string of a qeval result, also next to an error value", () => {
    expect(gnoString('("data:image/svg+xml;base64,AAA=" string)\n(nil error)')).toBe("data:image/svg+xml;base64,AAA=");
    expect(gnoString('("[{\\"cid\\":\\"1\\"}]" string)')).toBe('[{"cid":"1"}]');
    expect(() => gnoString("(1 int64)")).toThrow();
  });

  it("reads PNG, JPEG and WebP sizes", () => {
    expect(imageSize(png(1600, 900))).toEqual({ w: 1600, h: 900 });
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x58, 0x03, 0x20, 0, 0, 0]);
    expect(imageSize(jpg)).toEqual({ w: 800, h: 600 });
    const webp = Buffer.alloc(32);
    webp.write("RIFF", 0, "ascii");
    webp.write("WEBP", 8, "ascii");
    webp.write("VP8X", 12, "ascii");
    webp.writeUIntLE(1199, 24, 3);
    webp.writeUIntLE(629, 27, 3);
    expect(imageSize(webp)).toEqual({ w: 1200, h: 630 });
    expect(imageSize(Buffer.from("not an image"))).toBeNull();
  });

  it("keeps the artwork's aspect inside the left zone", () => {
    expect(artBox({ w: 600, h: 800 })).toEqual({ x: 120, y: 35, w: 420, h: 560 });
    const wide = artBox({ w: 1600, h: 800 });
    expect(wide.w).toBe(520);
    expect(wide.h).toBe(260);
    expect(artBox(null)).toEqual(artBox({ w: 3, h: 4 }));
  });

  it("escapes the image URI in the card SVG", () => {
    const svg = cardSvg('data:image/png;base64,"><script>', "<svg/>");
    expect(svg).not.toContain('"><script>');
    expect(svg).toContain("&quot;&gt;&lt;script&gt;");
  });

  it("writes X card tags and a redirect to the token page, all escaped", () => {
    const html = pageHtml({
      site: "https://sinopia.land",
      title: 'Ebru <b>"x"</b> #6 · Legendary',
      description: "Drawn by the chain.",
      pageUrl: "https://sinopia.land/s/1/6/",
      imageUrl: "https://sinopia.land/s/1/6/card.png",
      tokenPath: "/token/?c=1&t=6",
      alt: "alt",
    });
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(html).toContain('<meta property="og:image" content="https://sinopia.land/s/1/6/card.png">');
    expect(html).toContain('<meta http-equiv="refresh" content="0; url=/token/?c=1&amp;t=6">');
    expect(html).toContain('<link rel="canonical" href="https://sinopia.land/token/?c=1&amp;t=6">');
    expect(html).not.toContain("<b>");
    expect(html).not.toMatch(/<script/i);
  });
});
