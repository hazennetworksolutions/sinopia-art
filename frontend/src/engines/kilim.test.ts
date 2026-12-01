import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/chain/provenance";
import { parseParamsSchema, defaults, encodeParams } from "./paramsSchema";
import {
  KILIM_DEFAULT_PARAMS,
  KILIM_PARAMS_SCHEMA,
  KILIM_TRAIT_TYPES,
  kilimSvg,
  kilimTraitString,
  render,
  validateKilimParams,
} from "./kilim";

/**
 * Golden vectors asserted by the Gno engine's own test
 * (realms/p/art/kilim/v1/kilim_test.gno, TestGoldenVectors) and produced by
 * the Python reference (prototype + documented deltas, floor // and %):
 * name | seed | params | TraitString | len(SVG) | sha256(SVG).
 */
const GOLDEN: [string, string, string, string, number, string][] = [
  ["SampleInput", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "Dyes=Madder & Indigo;Field=Ladder;Motif=Star;Border=Open Field;Abrash=Faint;Symmetry=Mirrored;Fringe=Loose;Rarity=Rare", 4638, "a50693874cf408b5c24c306785bab1732af0d818952c9f8f892e19cc75bdebff"],
  ["SampleInput canonical defaults", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "{\"dyes\":\"Seeded\",\"field\":\"Seeded\",\"loom\":\"Fine\",\"abrash\":true}", "Dyes=Madder & Indigo;Field=Ladder;Motif=Star;Border=Open Field;Abrash=Faint;Symmetry=Mirrored;Fringe=Loose;Rarity=Rare", 4638, "a50693874cf408b5c24c306785bab1732af0d818952c9f8f892e19cc75bdebff"],
  ["SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "Dyes=Steppe;Field=Ladder;Motif=Comb;Border=Sawtooth;Abrash=Strong;Symmetry=Mirrored;Fringe=Loose;Rarity=Rare", 6022, "8a155f1bcfcc808f227bd00cf9b0e93f5199a11e80bcb3c6e3434d4c6f741afa"],
  ["SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "Dyes=Madder & Indigo;Field=Medallion;Motif=Diamond;Border=Sawtooth;Abrash=Faint;Symmetry=Mirrored;Fringe=Knotted;Rarity=Common", 7278, "ef75fe693e2a8a73cde45a05fe2c5fb128542a57c700017dcb3ff2fdfa976e6b"],
  ["SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "Dyes=Undyed;Field=Banded;Motif=Comb;Border=Double;Abrash=Faint;Symmetry=Mirrored;Fringe=Knotted;Rarity=Rare", 6660, "222234992c7dc62b9b15644c8d2d65ab2f9688782856eac128330d9b0d48412c"],
  ["SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "Dyes=Madder & Indigo;Field=Banded;Motif=Diamond;Border=Sawtooth;Abrash=None;Symmetry=Mirrored;Fringe=Loose;Rarity=Common", 5518, "630f9a85d00848ec2d9450395ed5a87ddc17088251aba76b227adc5000634fd6"],
  ["SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "Dyes=Night Indigo;Field=Lattice;Motif=Diamond;Border=Stripes;Abrash=None;Symmetry=Mirrored;Fringe=Loose;Rarity=Uncommon", 6760, "fb502671b36dc483bb60ff1778211be257daae6c2bac660b0e65510033fffc7f"],
  ["SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "Dyes=Walnut & Bone;Field=Ladder;Motif=Hooked;Border=Stripes;Abrash=Faint;Symmetry=Mirrored;Fringe=Loose;Rarity=Uncommon", 6252, "86c545542422456c88ef7ecd168c628937b25e0d8020a700e2bbc341fbfd7df0"],
  ["SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "Dyes=Walnut & Bone;Field=Medallion;Motif=Diamond;Border=Running Diamonds;Abrash=None;Symmetry=Mirrored;Fringe=Loose;Rarity=Common", 5572, "98dae5528311f3047395e45e6f0d8dffbdb1914cb4cdeea36b5042aceacd7552"],
  ["SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "Dyes=Saffron;Field=Banded;Motif=Hooked;Border=Sawtooth;Abrash=Faint;Symmetry=Mirrored;Fringe=Knotted;Rarity=Common", 6828, "b323cea638726fed7af10a69ca88ed66a59183efd736337d4116239b37d2a75f"],
  ["SampleSeed(11) Banded flaw", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", "Dyes=Saffron;Field=Banded;Motif=Hooked;Border=Sawtooth;Abrash=Faint;Symmetry=Weaver's Flaw;Fringe=Loose;Rarity=Uncommon", 5323, "9c3a77546ee8dc6d529d8e435169148428f91b5044b1711ff196f1209d422d73"],
  ["SampleSeed(21) Lattice flaw", "639779c3d3beae79b82e8a54be865421db0944cc773788a52c1b409fbc7d7d32", "", "Dyes=Night Indigo;Field=Lattice;Motif=Comb;Border=Stripes;Abrash=Faint;Symmetry=Weaver's Flaw;Fringe=Loose;Rarity=Rare", 6864, "728520eacbe902829547e839b7e8a9ecc532eacc4e4fa60b96bf53c824377e29"],
  ["SampleSeed(38) Medallion flaw", "14fd6428a6c61e9ebb11f64652dbf72bf7b6abdd028ec2831c35e18a8d081ee8", "", "Dyes=Walnut & Bone;Field=Medallion;Motif=Hooked;Border=Sawtooth;Abrash=None;Symmetry=Weaver's Flaw;Fringe=Loose;Rarity=Uncommon", 5731, "32ed65707354ab0504e1cb93d8ca7b9a19024777bb1111997ef33629e0e93ee4"],
  ["SampleSeed(2341) largest", "af91047b67181c81a0656517e3f703f6eb363e6368ef5af21f52d14d1430f566", "", "Dyes=Madder & Indigo;Field=Lattice;Motif=Hooked;Border=Sawtooth;Abrash=None;Symmetry=Mirrored;Fringe=Knotted;Rarity=Common", 8514, "64876e20410272967001f3042457aef6da5ce3da3ce7579ab2e3cd71fceddf00"],
  ["empty seed", "", "", "Dyes=Walnut & Bone;Field=Banded;Motif=Hooked;Border=Sawtooth;Abrash=Faint;Symmetry=Mirrored;Fringe=Loose;Rarity=Common", 5878, "12218ec84cfa05d60a1427531ac8f71fc6cefbe060d94e03af4556f97d9d9d63"],
  ["non-hex seed", "çü|kilim", "", "Dyes=Madder & Indigo;Field=Lattice;Motif=Hooked;Border=Running Diamonds;Abrash=Faint;Symmetry=Mirrored;Fringe=Loose;Rarity=Common", 5887, "bf805a15a24a4b5c362c7dfcc6fada5ad3d152c31607162608c0b9fa130c4d5b"],
  ["prototype seed 0", "4a10954a4ae2abeea8fbb66db93d4500e69db7953ec9e47efc077c7c5b226b84", "", "Dyes=Undyed;Field=Medallion;Motif=Star;Border=Double;Abrash=Faint;Symmetry=Weaver's Flaw;Fringe=Bound;Rarity=Legendary", 6003, "5cee6c0f11dc000843a08ee8271e94da66e51473c30c6cdc05c29887d11d65c3"],
  ["coarse sinopia earth", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "{\"dyes\":\"Sinopia Earth\",\"field\":\"Seeded\",\"loom\":\"Coarse\",\"abrash\":true}", "Dyes=Sinopia Earth;Field=Banded;Motif=Diamond;Border=Sawtooth;Abrash=None;Symmetry=Mirrored;Fringe=Loose;Rarity=Common", 3680, "4efb73d4d9b805d3e60ab05b0e36c4e15b021d1724a134acb7ddcfca7a187739"],
  ["lattice no abrash", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "{\"dyes\":\"Seeded\",\"field\":\"Lattice\",\"loom\":\"Fine\",\"abrash\":false}", "Dyes=Madder & Indigo;Field=Lattice;Motif=Diamond;Border=Sawtooth;Abrash=None;Symmetry=Mirrored;Fringe=Knotted;Rarity=Common", 7230, "975ddf91be7610867c501b9d97ba6301cca50b8b57b646a3860c2bc9e750130e"],
  ["ladder night indigo coarse", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "{\"dyes\":\"Night Indigo\",\"field\":\"Ladder\",\"loom\":\"Coarse\",\"abrash\":true}", "Dyes=Night Indigo;Field=Ladder;Motif=Hooked;Border=Stripes;Abrash=Faint;Symmetry=Mirrored;Fringe=Loose;Rarity=Common", 4687, "978e51f784c4db78314a748716b97886c7b17d0b47a40488e55f673a357083c5"],
  ["banded undyed", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "{\"dyes\":\"Undyed\",\"field\":\"Banded\",\"loom\":\"Fine\",\"abrash\":true}", "Dyes=Undyed;Field=Banded;Motif=Diamond;Border=Running Diamonds;Abrash=None;Symmetry=Mirrored;Fringe=Loose;Rarity=Common", 5156, "924a0820ceae4ba6755ba0510e813b46ccdd4ab3e85c5b50b4e5b993c178b507"],
  ["coarse lattice flaw", "639779c3d3beae79b82e8a54be865421db0944cc773788a52c1b409fbc7d7d32", "{\"dyes\":\"Seeded\",\"field\":\"Seeded\",\"loom\":\"Coarse\",\"abrash\":true}", "Dyes=Night Indigo;Field=Lattice;Motif=Comb;Border=Stripes;Abrash=Faint;Symmetry=Weaver's Flaw;Fringe=Loose;Rarity=Rare", 4488, "e6a3ce31947236cb7c0ab58542559428426076a52bb3bf4b9fdbe0be8c0394d4"],
  ["triple madder", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "{\"dyes\":\"Madder & Indigo\",\"field\":\"Triple\",\"loom\":\"Fine\",\"abrash\":false}", "Dyes=Madder & Indigo;Field=Triple;Motif=Eye;Border=Open Field;Abrash=None;Symmetry=Mirrored;Fringe=Loose;Rarity=Rare", 5101, "7b5fcd2fde5a2d2241aab120bcf42138a999617f4df7f97d51dde5756f594984"],
];

const byteLength = (s: string) => new TextEncoder().encode(s).length;

describe("kilim TypeScript port", () => {
  it.each(GOLDEN)("matches the Gno engine byte for byte: %s", async (_name, seed, params, traits, len, hash) => {
    expect(validateKilimParams(params)).toBe(true);
    expect(kilimTraitString(seed, params)).toBe(traits);
    const svg = kilimSvg(seed, params);
    expect(byteLength(svg)).toBe(len);
    expect(await sha256Hex(svg)).toBe(hash);
  });

  it("uses the platform's sample seeds", async () => {
    expect(await sha256Hex("art|engine-sample|v1")).toBe(GOLDEN[0]![1]);
    for (let i = 0; i <= 7; i++) expect(await sha256Hex(`art|sample|v1|${i}`)).toBe(GOLDEN[2 + i]![1]);
  });

  it("render() returns the svg and the traits in manifest order", () => {
    const { svg, traits } = render(GOLDEN[0]![1], "");
    expect(svg).toBe(kilimSvg(GOLDEN[0]![1]));
    expect(traits.map((t) => t.trait_type)).toEqual([...KILIM_TRAIT_TYPES]);
  });

  it("Studio's canonical defaults are accepted and render like empty params", () => {
    const schema = parseParamsSchema(KILIM_PARAMS_SCHEMA);
    expect(schema.ignored).toEqual([]);
    expect(schema.props.map(([k]) => k)).toEqual(["dyes", "field", "loom", "abrash"]);
    const canonical = encodeParams(schema, defaults(schema));
    expect(canonical).toBe(KILIM_DEFAULT_PARAMS);
    expect(kilimSvg(GOLDEN[3]![1], canonical)).toBe(kilimSvg(GOLDEN[3]![1], ""));
    const custom = encodeParams(schema, { ...defaults(schema), dyes: "Madder & Indigo", loom: "Coarse", abrash: false });
    expect(validateKilimParams(custom)).toBe(true);
  });

  it("rejects everything but the canonical form", () => {
    for (const p of ["{}", " ", "x", `{"dyes":"Seeded"}`, KILIM_DEFAULT_PARAMS + " ",
      `{"dyes": "Seeded","field":"Seeded","loom":"Fine","abrash":true}`,
      `{"field":"Seeded","dyes":"Seeded","loom":"Fine","abrash":true}`,
      `{"dyes":"Seeded","field":"Seeded","loom":"Medium","abrash":true}`,
      `{"dyes":"Seeded","field":"Seeded","loom":"Fine","abrash":1}`]) {
      expect(validateKilimParams(p)).toBe(false);
      expect(() => kilimSvg("x", p)).toThrow(/kilim: params/);
    }
  });
});
