import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/chain/provenance";
import { svgProblem } from "@/chain/assertSvg";
import { parseParamsSchema, defaults, encodeParams } from "./paramsSchema";
import {
  EBRU_DEFAULT_PARAMS,
  EBRU_PARAMS_SCHEMA,
  EBRU_TRAIT_TYPES,
  ebruSvg,
  ebruTraitString,
  ebruTraits,
  renderEbru,
  validateEbruParams,
} from "./ebru";

/**
 * Golden vectors asserted by the Gno engine's own test
 * (realms/p/art/ebru/v1/ebru_test.gno, TestGoldenVectors):
 * name | seed | params | TraitString | len(SVG) | sha256(SVG).
 */
const GOLDEN: [string, string, string, string, number, string][] = [
  ["SampleInput", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "Pattern=Battal;Palette=Spring;Ground=Celadon;Stones=Small;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Common", 10570, "bb69fb3b0400d4e15156f9feeb400ffa882c1143872e4278c7f4fc254699c6d8"],
  ["SampleInput canonical defaults", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "{\"pattern\":\"Seeded\",\"palette\":\"Seeded\"}", "Pattern=Battal;Palette=Spring;Ground=Celadon;Stones=Small;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Common", 10570, "bb69fb3b0400d4e15156f9feeb400ffa882c1143872e4278c7f4fc254699c6d8"],
  ["SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "Pattern=Bülbül Yuvası;Palette=Sea;Ground=Mustard;Stones=Large;Flow=Horizontal;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 13437, "a8cd3790fbd7928b79cc485d2572c9223905153ac1add9d3e45005ce66488537"],
  ["SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "Pattern=Battal;Palette=Soot & Gold;Ground=Cream;Stones=Large;Flow=Still;Finish=Clean;Frame=Cetvel;Rarity=Uncommon", 10463, "2bcf0299bf0766de5066322269fb94693740f5488b4c0690cf893cec94daa0d0"],
  ["SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "Pattern=Bülbül Yuvası;Palette=Lahore & Ochre;Ground=Mustard;Stones=Small;Flow=Vertical;Finish=Clean;Frame=Cetvel;Rarity=Rare", 14336, "85b34480c3645e143ac4b547322116546707192e1dc9456cf2a7495a2a90161a"],
  ["SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "Pattern=Battal;Palette=Night;Ground=Cream;Stones=Large;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Common", 10072, "77689877410c6c6baf09ad324eb055cc09b43031dcbbc5f9b94690e152b2b34e"],
  ["SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "Pattern=Hatip;Palette=Spring;Ground=Cream;Stones=Medium;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 13891, "b2d71d8a7b41bd26e18a8038b703a7c9a12cf0eb532d25dae5047f9cb381bfa2"],
  ["SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "Pattern=Gelgit;Palette=Earth;Ground=Celadon;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Common", 14718, "70cd1acd009db736b1f2e6f20849de3763d6470fa952416e4fa55c7f1860f822"],
  ["SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "Pattern=Gelgit;Palette=Night;Ground=Cream;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Common", 14828, "2989f4da8314cdd4bdc6454dd2527d68d2bfbe7442f3bd0976740eaca5310c0c"],
  ["SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "Pattern=Gelgit;Palette=Earth;Ground=Celadon;Stones=Large;Flow=Horizontal;Finish=Clean;Frame=Full Sheet;Rarity=Common", 14381, "d5e88320d661a6c5403ac6a3fbd13a9fdc760749543b3a3db8abd8a3177d91d1"],
  ["SampleSeed(8) cover", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", "Pattern=Battal;Palette=Soot & Gold;Ground=Rose;Stones=Small;Flow=Still;Finish=Zerefşan;Frame=Full Sheet;Rarity=Uncommon", 10984, "b7c50208f359aea59e250c3b146c05c67d21fc7b87538401b869bbd56b6592a4"],
  ["SampleSeed(9) cover", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", "Pattern=Taraklı;Palette=Lahore & Ochre;Ground=Indigo;Stones=Small;Flow=Vertical;Finish=Zerefşan;Frame=Full Sheet;Rarity=Uncommon", 15213, "9bb1d61a0141d47d56ba0782e9d795c554eb9c0e204543336728f8bfab3b7121"],
  ["SampleSeed(11) cover", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", "Pattern=Gelgit;Palette=Night;Ground=Cream;Stones=Large;Flow=Horizontal;Finish=Neftli;Frame=Full Sheet;Rarity=Common", 14487, "51e8f3d5c8a8a8156aa3249b225633ee8e8ba4ebb55894c1dbf56f6ecac4d535"],
  ["SampleSeed(12) cover", "0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "", "Pattern=Şal;Palette=Night;Ground=Cream;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Common", 14616, "4cebd5e7f7fa4e4f5065b0c9be665625f6f91464696b2c882e7501926f5e6dc7"],
  ["SampleSeed(15) cover", "1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "", "Pattern=Gelgit;Palette=Sinopia;Ground=Indigo;Stones=Large;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Rare", 14233, "53f05b33ee1938a0d90e17b6afd3d93c40100d53955a504695d7bb10650129c8"],
  ["SampleSeed(16) cover", "c37e1cddcc034ea6c73456b2a6daeb7cce67646d79347496705c293496ee136d", "", "Pattern=Çiçekli;Palette=Lahore & Ochre;Ground=Celadon;Stones=Medium;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 13731, "823a56b01987156184ac6d83957d8b320b5827fbdd89680842751653284b7311"],
  ["SampleSeed(31) cover", "08e80cc79d3977b832717f4c82fd93db4c2c02f1a75bca0f098890196fc17169", "", "Pattern=Taraklı;Palette=Earth;Ground=Indigo;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Kenar;Rarity=Rare", 15398, "19b1ee65934a321f2876e9c575b8c69f312004853f0ad5cae94f87997ee66592"],
  ["SampleSeed(33) cover", "43c853eed0161359b470880cb6440fecc583c3913bc7a8aade1f2eadfade9406", "", "Pattern=Bülbül Yuvası;Palette=Soot & Gold;Ground=Indigo;Stones=Medium;Flow=Horizontal;Finish=Zerefşan;Frame=Full Sheet;Rarity=Legendary", 14816, "97a0f4ea3fed89502d23baa3f765ed34654bd55a88c28bf042f763efdb02e1a0"],
  ["SampleSeed(185) cover", "d045d849a7633acfe3af5cec09b0ca34fbd1adb2d49d62635ca22210a8becbec", "", "Pattern=Hatip;Palette=Sinopia;Ground=Cream;Stones=Large;Flow=Still;Finish=Clean;Frame=Kenar;Rarity=Mythic", 13186, "c30a6cff19205c32f962fdb71cb2ebfc9cbaeb19524c6c3781e0b614bf833b4d"],
  ["SampleSeed(3609) largest", "5e8b10461a31410c432563e808003adffd3381901727407280ba347d2f9e00c9", "", "Pattern=Taraklı;Palette=Earth;Ground=Cream;Stones=Medium;Flow=Vertical;Finish=Zerefşan;Frame=Kenar;Rarity=Rare", 16454, "5a362faf87638e331b1d6ccf6cd11edb07d96213e71c34e74c5eb4a78be8a944"],
  ["Şal SampleSeed(3959) worst gas", "2d6129285f93c914d9b698d218dde629101d299d696be2e88bc0c7eb84def9c2", "{\"pattern\":\"Şal\",\"palette\":\"Seeded\"}", "Pattern=Şal;Palette=Spring;Ground=Cream;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Common", 15356, "5ddab25bce519ffe72bdc7e986ee7d8cabe193af24ce0d30ef02140975c36191"],
  ["Çiçekli SampleSeed(1529)", "763a195401088e661e083c80c684872eb0e8afc92a9c44c1d3b14f0388db6d66", "{\"pattern\":\"Çiçekli\",\"palette\":\"Seeded\"}", "Pattern=Çiçekli;Palette=Spring;Ground=Cream;Stones=Large;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 13713, "9303e714246baf8c11276a02520a475246c7612b88999033536727ee58d6183b"],
  ["Hatip SampleSeed(3329)", "db13cdf858f86dc1dc6d232976ed8353b8a0951fe928b84808819c77be928373", "{\"pattern\":\"Hatip\",\"palette\":\"Seeded\"}", "Pattern=Hatip;Palette=Spring;Ground=Celadon;Stones=Large;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 13965, "535041576130bd3cb21f1bfa9fe37e96295881c768336394374894dabe12786e"],
  ["Bülbül Yuvası SampleSeed(3959)", "2d6129285f93c914d9b698d218dde629101d299d696be2e88bc0c7eb84def9c2", "{\"pattern\":\"Bülbül Yuvası\",\"palette\":\"Seeded\"}", "Pattern=Bülbül Yuvası;Palette=Spring;Ground=Cream;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 14692, "e1408d625be2253020133ae0dc6e1c18841be8b51e2b6fb2b2122fd194317d7d"],
  ["Battal SampleSeed(3959)", "2d6129285f93c914d9b698d218dde629101d299d696be2e88bc0c7eb84def9c2", "{\"pattern\":\"Battal\",\"palette\":\"Night\"}", "Pattern=Battal;Palette=Night;Ground=Cream;Stones=Medium;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Common", 14384, "37a44bba1f7c5e94a2c72f7b1f34564759a5c57bebbfc58dd80839799b3fc223"],
  ["Gelgit pinned", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "{\"pattern\":\"Gelgit\",\"palette\":\"Sinopia\"}", "Pattern=Gelgit;Palette=Sinopia;Ground=Cream;Stones=Large;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 14204, "3ef14b328511290c4b593c4120af484b202289ed716f11c3c91c03d0b0bfbdf9"],
  ["Taraklı pinned", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "{\"pattern\":\"Taraklı\",\"palette\":\"Seeded\"}", "Pattern=Taraklı;Palette=Earth;Ground=Celadon;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Common", 14726, "91651122e7260bdc4881c249585756e4601d71e6b2a71e3511cb461ce8941c08"],
  ["Şal SampleSeed(3871) largest pinned", "b165f70f132f4c292f51b6a97d7f0282e37d84cbaab043f06ae61b48e02052e7", "{\"pattern\":\"Şal\",\"palette\":\"Seeded\"}", "Pattern=Şal;Palette=Earth;Ground=Cream;Stones=Small;Flow=Horizontal;Finish=Zerefşan;Frame=Kenar;Rarity=Rare", 16238, "3adc523900d0efa39d0afa7158a44b42b44cd68ac1e4c976b4084136f91a5245"],
  ["Hatip SampleSeed(1529)", "763a195401088e661e083c80c684872eb0e8afc92a9c44c1d3b14f0388db6d66", "{\"pattern\":\"Hatip\",\"palette\":\"Lahore & Ochre\"}", "Pattern=Hatip;Palette=Lahore & Ochre;Ground=Cream;Stones=Large;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 13925, "199f86e08a4c74a6688af9eadbc66219844541fb37cce3f20f4375aad2f0be5c"],
  ["Çiçekli pinned", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "{\"pattern\":\"Çiçekli\",\"palette\":\"Spring\"}", "Pattern=Çiçekli;Palette=Spring;Ground=Mustard;Stones=Large;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 12216, "7286985a94ae1f8ba6d1ad259b25ca550b7472f7bb80b460b34664bdfc66658c"],
  ["palette pinned", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "{\"pattern\":\"Seeded\",\"palette\":\"Soot & Gold\"}", "Pattern=Gelgit;Palette=Soot & Gold;Ground=Cream;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 14828, "593d221370ce4af71619cc249a1c4b64975f3ce98f314334db3ff7d025fb4a29"],
  ["empty seed", "", "", "Pattern=Taraklı;Palette=Night;Ground=Celadon;Stones=Large;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Common", 14260, "efdab703a46885b2d1ac8bf3b6711fff8c67c815412cc969f8fd8337619330a7"],
  ["non-hex seed", "çü|ebru", "", "Pattern=Battal;Palette=Night;Ground=Rose;Stones=Small;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Common", 11490, "6ece7d781b5581d8509cc0e9905e769492abc28cc3f7a2d354b31145790dd2c8"],
];

/** sha256 of Render(SampleInput()): the fingerprint core stores at Register. */
const FINGERPRINT = "bb69fb3b0400d4e15156f9feeb400ffa882c1143872e4278c7f4fc254699c6d8";
const SCHEMA = JSON.parse(EBRU_PARAMS_SCHEMA) as { properties: { pattern: { enum: string[] }; palette: { enum: string[] } } };
const PATTERNS = SCHEMA.properties.pattern.enum.slice(1);
const PALETTES = SCHEMA.properties.palette.enum.slice(1);

const byteLength = (s: string) => new TextEncoder().encode(s).length;
const sampleSeed = (i: number) => sha256Hex(`art|sample|v1|${i}`);

describe("ebru TypeScript port", () => {
  it.each(GOLDEN)("matches the Gno engine byte for byte: %s", async (_name, seed, params, traits, len, hash) => {
    expect(validateEbruParams(params)).toBe(true);
    expect(ebruTraitString(seed, params)).toBe(traits);
    const svg = ebruSvg(seed, params);
    expect(byteLength(svg)).toBe(len);
    expect(await sha256Hex(svg)).toBe(hash);
  });

  it("uses the platform's sample seeds and pins the fingerprint", async () => {
    expect(await sha256Hex("art|engine-sample|v1")).toBe(GOLDEN[0]![1]);
    for (let i = 0; i <= 7; i++) expect(await sampleSeed(i)).toBe(GOLDEN[2 + i]![1]);
    expect(await sha256Hex(ebruSvg(GOLDEN[0]![1]))).toBe(FINGERPRINT);
  });

  it("renderEbru() returns the svg and the traits in manifest order", () => {
    const { svg, traits } = renderEbru(GOLDEN[0]![1], "");
    expect(svg).toBe(ebruSvg(GOLDEN[0]![1]));
    expect(traits.map((t) => t.trait_type)).toEqual([...EBRU_TRAIT_TYPES]);
    expect(EBRU_TRAIT_TYPES.length).toBeLessThanOrEqual(8);
  });

  it("Studio's canonical defaults are accepted and render like empty params", () => {
    const schema = parseParamsSchema(EBRU_PARAMS_SCHEMA);
    expect(schema.ignored).toEqual([]);
    expect(schema.props.map(([k]) => k)).toEqual(["pattern", "palette"]);
    const canonical = encodeParams(schema, defaults(schema));
    expect(canonical).toBe(EBRU_DEFAULT_PARAMS);
    expect(ebruSvg(GOLDEN[3]![1], canonical)).toBe(ebruSvg(GOLDEN[3]![1], ""));
    expect(PATTERNS).toHaveLength(7);
    expect(PALETTES).toHaveLength(7);
    for (const pattern of ["Seeded", ...PATTERNS]) {
      for (const palette of ["Seeded", ...PALETTES]) {
        const p = encodeParams(schema, { pattern, palette });
        expect(validateEbruParams(p)).toBe(true);
        const pinned = ebruTraits(GOLDEN[4]![1], p), base = ebruTraits(GOLDEN[4]![1]);
        if (pattern !== "Seeded") expect(pinned.Pattern).toBe(pattern);
        if (palette !== "Seeded") expect(pinned.Palette).toBe(palette);
        expect([pinned.Ground, pinned.Stones, pinned.Finish, pinned.Frame]).toEqual([base.Ground, base.Stones, base.Finish, base.Frame]);
      }
    }
  });

  it("rejects everything but the canonical form", () => {
    for (const p of ["{}", " ", "x", "null", `{"pattern":"Seeded"}`, `{"palette":"Seeded","pattern":"Seeded"}`,
      `{"pattern":"","palette":"Seeded"}`, `{"pattern":"seeded","palette":"Seeded"}`, `{"pattern":"Tarakli","palette":"Seeded"}`,
      EBRU_DEFAULT_PARAMS + " ", `{"pattern": "Seeded","palette":"Seeded"}`, `{"pattern":"Seeded","palette":"Seeded","x":1}`,
      `{"pattern":"Tarakl\\u0131","palette":"Seeded"}`, `{"pattern":"Seeded","palette":"Soot \\u0026 Gold"}`,
      `{"pattern":"a"b","palette":"Seeded"}`, `{"pattern":"`]) {
      expect(validateEbruParams(p)).toBe(false);
      expect(() => ebruSvg("x", p)).toThrow(/ebru: params/);
    }
  });

  it("passes the on-chain allowlist on 1,050 renders and stays well under MaxSVGBytes", async () => {
    let max = 0;
    const params = ["", ...PATTERNS.map((p) => `{"pattern":"${p}","palette":"Seeded"}`)];
    for (let i = 0; i < 1050; i++) {
      const svg = ebruSvg(await sampleSeed(i), params[i % params.length]!);
      expect(svgProblem(svg, 28672)).toBeNull();
      expect(svg.includes("blend")).toBe(false);
      max = Math.max(max, byteLength(svg));
    }
    expect(max).toBeLessThanOrEqual(18000);
  }, 120_000);
});
