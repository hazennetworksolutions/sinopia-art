import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/chain/provenance";
import { GIORNATE_PARAMS_SCHEMA, GIORNATE_TRAIT_TYPES, giornateSvg, giornateTraits, render, validateGiornateParams } from "./giornate";
import { defaults, encodeParams, parseParamsSchema } from "./paramsSchema";

/**
 * Golden vectors pinned in the Gno test (p/.../art/giornate/v1 TestGoldenVectors,
 * which recomputes them on gno v1.7.0): seed | params | len(SVG) | sha256(SVG) | traits.
 */
const GOLDEN: [string, string, number, string, string][] = [
  ["abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", 7861, "44ec27ea29c5a7c38ac90e73de6be96ddd8d3a93e6741275719d5d9a68fa0e2e", "Pigments=Terra Verde;Giornate=Countless;Completion=Advanced;Motif=Annunciation;Hatch=Cross;Construction=Squaring Grid;Gilding=None;Craquelure=None;Rarity=Rare"],
  ["2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", 6727, "5755cb33357ef17b5160d8ed6bcad232193ea065c2951c2552401cca037f786c", "Pigments=Terra Verde;Giornate=Few;Completion=Half Wall;Motif=Tondi;Hatch=Parallel;Construction=Axes;Gilding=Leaf Halos;Craquelure=Heavy;Rarity=Rare"],
  ["d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", 5818, "ac3a1aaf345e3339a1642fc21f4a9a4f701b0dd46d505567a7393e880e0efc51", "Pigments=Verdaccio;Giornate=Many;Completion=Nearly Done;Motif=Mandorla;Hatch=Cross;Construction=Axes;Gilding=Leaf Halos;Craquelure=None;Rarity=Legendary"],
  ["b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", 8077, "e0be1eebefdf82ebcc93f64bad66f4cb960d5218cac570fe58ae285790e0de43", "Pigments=Terra Verde;Giornate=Many;Completion=Half Wall;Motif=Procession;Hatch=Parallel;Construction=Axes;Gilding=None;Craquelure=None;Rarity=Common"],
  ["d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", 5279, "25b47461d87f3861bcf53284995732cb9f64d2bf5d9ca92bdde0b5e31a114846", "Pigments=Umber;Giornate=Several;Completion=Half Wall;Motif=Stair;Hatch=Parallel;Construction=Squaring Grid;Gilding=None;Craquelure=Light;Rarity=Common"],
  ["fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", 5999, "aaf1b0ffa8a06ef427893ed3ebc89ff643147f385ede8d26ce14dbeb52b64738", "Pigments=Cinnabar;Giornate=Many;Completion=Advanced;Motif=Stair;Hatch=Cross;Construction=Squaring Grid;Gilding=None;Craquelure=Light;Rarity=Uncommon"],
  ["459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", 6469, "19b81fcb8e0c0c799c6de01bd8e9f5b369406c6167db26fe1707a48f27342fb2", "Pigments=Cinnabar;Giornate=Few;Completion=Fresh Start;Motif=Tondi;Hatch=Parallel;Construction=Squaring Grid;Gilding=None;Craquelure=Heavy;Rarity=Rare"],
  ["2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", 11727, "af006ac99bfab86f94d5c6bdd4da1c055a0a239ea29e6320ffe5dc5462f30bf5", "Pigments=Lapis & Ochre;Giornate=Many;Completion=Advanced;Motif=Procession;Hatch=Cross;Construction=Axes;Gilding=None;Craquelure=None;Rarity=Common"],
  ["0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", 7111, "528f00b85921fa57befda538f3b3892752e918608cf00dfae4558cc630774387", "Pigments=Lapis & Ochre;Giornate=Countless;Completion=Advanced;Motif=Stair;Hatch=Parallel;Construction=Squaring Grid;Gilding=None;Craquelure=Heavy;Rarity=Rare"],
  ["a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", 3058, "58021a698d4a125e36693690ab3a643bfb8043b34364583a518b02b4569644d1", "Pigments=Cinnabar;Giornate=Several;Completion=Finished;Motif=Annunciation;Hatch=None;Construction=None;Gilding=None;Craquelure=None;Rarity=Rare"],
  ["94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", 5042, "c0b7db24216d09b531027d68347a10d1eeec1efcab5674913a77b05367204ef3", "Pigments=Lapis & Ochre;Giornate=Few;Completion=Advanced;Motif=Tondi;Hatch=Cross;Construction=Axes;Gilding=None;Craquelure=Light;Rarity=Common"],
  ["02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", 9995, "c80e000f4c66ffa88048f432658402551bfe835133de92d15570916933bd4231", "Pigments=Lapis & Ochre;Giornate=Many;Completion=Half Wall;Motif=Procession;Hatch=Cross;Construction=Compass Arcs;Gilding=None;Craquelure=None;Rarity=Uncommon"],
  ["0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "", 6361, "459b67165efe001eab2e4d1cd9f77f31579540f5bbbcc8ee5a8024df93a4643b", "Pigments=Umber;Giornate=Many;Completion=Fresh Start;Motif=Arcade;Hatch=Cross;Construction=Axes;Gilding=None;Craquelure=None;Rarity=Uncommon"],
  ["", "", 9734, "b68a1c129a9d61964360de83c899bbffa1647e0f6e1406c7edd52e1e8dd76294", "Pigments=Cinnabar;Giornate=Many;Completion=Advanced;Motif=Procession;Hatch=Cross;Construction=Squaring Grid;Gilding=None;Craquelure=None;Rarity=Common"],
  ["çü", "", 6439, "f12c5f2c67a54f6b864660af378349670dba1beec339eb833c7c72b0e64b3b5f", "Pigments=Lapis & Ochre;Giornate=Several;Completion=Half Wall;Motif=Tondi;Hatch=Parallel;Construction=Compass Arcs;Gilding=Leaf Halos;Craquelure=Light;Rarity=Uncommon"],
  ["abc", "", 5773, "27d612b9604d9742970897a27954f9c520746b7ab2a7a04de87fccf8b40d8755", "Pigments=Terra Verde;Giornate=Several;Completion=Half Wall;Motif=Tondi;Hatch=Cross;Construction=Squaring Grid;Gilding=None;Craquelure=Light;Rarity=Common"],
  ["ba9d07067dd0a0409d8a26647f7f97c1a21b2ed9fae00b40714ad012b49d0af3", "", 14663, "d0e7faa615a7cf853a2a09be6d98384c889ce33c8e6255e2385928bd16d5ac03", "Pigments=Lapis & Ochre;Giornate=Countless;Completion=Half Wall;Motif=Procession;Hatch=Cross;Construction=Axes;Gilding=Leaf Halos;Craquelure=Heavy;Rarity=Rare"],
  ["2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "{\"palette\":\"Seeded\",\"stage\":\"Seeded\",\"patches\":\"Seeded\",\"grain\":true}", 6727, "5755cb33357ef17b5160d8ed6bcad232193ea065c2951c2552401cca037f786c", "Pigments=Terra Verde;Giornate=Few;Completion=Half Wall;Motif=Tondi;Hatch=Parallel;Construction=Axes;Gilding=Leaf Halos;Craquelure=Heavy;Rarity=Rare"],
  ["d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "{\"palette\":\"Giotto Blue\",\"stage\":\"Finished\",\"patches\":\"Countless\",\"grain\":false}", 3092, "8cf3be3a4eed964a82bc6868bb5a6c6eb40a06d44457c208fc7b7a9014993ed8", "Pigments=Giotto Blue;Giornate=Countless;Completion=Finished;Motif=Mandorla;Hatch=None;Construction=None;Gilding=Leaf Halos;Craquelure=None;Rarity=Uncommon"],
  ["b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "{\"palette\":\"Seeded\",\"stage\":\"Pure Sinopia\",\"patches\":\"Few\",\"grain\":true}", 4297, "e23b035ea46850d8849f79d15d980040af0d067539e4f4a2e545b3f2e14f71a7", "Pigments=Unpainted;Giornate=Few;Completion=Pure Sinopia;Motif=Procession;Hatch=Parallel;Construction=Axes;Gilding=None;Craquelure=None;Rarity=Common"],
  ["d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "{\"palette\":\"Lapis & Ochre\",\"stage\":\"Fresh Start\",\"patches\":\"Many\",\"grain\":false}", 5462, "8d73b853f5ae11f4d07712633d9d85865081287f590c53a219e748ef2d2331af", "Pigments=Lapis & Ochre;Giornate=Many;Completion=Fresh Start;Motif=Stair;Hatch=Parallel;Construction=Squaring Grid;Gilding=None;Craquelure=Light;Rarity=Common"],
  ["fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "{\"palette\":\"Verdaccio\",\"stage\":\"Seeded\",\"patches\":\"Seeded\",\"grain\":true}", 5999, "f56d2bcc9e7774a222cfd069f6b5865475bf81afba3f33ca21ff14c32d2fdd36", "Pigments=Verdaccio;Giornate=Many;Completion=Advanced;Motif=Stair;Hatch=Cross;Construction=Squaring Grid;Gilding=None;Craquelure=Light;Rarity=Uncommon"],
  ["14fd6428a6c61e9ebb11f64652dbf72bf7b6abdd028ec2831c35e18a8d081ee8", "{\"palette\":\"Cinnabar\",\"stage\":\"Nearly Done\",\"patches\":\"Countless\",\"grain\":true}", 14480, "75d5d76cdb6d2e0c4736f8b9ab41ef00225d8cebfe700f082cb00204838a6b37", "Pigments=Cinnabar;Giornate=Countless;Completion=Nearly Done;Motif=Procession;Hatch=Parallel;Construction=Compass Arcs;Gilding=None;Craquelure=Heavy;Rarity=Uncommon"],
];

const traitLine = (ts: { trait_type: string; value: string }[]) => ts.map((t) => `${t.trait_type}=${t.value}`).join(";");

describe("giornate TypeScript twin", () => {
  it.each(GOLDEN)("matches the Gno engine byte for byte: %j %j", async (seed, params, len, hash, traits) => {
    const out = render(seed, params);
    expect(traitLine(out.traits)).toBe(traits);
    expect(new TextEncoder().encode(out.svg).length).toBe(len);
    expect(await sha256Hex(out.svg)).toBe(hash);
  });

  it("emits the manifest trait types in order", () => {
    expect(giornateTraits(GOLDEN[0]![0]).map((t) => t.trait_type)).toEqual([...GIORNATE_TRAIT_TYPES]);
  });

  it("Studio's default form encodes to params that render exactly like \"\"", () => {
    const schema = parseParamsSchema(GIORNATE_PARAMS_SCHEMA);
    expect(schema.ignored).toEqual([]);
    expect(schema.props.map(([k]) => k)).toEqual(["palette", "stage", "patches", "grain"]);
    const params = encodeParams(schema, defaults(schema));
    expect(params).toBe('{"palette":"Seeded","stage":"Seeded","patches":"Seeded","grain":true}');
    expect(validateGiornateParams(params)).toBe(true);
    const seed = GOLDEN[1]![0];
    expect(giornateSvg(seed, params)).toBe(giornateSvg(seed));
  });

  it("accepts every schema value and rejects anything but canonical JSON", () => {
    const schema = parseParamsSchema(GIORNATE_PARAMS_SCHEMA);
    for (const [key, prop] of schema.props) {
      const values = prop.type === "string" ? prop.enum : [true, false];
      for (const v of values) {
        expect(validateGiornateParams(encodeParams(schema, { ...defaults(schema), [key]: v }))).toBe(true);
      }
    }
    expect(validateGiornateParams("")).toBe(true);
    for (const bad of ["{}", " ", '{"palette":"Seeded"}', '{"palette":"seeded","stage":"Seeded","patches":"Seeded","grain":true}',
      '{"palette":"Seeded","stage":"Seeded","patches":"Seeded","grain":"true"}', '{"palette":"Unpainted","stage":"Seeded","patches":"Seeded","grain":true}']) {
      expect(validateGiornateParams(bad)).toBe(false);
    }
    expect(() => giornateSvg(GOLDEN[1]![0], "{}")).toThrow();
  });
});
