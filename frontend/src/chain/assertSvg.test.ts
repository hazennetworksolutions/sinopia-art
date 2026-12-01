import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { svgProblemV1 } from "../../../docs/test-vectors/svg-v2/assertSvgV1.ref.mjs";
import { assertSvg, MAX_ONCHAIN_SVG_BYTES, svgFixHint, svgProblem } from "./assertSvg";

// Cases copied from realms/p/safe/v1/zz_audit_svg_regress_test.gno and
// safe_test.gno (first audit M3), so the port rejects and accepts exactly the same set.
const ns = `xmlns="http://www.w3.org/2000/svg"`;

const REJECT = [
  `<svg ${ns} xmlns:s="http://www.w3.org/2000/svg"><s:script>alert(document.domain)</s:script></svg>`,
  `<svg ${ns}><a><set attributeName="href" to="java\tscript:alert(1)"/><text y="20">claim</text></a></svg>`,
  `<svg ${ns}><f:foreignObject xmlns:f="http://www.w3.org/2000/svg" width="9" height="9"><h:iframe xmlns:h="http://www.w3.org/1999/xhtml" src="https://evil.example/"></h:iframe></f:foreignObject></svg>`,
  `<svg ${ns}><style>@font-face{font-family:x;src:u\\72l(https://evil.example/f)}</style><text font-family="x">x</text></svg>`,
  `<svg ${ns}><svg:script xmlns:svg="http://www.w3.org/2000/svg">x</svg:script></svg>`,
  `<svg ${ns}><rect x:onload="alert(1)" xmlns:x="http://www.w3.org/2000/svg"/></svg>`,
  `<svg ${ns} xmlns:h="http://www.w3.org/1999/xhtml"><h:img src="https://evil.example/p.png"/></svg>`,
  `<svg ${ns}><SCRIPT>alert(1)</SCRIPT></svg>`,
  `<svg ${ns}><foreignObject><div>x</div></foreignObject></svg>`,
  `<svg ${ns}><foreignobject/></svg>`,
  `<svg ${ns}><use href="java\tscript:alert(1)"/></svg>`,
  `<svg ${ns}><use href="java\nscript:alert(1)"/></svg>`,
  `<svg ${ns}><use href=" javascript:alert(1)"/></svg>`,
  `<svg ${ns}><use href="#a\x01"/></svg>`,
  `<svg ${ns}><animate attributeName="href" values="javascript:alert(1)"/></svg>`,
  `<svg ${ns}><animate attributeName="href" values="data:text/html,x"/></svg>`,
  `<svg ${ns}><set attributeName="xlink:href" to="data:image/svg+xml,x"/></svg>`,
  `<svg ${ns}><a href="#a"><text>x</text></a></svg>`,
  `<svg ${ns}><use xlink:href="data:image/svg+xml;base64,AAAA"/></svg>`,
  `<svg ${ns}><use href="https://evil.example/x.svg#a"/></svg>`,
  `<svg ${ns}><use href="//evil.example/x.svg#a"/></svg>`,
  `<svg ${ns}><rect fill="url(https://evil.example/p)"/></svg>`,
  `<svg ${ns}><rect fill="URL( 'https://evil.example/p' )"/></svg>`,
  `<svg ${ns}><rect fill="url(//evil.example/p)"/></svg>`,
  `<svg ${ns}><rect fill="u\\rl(#a)"/></svg>`,
  `<svg ${ns}><rect fill="url(&quot;https&quot;)"/></svg>`,
  `<svg ${ns}><rect style="fill:url(https://evil.example/p)"/></svg>`,
  `<svg ${ns}><rect style="background:red"/></svg>`,
  `<svg ${ns}><style>rect{fill:red}</style></svg>`,
  `<svg ${ns}><use href="&#106;avascript:x"/></svg>`,
  `<svg ${ns}><use href="&#x6a;avascript:x"/></svg>`,
  `<svg ${ns}><text>&nbsp;</text></svg>`,
  `<svg ${ns}><!-- x --></svg>`,
  `<svg ${ns}><![CDATA[<script>alert(1)</script>]]></svg>`,
  `<svg ${ns}><?xml-stylesheet href="https://evil.example/s.css"?></svg>`,
  `<svg><!DOCTYPE svg [<!ENTITY x "y">]></svg>`,
  `<svg ${ns}><script>alert(1)</script></svg>`,
  `<svg ${ns}><image href="#a"/></svg>`,
  `<svg ${ns}><feImage href="#a"/></svg>`,
  `<svg ${ns}><iframe src="https://evil.example/"/></svg>`,
  `<svg ${ns}><textPath href="#a">x</textPath></svg>`,
  `<svg onload="x()"></svg>`,
  `<svg ${ns}><rect onClick = "x()"/></svg>`,
  `<svg ${ns}><rect/onload="x()"/></svg>`,
  `<svg ${ns}><rect></svg>`,
  `<svg ${ns}></svg><svg></svg>`,
  `<svg ${ns}><rect x=1/></svg>`,
  `<svg ${ns}><rect x="1" x="2"/></svg>`,
  `<svg ${ns}><rect x="1"y="2"/></svg>`,
  `<svg xmlns="http://evil.example/ns"></svg>`,
  `<svgx></svgx></svg>`,
  // extra edge cases of the port
  ``,
  `﻿<svg></svg>`,
  `<svg>\u0085</svg>`,
  `<svg>\uD800</svg>`,
];

const ACCEPT = [
  `<svg>seed</svg>`,
  `<svg ${ns}><desc>abc|1</desc></svg>`,
  `<svg ${ns} viewBox="0 0 512 512" width="512" height="512"><rect width="512" height="512" fill="#111"/>` +
    `<g transform="rotate(45 256 256)"><circle cx="1" cy="2" r="3" fill="none" stroke="#abc" stroke-width="1" opacity="0.35"/>` +
    `<polygon points="1,2 3,4 5,6" fill="#fff"/><path d="M1 2 l 3 4 q 5 6 7 8" fill="none"/>` +
    `<line x1="0" y1="0" x2="1" y2="1"/></g></svg>`,
  `<svg ${ns} xmlns:xlink="http://www.w3.org/1999/xlink"><defs><linearGradient id="g"><stop offset="0" stop-color="#000"/></linearGradient>` +
    `<filter id="f"><feGaussianBlur stdDeviation="2"/></filter></defs>` +
    `<rect fill="url(#g)" filter="url( #f )"/><use href="#g"/><use xlink:href="#g"/></svg>`,
  `<svg ${ns}>\n  <text x="256" y="236" font-family="monospace" text-anchor="middle">Çiçek &amp; &lt;東京&gt; &quot;x&quot; &apos;y&apos;</text>\n</svg>`,
  `<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g"/></defs><rect fill="url(#g)"/><use href="#g"/><polygon points="1,2"/></svg>`,
];

describe("assertSvg (port of safe.AssertSVG)", () => {
  it("rejects every first audit M3 regression vector", () => {
    REJECT.forEach((v, i) => expect(svgProblem(v, 4096), `vector ${i + 1}: ${JSON.stringify(v)}`).not.toBeNull());
  });

  it("accepts the reference drawings", () => {
    for (const v of ACCEPT) expect(svgProblem(v, 4096), v).toBeNull();
  });

  it("counts UTF-8 bytes against the cap, for strings and bytes alike", () => {
    const s = `<svg>${"a".repeat(100)}</svg>`;
    expect(() => assertSvg(s, 50)).toThrow(/larger than 50 bytes/);
    const multi = `<svg>${"東".repeat(10)}</svg>`; // 11 + 30 bytes
    expect(svgProblem(multi, 40)).toMatch(/larger/);
    expect(svgProblem(multi, 41)).toBeNull();
    expect(svgProblem(new TextEncoder().encode(multi), 41)).toBeNull();
    expect(svgProblem(Uint8Array.of(0x3c, 0x73, 0x76, 0x67, 0xff), 100)).toBe("svg: invalid UTF-8");
    expect(MAX_ONCHAIN_SVG_BYTES).toBe(16_384);
  });

  it("gives fix-it hints for common editor output", () => {
    expect(svgFixHint(svgProblem(`<svg ${ns}><rect style="fill:red"/></svg>`)!)).toMatch(/presentation attributes/);
    expect(svgFixHint(svgProblem(`<svg ${ns}><image href="#a"/></svg>`)!)).toMatch(/PNG/);
    expect(svgFixHint(svgProblem(`<svg ${ns}><!-- made with x --></svg>`)!)).toMatch(/comments/);
  });
});

// Golden vectors of safe/v2 (scripts/gen-svg-vectors.mjs svg). The Gno test
// zz_svg_corpus_diff_test.gno checks safe/v1 and safe/v2 against the same
// `want` values, so passing here means: twin = chain, byte for byte.
interface SvgVectors {
  bases: string[];
  cases: { base: number; pos: number; del: number; ins: string; max: number; want: string | null; wantV1?: string | null }[];
}
const VECTORS: SvgVectors = JSON.parse(
  readFileSync(path.resolve(process.cwd(), "../docs/test-vectors/svg-v2/vectors.json"), "utf8"),
);
const enc = new TextEncoder();
const hexBytes = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
function vectorDoc(c: SvgVectors["cases"][number], bases: Uint8Array[]): Uint8Array {
  const ins = hexBytes(c.ins);
  if (c.base < 0) return ins;
  const b = bases[c.base]!;
  const out = new Uint8Array(b.length - c.del + ins.length);
  out.set(b.subarray(0, c.pos), 0);
  out.set(ins, c.pos);
  out.set(b.subarray(c.pos + c.del), c.pos + ins.length);
  return out;
}

describe("assertSvg golden vectors (safe/v2 = safe/v1 outside J-4)", () => {
  const bases = VECTORS.bases.map((b) => enc.encode(b));

  it("has the Gno subset (>= 5,000 cases)", () => {
    expect(VECTORS.cases.length).toBeGreaterThanOrEqual(5000);
  });

  it("returns the chain's result and error text for every case", () => {
    const bad: string[] = [];
    VECTORS.cases.forEach((c, k) => {
      const got = svgProblem(vectorDoc(c, bases), c.max);
      if (got !== c.want) bad.push(`case ${k}: ${JSON.stringify(got)} want ${JSON.stringify(c.want)}`);
    });
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it("agrees with the v1 reference on strings and bytes alike", () => {
    let k = 0;
    for (const c of VECTORS.cases) {
      const doc = vectorDoc(c, bases);
      // v1 differs only where v2 gives a J-4 error (WP-J), and then wantV1 holds v1's result
      if (c.wantV1 !== undefined) expect(c.want).toMatch(/uses a CSS image function|mask must be none or url\(#id\)/);
      expect(svgProblemV1(doc, c.max)).toBe(c.wantV1 !== undefined ? c.wantV1 : c.want);
      // valid UTF-8 documents also as JS strings (the wizard passes strings)
      if (k++ % 7 === 0) {
        try {
          const s = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(doc);
          expect(svgProblem(s, c.max)).toBe(c.want);
        } catch (e) {
          if (!(e instanceof TypeError)) throw e;
        }
      }
    }
  });

  it("follows Go's lower-casing in url(#id): U+0130 is i, U+212A is k", () => {
    expect(svgProblem(`<svg ${ns}><rect fill="url(#\u0130)"/></svg>`)).toBeNull();
    expect(svgProblem(`<svg ${ns}><rect fill="url(#\u212a)"/></svg>`)).toBeNull();
    expect(svgProblem(`<svg ${ns}><rect fill="url(#\u0131)"/></svg>`)).toMatch(/url\(#id\)/);
    expect(svgProblem(`<svg ${ns}><use href="#\u212a"/></svg>`)).toMatch(/\(#id\)/);
  });
});


// WP-J J-4: CSS <image> functions take a URL as a string (no ':' and no url()
// needed), and browsers fetch it when the SVG is inlined or opened as a document.
describe("assertSvg J-4 (v2 only)", () => {
  const poc = [
    `<svg ${ns} width="100" height="100"><rect width="100" height="100" fill="red" mask="image-set('//example.org/wpj-proto-relative.png' 1x)"/></svg>`,
    `<svg ${ns}><rect width="9" height="9" mask='image-set("/track.png" 1x)'/></svg>`,
    `<svg ${ns}><g mask="linear-gradient(red,blue), image-set('//e.example/p.png' 2x)"><rect width="9" height="9"/></g></svg>`,
  ];
  it("rejects the review PoC (v1 still accepts it)", () => {
    for (const d of poc) {
      expect(svgProblem(d)).toMatch(/uses a CSS image function/);
      expect(svgProblemV1(d, 16384)).toBeNull();
    }
  });
  it("rejects the image functions in any value, Go case folding included", () => {
    for (const v of ["IMAGE-SET('/p.png' 1x)", "-webkit-image-set('/p.png' 1x)", "\u0130mage('/p.png')", "cross-fade('/a.png', '/b.png')", "element(#a)", "-moz-element(#a)"]) {
      expect(svgProblem(`<svg ${ns}><rect fill="${v}"/></svg>`), v).toBe("svg: attribute fill uses a CSS image function (image, image-set, cross-fade, element)");
    }
    for (const v of ["image ('/p.png')", "imageset('/p.png')", "\u0131mage('/p.png')", "rotate(45) scale(2)"]) {
      expect(svgProblem(`<svg ${ns}><rect fill="${v}"/></svg>`), v).toBeNull();
    }
  });
  it("allows mask only as none or url(#id)", () => {
    expect(svgProblem(`<svg ${ns}><mask id="m"/><rect mask="none"/><rect mask="url(#m)"/></svg>`)).toBeNull();
    for (const v of ["URL(#m)", "url( #m )", "url(#m) ", "inherit", "luminance", ""]) {
      expect(svgProblem(`<svg ${ns}><rect mask="${v}"/></svg>`), v).toBe("svg: mask must be none or url(#id)");
    }
  });
});
