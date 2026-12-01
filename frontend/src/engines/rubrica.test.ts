import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/chain/provenance";
import { defaults, encodeParams, parseParamsSchema } from "./paramsSchema";
import { RUBRICA_PARAMS_SCHEMA, RUBRICA_TRAIT_TYPES, render, rubricaTraitString, validateParams } from "./rubrica";

/**
 * Golden vectors asserted by rubrica_test.gno (p/…/sinopia/art/rubrica/v1) on
 * the Gno engine: seed | params | TraitString | len(SVG) | sha256(SVG).
 * Row 0 is engine.SampleInput().Seed (its hash is the on-chain fingerprint),
 * rows 1-12 are engine.SampleSeed(0..11).
 */
const GOLDEN: [string, string, string, number, string][] = [
  ["abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "Script=Uncial;Layout=Glossed;Hand=Book;Rubrication=Full;Vellum=Rag Paper;Ink=Carbon;Damage=None;Alphabet=16;Rarity=Rare", 17249, "5565972025909a38ddc9e3e19dbcd1bbc7c1be3f8fe537ea98921b4f90650d04"],
  ["b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "Script=Runic;Layout=Glossed;Hand=Display;Rubrication=None;Vellum=Purple;Ink=Chrysography;Damage=None;Alphabet=16;Rarity=Mythic", 14213, "72ecbcb4d235c22be7b8b52e429a790b2aa7184a397f82ded435fc1df8773af7"],
  ["2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "Script=Uncial;Layout=Single Column;Hand=Fine;Rubrication=Initials;Vellum=Goatskin;Ink=Iron Gall;Damage=Water Stain;Alphabet=10;Rarity=Common", 15862, "c1cbe7793cdc158c0473a4d8c976b2eb11cc667978120f8871bbd140beb737d6"],
  ["d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "Script=Hanging;Layout=Scroll;Hand=Display;Rubrication=Full;Vellum=Goatskin;Ink=Iron Gall;Damage=Water Stain;Alphabet=14;Rarity=Legendary", 5558, "c36e81b6aeecb35ac900a9985831acc4706742af47982478dba40ba5103fca9f"],
  ["b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "Script=Uncial;Layout=Scroll;Hand=Fine;Rubrication=None;Vellum=Calfskin;Ink=Iron Gall;Damage=None;Alphabet=13;Rarity=Common", 10375, "f19db77b2eb73b70d3d0baed0d429ff81725199ec3c09017ee69770bb29c5bb8"],
  ["d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "Script=Runic;Layout=Two Columns;Hand=Fine;Rubrication=Rubrics;Vellum=Calfskin;Ink=Carbon;Damage=None;Alphabet=16;Rarity=Uncommon", 16962, "33427697abd4848d6d7989d62a90bdcddc135e8d70003648ea9188fe0f4e837e"],
  ["fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "Script=Lapidary;Layout=Glossed;Hand=Book;Rubrication=Rubrics;Vellum=Goatskin;Ink=Carbon;Damage=None;Alphabet=13;Rarity=Uncommon", 16375, "7480e17d3509731e2971eaf11ccc33353d6ceed940b06dac8396e758b06c1cc2"],
  ["459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "Script=Lapidary;Layout=Single Column;Hand=Fine;Rubrication=Initials;Vellum=Calfskin;Ink=Carbon;Damage=None;Alphabet=14;Rarity=Common", 15707, "2b4c8a387e3e5a41fade6f1b477d1a87fc2cb125ec1cb51537e445cb4f6d43a8"],
  ["2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "Script=Uncial;Layout=Scroll;Hand=Book;Rubrication=None;Vellum=Goatskin;Ink=Iron Gall;Damage=None;Alphabet=12;Rarity=Common", 6529, "0e0cd622d93feb6b0b6ea338064ede2a6240112372b2be7d1508e3b77e1cbe43"],
  ["0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", "Script=Uncial;Layout=Glossed;Hand=Book;Rubrication=Rubrics;Vellum=Calfskin;Ink=Sepia;Damage=None;Alphabet=9;Rarity=Uncommon", 15991, "a2ac925993db1b6acb0b4e5caf1a5e880af287c042638448ac7afae8bdf3415f"],
  ["a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", "Script=Lapidary;Layout=Two Columns;Hand=Display;Rubrication=Full;Vellum=Calfskin;Ink=Sepia;Damage=None;Alphabet=16;Rarity=Uncommon", 6484, "90c3957de820382315273be1e8b7de0f35d009b02f1a8793f5ad7107bc65768a"],
  ["94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", "Script=Uncial;Layout=Single Column;Hand=Book;Rubrication=Initials;Vellum=Goatskin;Ink=Carbon;Damage=Wormholes;Alphabet=12;Rarity=Common", 8801, "55df1c339e0c6eb2dd54349da6b72efd17994d97f627d99195ef619f04aca95d"],
  ["02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", "Script=Lapidary;Layout=Scroll;Hand=Book;Rubrication=None;Vellum=Goatskin;Ink=Sepia;Damage=None;Alphabet=11;Rarity=Common", 6126, "5fb0675d1b99a972fd96ade8a1f99a8e1e6c929984ec426d23fac2692b4217b5"],
  ["", "", "Script=Lapidary;Layout=Stele;Hand=Book;Rubrication=None;Vellum=Stone;Ink=Incised;Damage=None;Alphabet=11;Rarity=Common", 5152, "8ed8c48785841f36a9b7d6383d50ea59dd06c60a856c31ab64d1870aa24fad46"],
  ["0000000000000000000000000000000000000000000000000000000000000000", "", "Script=Uncial;Layout=Two Columns;Hand=Fine;Rubrication=Rubrics;Vellum=Calfskin;Ink=Iron Gall;Damage=None;Alphabet=11;Rarity=Common", 16536, "b435f5d50b270bee063a13c79625911196cd66e7636bca9eb6ab0d550f0f882b"],
  ["ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff", "", "Script=Runic;Layout=Stele;Hand=Book;Rubrication=None;Vellum=Stone;Ink=Incised;Damage=None;Alphabet=9;Rarity=Uncommon", 5434, "172c128933a2ab29876858308ca8bb42a25b5528bb3ae4e7234c9d55e9ec3043"],
  ["çü", "", "Script=Uncial;Layout=Two Columns;Hand=Fine;Rubrication=Initials;Vellum=Calfskin;Ink=Lapis;Damage=Water Stain;Alphabet=9;Rarity=Rare", 16648, "3a83fb8d793569d65dc3a5fa124107ae613477bc867bdc1e5c8e14501b55674a"],
  ["2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "{\"script\":\"Cursive\",\"layout\":\"Glossed\",\"vellum\":\"Any\",\"damage\":true}", "Script=Cursive;Layout=Glossed;Hand=Fine;Rubrication=Initials;Vellum=Goatskin;Ink=Iron Gall;Damage=Water Stain;Alphabet=10;Rarity=Rare", 16544, "feec4aeebfcdc9486383eca278be6ca52fadde8c987c4af85891760ad36335ad"],
  ["d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "{\"script\":\"Runic\",\"layout\":\"Stele\",\"vellum\":\"Purple\",\"damage\":false}", "Script=Runic;Layout=Stele;Hand=Display;Rubrication=Rubrics;Vellum=Stone;Ink=Incised;Damage=None;Alphabet=14;Rarity=Uncommon", 4406, "752031e618218f58147216347f2752c0cfa96a6c3cebbea0ba9e83c7fc1ed55f"],
  ["b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "{\"script\":\"Hanging\",\"layout\":\"Two Columns\",\"vellum\":\"Purple\",\"damage\":true}", "Script=Hanging;Layout=Two Columns;Hand=Fine;Rubrication=None;Vellum=Purple;Ink=Chrysography;Damage=None;Alphabet=13;Rarity=Legendary", 17389, "fad066d27c3d24e107ebe3383e7085469e1eba31923789e80e6022b2a73f4c00"],
  ["d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "{\"script\":\"Any\",\"layout\":\"Any\",\"vellum\":\"Any\",\"damage\":true}", "Script=Runic;Layout=Two Columns;Hand=Fine;Rubrication=Rubrics;Vellum=Calfskin;Ink=Carbon;Damage=None;Alphabet=16;Rarity=Uncommon", 16962, "33427697abd4848d6d7989d62a90bdcddc135e8d70003648ea9188fe0f4e837e"],
  ["fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "{\"script\":\"Lapidary\",\"layout\":\"Scroll\",\"vellum\":\"Rag Paper\",\"damage\":false}", "Script=Lapidary;Layout=Scroll;Hand=Book;Rubrication=Rubrics;Vellum=Rag Paper;Ink=Carbon;Damage=None;Alphabet=13;Rarity=Common", 6734, "dffd53b26966b0448543808a4eb8f927a84b772d02e9e689f23789b9b8a6d0b5"],
  ["459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "{\"script\":\"Uncial\",\"layout\":\"Glossed\",\"vellum\":\"Goatskin\",\"damage\":true}", "Script=Uncial;Layout=Glossed;Hand=Fine;Rubrication=Initials;Vellum=Goatskin;Ink=Carbon;Damage=None;Alphabet=14;Rarity=Uncommon", 15616, "2d6fea5d563f34e245875c71bcb41b7bc10ce31281b437ace7fb3bfd1707fba0"],
];

const CANONICAL_DEFAULT = '{"script":"Any","layout":"Any","vellum":"Any","damage":true}';

describe("rubrica TypeScript twin", () => {
  it.each(GOLDEN)("matches the Gno engine byte for byte: %j %j", async (seed, params, traits, len, hash) => {
    expect(rubricaTraitString(seed, params)).toBe(traits);
    const { svg } = render(seed, params);
    expect(new TextEncoder().encode(svg).length).toBe(len);
    expect(await sha256Hex(svg)).toBe(hash);
  });

  it("returns traits in manifest order", () => {
    const { traits } = render(GOLDEN[0]![0]);
    expect(Object.keys(traits)).toEqual([...RUBRICA_TRAIT_TYPES]);
  });

  it("Studio's canonical defaults are the showcase look", () => {
    const schema = parseParamsSchema(RUBRICA_PARAMS_SCHEMA);
    expect(schema.ignored).toEqual([]);
    expect(schema.props.map(([k]) => k)).toEqual(["script", "layout", "vellum", "damage"]);
    const encoded = encodeParams(schema, defaults(schema));
    expect(encoded).toBe(CANONICAL_DEFAULT);
    for (const [seed] of GOLDEN.slice(0, 6)) {
      expect(render(seed, encoded).svg).toBe(render(seed, "").svg);
    }
  });

  it("accepts only \"\" and the canonical JSON", () => {
    expect(validateParams("")).toBeNull();
    expect(validateParams(CANONICAL_DEFAULT)).toBeNull();
    expect(validateParams('{"script":"Runic","layout":"Stele","vellum":"Purple","damage":false}')).toBeNull();
    for (const bad of [
      "{}", " ", "null", CANONICAL_DEFAULT + " ", CANONICAL_DEFAULT + "}",
      '{"layout":"Any","script":"Any","vellum":"Any","damage":true}',
      '{"script": "Any","layout":"Any","vellum":"Any","damage":true}',
      '{"script":"Gothic","layout":"Any","vellum":"Any","damage":true}',
      '{"script":"Any","layout":"Any","vellum":"Stone","damage":true}',
      '{"script":"Any","layout":"Any","vellum":"Any","damage":1}',
      '{"script":"Any","layout":"Any","vellum":"Any","damage":true,"x":1}',
    ]) {
      expect(validateParams(bad), bad).not.toBeNull();
    }
    expect(() => render(GOLDEN[0]![0], "{}")).toThrow();
  });
});
