import { describe, expect, it } from "vitest";
import { svgProblem } from "@/chain/assertSvg";
import { sha256Hex } from "@/chain/provenance";
import {
  GIORNATEV2_PARAMS_SCHEMA, GIORNATEV2_TRAIT_TYPES, giornatev2Svg, giornatev2TraitSet, giornatev2Traits, render, validateGiornatev2Params,
} from "./giornatev2";
import { defaults, encodeParams, parseParamsSchema } from "./paramsSchema";

/**
 * Golden vectors pinned in the Gno test (p/.../art/giornate/v2 TestGoldenVectors,
 * which recomputes them on gno v1.7.0): seed | params | len(SVG) | sha256(SVG) | traits.
 * Rows: the fingerprint sample, SampleSeed(1..20), edge seeds, the largest default
 * render (SampleSeed(41700)), 8 params sets (the last = the largest params render).
 */
const GOLDEN: [string, string, number, string, string][] = [
  ["abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675","",5433,"d4e4e9e530cc25a7ecaba21bc44444cd7958b112d6981a7b094883257321f3b1","Scene=Landscape;Pigments=Terra Verde;Sky=Starry Vault;Completion=Finished;Giornate=Many;Drawing=Covered;Condition=Intact;Rarity=Rare"],
  ["2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b","",11898,"628fcfa0c777ddbe3a4b4061c24c4d6cf251ae5ba0ead561c26f8a63dab908e1","Scene=Procession;Pigments=Terra Verde;Sky=Clear Sky;Completion=Half Wall;Giornate=Several;Drawing=Sinopia Line;Condition=Lacunae;Rarity=Common"],
  ["d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058","",10298,"25d6bc4abcfaaa944bba9552b3c8fecd3433fcca1e0c74eacad2bd78ec7b77a6","Scene=Annunciation;Pigments=Rose Madder;Sky=Gold Ground;Completion=Nearly Done;Giornate=Many;Drawing=Sinopia Line;Condition=Lacunae;Rarity=Legendary"],
  ["b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448","",7323,"20a7e860d919267e20c6ca641d086611d9ccd6170e876ed9414ba66633e5ed71","Scene=Lone Figure;Pigments=Lapis \u0026 Ochre;Sky=Clear Sky;Completion=Fresh Start;Giornate=Several;Drawing=Sinopia Line;Condition=Intact;Rarity=Uncommon"],
  ["d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af","",13792,"174e78bd426e1b48ca65284e568734156fd936042695123930c2220bd4b18415","Scene=Encounter;Pigments=Rose Madder;Sky=Clear Sky;Completion=Advanced;Giornate=Several;Drawing=Sinopia Line;Condition=Craquelure;Rarity=Common"],
  ["fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e","",6987,"cb35be12e6d1601463da733192572976ac5f8841e3dfa243c0565b1466033295","Scene=Landscape;Pigments=Cinnabar;Sky=Starry Vault;Completion=Advanced;Giornate=Many;Drawing=Sinopia Line;Condition=Intact;Rarity=Uncommon"],
  ["459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266","",10822,"e1b36a987afbc7505666004abfd179b12c90f97e1db636b80183d32a6289e4c0","Scene=Procession;Pigments=Cinnabar;Sky=Clear Sky;Completion=Half Wall;Giornate=Few;Drawing=Sinopia Line;Condition=Intact;Rarity=Common"],
  ["2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78","",7738,"09e514c9c4269e56a783cbc8f3e762c031031b36a82dba81396ee6348d7ead52","Scene=Lone Figure;Pigments=Lapis \u0026 Ochre;Sky=Starry Vault;Completion=Fresh Start;Giornate=Many;Drawing=Sinopia Line;Condition=Craquelure;Rarity=Uncommon"],
  ["0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d","",6276,"8d298badd2f25aa6fd5e91c73db52fcc3327fd137ac5e72e693a7953e22a58fe","Scene=Landscape;Pigments=Lapis \u0026 Ochre;Sky=Starry Vault;Completion=Nearly Done;Giornate=Few;Drawing=Spolvero;Condition=Intact;Rarity=Legendary"],
  ["a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2","",10691,"4e19e1eda0acaf1d8abd4b68a9e87190532e42e22c313791217d33676fc0ff2c","Scene=Encounter;Pigments=Cinnabar;Sky=Gold Ground;Completion=Finished;Giornate=Several;Drawing=Covered;Condition=Intact;Rarity=Uncommon"],
  ["94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec","",13554,"07a37c9dee3bb4f75ea157183e1c671ce1539c1fff58665de8279dfaac5476cb","Scene=Procession;Pigments=Lapis \u0026 Ochre;Sky=Starry Vault;Completion=Half Wall;Giornate=Many;Drawing=Sinopia Line;Condition=Lacunae;Rarity=Common"],
  ["02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b","",7570,"d9c910ec7f115145769ab8db2cf52e073e42b69498ae84f4c5285c5e842e0a38","Scene=Lone Figure;Pigments=Lapis \u0026 Ochre;Sky=Clear Sky;Completion=Fresh Start;Giornate=Many;Drawing=Pentimento;Condition=Craquelure;Rarity=Rare"],
  ["0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82","",10088,"cb80121c288f9529c7f57f60bea231972fe4d7ba418359a65b533967c3187ba3","Scene=Annunciation;Pigments=Umber;Sky=Clear Sky;Completion=Half Wall;Giornate=Many;Drawing=Sinopia Line;Condition=Intact;Rarity=Uncommon"],
  ["32eee930a11b6411215ec69958c8a7a6ef13c645641c9f2d347ac98886b3c56c","",12141,"f2b3a65b6c0874d7c27ba518abfc4adc88efa60989c4a082921881c59e7a64ba","Scene=Encounter;Pigments=Terra Verde;Sky=Gold Ground;Completion=Advanced;Giornate=Countless;Drawing=Sinopia Line;Condition=Intact;Rarity=Uncommon"],
  ["1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed","",7670,"9d29c085f6f810ce2fe1510b0fc9af77717f22158259b5c8565c4b2285f4487b","Scene=Lone Figure;Pigments=Terra Verde;Sky=Starry Vault;Completion=Advanced;Giornate=Few;Drawing=Sinopia Line;Condition=Lacunae;Rarity=Rare"],
  ["1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550","",16640,"6f5d42ff794d0a963105597a18798d16240b7e155505d23407d6e82f1a31d8a7","Scene=Gathering;Pigments=Cinnabar;Sky=Gold Ground;Completion=Fresh Start;Giornate=Several;Drawing=Sinopia Line;Condition=Lacunae;Rarity=Uncommon"],
  ["c37e1cddcc034ea6c73456b2a6daeb7cce67646d79347496705c293496ee136d","",7185,"241f9f2e0587b82ef59c331ec426e017fa79bb8d84449b39c79f110624edceae","Scene=Landscape;Pigments=Verdaccio;Sky=Starry Vault;Completion=Half Wall;Giornate=Few;Drawing=Sinopia Line;Condition=Craquelure;Rarity=Rare"],
  ["33f6c84f653aa24ec8f247735227a589b4939ea53f3b50710769be1ccc41f879","",13497,"2c978278417c248e01e3c2a0b9e328ab864e0bb748f186596b8ff713347750c4","Scene=Encounter;Pigments=Umber;Sky=Gold Ground;Completion=Nearly Done;Giornate=Several;Drawing=Sinopia Line;Condition=Intact;Rarity=Uncommon"],
  ["8c0ab932c489309f4dc7a593a940efa721f93f9e4fcef6fcd2fa78b3af779985","",13573,"47f9dee275927f9681bd257af4e2a23faa8ac4daa9068981995d46662c684657","Scene=Encounter;Pigments=Terra Verde;Sky=Clear Sky;Completion=Advanced;Giornate=Many;Drawing=Spolvero;Condition=Intact;Rarity=Common"],
  ["ba0898c003011625a8692aef284da3f819c56eb7e61bee27f3db9e52559f0dba","",10036,"7c923ef75e1721b1c6ce61bf6bab9bc09e4e9dc841828c34594935641d4ecbe9","Scene=Annunciation;Pigments=Verdaccio;Sky=Clear Sky;Completion=Advanced;Giornate=Few;Drawing=Sinopia Line;Condition=Intact;Rarity=Rare"],
  ["424e11b99459641ed622c20ad371c6c4efc89b099cd853db99411759b5bda660","",8013,"746ad91430001537cf9768b7b6d1da8a370655d577083a1eda9b03df56d5d0e8","Scene=Encounter;Pigments=Unpainted;Sky=Clear Sky;Completion=Pure Sinopia;Giornate=None;Drawing=Spolvero;Condition=Craquelure;Rarity=Rare"],
  ["","",10222,"eaeab2650421e010e81242b8076c7daf6949d0e120c7c70d98a63dc205db4f64","Scene=Annunciation;Pigments=Cinnabar;Sky=Starry Vault;Completion=Fresh Start;Giornate=Many;Drawing=Sinopia Line;Condition=Craquelure;Rarity=Rare"],
  ["çü","",13584,"a87371e5998509d5b66def68af2121bd7f5dd97aefad135f391711a4812902f3","Scene=Gathering;Pigments=Lapis \u0026 Ochre;Sky=Clear Sky;Completion=Half Wall;Giornate=Few;Drawing=Pentimento;Condition=Lacunae;Rarity=Rare"],
  ["abc","",15858,"c687b2bff79dbf36f7ba129414821b9ecd2eacc3279dddbd3e34b5a3b4fc9fb9","Scene=Gathering;Pigments=Terra Verde;Sky=Clear Sky;Completion=Half Wall;Giornate=Many;Drawing=Spolvero;Condition=Intact;Rarity=Common"],
  ["0000000000000000000000000000000000000000000000000000000000000000","",12148,"d1cbc86811082f67b8bcd3f9f7d1d7235410680a967128ccae9958f838220e1c","Scene=Gathering;Pigments=Lapis \u0026 Ochre;Sky=Clear Sky;Completion=Advanced;Giornate=Few;Drawing=Sinopia Line;Condition=Intact;Rarity=Common"],
  ["ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","",7998,"93e09201cbaaa4cfc2f063ab5932aca49bd207416bffdf225e7e4278c690db86","Scene=Encounter;Pigments=Unpainted;Sky=Starry Vault;Completion=Pure Sinopia;Giornate=None;Drawing=Sinopia Line;Condition=Intact;Rarity=Uncommon"],
  ["580fc5a84fe5eaf19502059c3aa994bfa3427bc7a3a6a01af48a62c40641d89b","",19382,"9fed357a3c0a32abbf748a46219253ac146e66d8966800b738926c34e7288aba","Scene=Gathering;Pigments=Rose Madder;Sky=Starry Vault;Completion=Advanced;Giornate=Countless;Drawing=Sinopia Line;Condition=Ruined;Rarity=Rare"],
  ["2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b","{\"palette\":\"Seeded\",\"scene\":\"Seeded\",\"sky\":\"Seeded\",\"stage\":\"Seeded\"}",11898,"628fcfa0c777ddbe3a4b4061c24c4d6cf251ae5ba0ead561c26f8a63dab908e1","Scene=Procession;Pigments=Terra Verde;Sky=Clear Sky;Completion=Half Wall;Giornate=Several;Drawing=Sinopia Line;Condition=Lacunae;Rarity=Common"],
  ["d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058","{\"palette\":\"Verdaccio\",\"scene\":\"Annunciation\",\"sky\":\"Gold Ground\",\"stage\":\"Pure Sinopia\"}",6418,"6a8d7102b5f05692ab332e8c282f7daafdee63b7af7dd43bb406e3a525a17fae","Scene=Annunciation;Pigments=Unpainted;Sky=Gold Ground;Completion=Pure Sinopia;Giornate=None;Drawing=Sinopia Line;Condition=Lacunae;Rarity=Common"],
  ["b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448","{\"palette\":\"Seeded\",\"scene\":\"Landscape\",\"sky\":\"Starry Vault\",\"stage\":\"Finished\"}",5168,"9bfb5e8098a4a24502290bf7066e1dd706da268f52fd48ff59d9f8e3a1bf36db","Scene=Landscape;Pigments=Lapis \u0026 Ochre;Sky=Starry Vault;Completion=Finished;Giornate=Several;Drawing=Covered;Condition=Intact;Rarity=Common"],
  ["d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af","{\"palette\":\"Pompeian\",\"scene\":\"Gathering\",\"sky\":\"Seeded\",\"stage\":\"Nearly Done\"}",12845,"f56bb8a13e89e23a63266ebbe2e1568ab9b3fd2080589c058806ea9227a6d208","Scene=Gathering;Pigments=Pompeian;Sky=Clear Sky;Completion=Nearly Done;Giornate=Several;Drawing=Sinopia Line;Condition=Craquelure;Rarity=Common"],
  ["fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e","{\"palette\":\"Seeded\",\"scene\":\"Lone Figure\",\"sky\":\"Clear Sky\",\"stage\":\"Fresh Start\"}",7147,"5d55078d0dad0543477760efec90a20a21622d7a77765dff1df0ef2a8c64b889","Scene=Lone Figure;Pigments=Cinnabar;Sky=Clear Sky;Completion=Fresh Start;Giornate=Many;Drawing=Sinopia Line;Condition=Intact;Rarity=Common"],
  ["459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266","{\"palette\":\"Umber\",\"scene\":\"Encounter\",\"sky\":\"Seeded\",\"stage\":\"Half Wall\"}",14752,"f0edafcaea4088cb7e7a0d8f31bd16c97aa0fa30e811dff0a42d083641fd251a","Scene=Encounter;Pigments=Umber;Sky=Clear Sky;Completion=Half Wall;Giornate=Few;Drawing=Sinopia Line;Condition=Intact;Rarity=Common"],
  ["2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78","{\"palette\":\"Seeded\",\"scene\":\"Procession\",\"sky\":\"Seeded\",\"stage\":\"Advanced\"}",14136,"1c3476c1441aa04f0d0d77d65b373f22bc25f6449b6705493319f24a69e5586b","Scene=Procession;Pigments=Lapis \u0026 Ochre;Sky=Starry Vault;Completion=Advanced;Giornate=Many;Drawing=Sinopia Line;Condition=Craquelure;Rarity=Common"],
  ["a7e96ba4f303f156d0d7b054d6b3127e8793eb950d472ab2651c8b25b5134957","{\"palette\":\"Seeded\",\"scene\":\"Gathering\",\"sky\":\"Starry Vault\",\"stage\":\"Nearly Done\"}",19997,"b616afef683fec7ee1cac2a03a34fa79564422fe3b9c51d94a32ea8cfcac6acd","Scene=Gathering;Pigments=Pompeian;Sky=Starry Vault;Completion=Nearly Done;Giornate=Countless;Drawing=Sinopia Line;Condition=Ruined;Rarity=Uncommon"],
];

/** The engine fingerprint (sha256 of the sample render). */
const FINGERPRINT = "d4e4e9e530cc25a7ecaba21bc44444cd7958b112d6981a7b094883257321f3b1";
/** Manifest.MaxSVGBytes of the Gno engine. */
const MAX_SVG_BYTES = 28672;

const traitLine = (ts: { trait_type: string; value: string }[]) => ts.map((t) => `${t.trait_type}=${t.value}`).join(";");
const sampleSeed = (i: number) => sha256Hex(`art|sample|v1|${i}`);

describe("giornatev2 TypeScript twin", () => {
  it.each(GOLDEN)("matches the Gno engine byte for byte: %j %j", async (seed, params, len, hash, traits) => {
    const out = render(seed, params);
    expect(traitLine(out.traits)).toBe(traits);
    expect(new TextEncoder().encode(out.svg).length).toBe(len);
    expect(await sha256Hex(out.svg)).toBe(hash);
  });

  it("pins the fingerprint on the sample seed", async () => {
    expect(GOLDEN[0]![0]).toBe(await sha256Hex("art|engine-sample|v1"));
    expect(await sha256Hex(giornatev2Svg(GOLDEN[0]![0]))).toBe(FINGERPRINT);
  });

  it("emits the manifest trait types in order, at most 8", () => {
    expect(giornatev2Traits(GOLDEN[0]![0]).map((t) => t.trait_type)).toEqual([...GIORNATEV2_TRAIT_TYPES]);
    expect(GIORNATEV2_TRAIT_TYPES.length).toBeLessThanOrEqual(8);
  });

  it("Studio's default form encodes to params that render exactly like \"\"", () => {
    const schema = parseParamsSchema(GIORNATEV2_PARAMS_SCHEMA);
    expect(schema.ignored).toEqual([]);
    expect(schema.props.map(([k]) => k)).toEqual(["palette", "scene", "sky", "stage"]);
    const params = encodeParams(schema, defaults(schema));
    expect(params).toBe('{"palette":"Seeded","scene":"Seeded","sky":"Seeded","stage":"Seeded"}');
    expect(validateGiornatev2Params(params)).toBe(true);
    const seed = GOLDEN[1]![0];
    expect(giornatev2Svg(seed, params)).toBe(giornatev2Svg(seed));
  });

  it("accepts every schema value and rejects anything but canonical JSON", () => {
    const schema = parseParamsSchema(GIORNATEV2_PARAMS_SCHEMA);
    for (const [key, prop] of schema.props) {
      const values = prop.type === "string" ? prop.enum : [];
      for (const v of values) {
        expect(validateGiornatev2Params(encodeParams(schema, { ...defaults(schema), [key]: v }))).toBe(true);
      }
    }
    expect(validateGiornatev2Params("")).toBe(true);
    for (const bad of ["{}", " ", '{"palette":"Seeded"}', '{"palette":"seeded","scene":"Seeded","sky":"Seeded","stage":"Seeded"}',
      '{"scene":"Seeded","palette":"Seeded","sky":"Seeded","stage":"Seeded"}', '{"palette":"Unpainted","scene":"Seeded","sky":"Seeded","stage":"Seeded"}',
      '{"palette":"Seeded","scene":"Seeded","sky":"Seeded","stage":"Covered"}', '{"palette":"Seeded","scene":"Seeded","sky":"Seeded","stage":"Seeded"} ']) {
      expect(validateGiornatev2Params(bad)).toBe(false);
    }
    expect(() => giornatev2Svg(GOLDEN[1]![0], "{}")).toThrow();
  });

  it("passes the p/safe/v2 allowlist on 1,200 seeds and stays under MaxSVGBytes", async () => {
    let max = 0;
    const sets = ["", '{"palette":"Seeded","scene":"Gathering","sky":"Starry Vault","stage":"Nearly Done"}',
      '{"palette":"Verdaccio","scene":"Annunciation","sky":"Gold Ground","stage":"Pure Sinopia"}',
      '{"palette":"Seeded","scene":"Landscape","sky":"Clear Sky","stage":"Finished"}'];
    for (let i = 0; i < 1200; i++) {
      const params = i < 900 ? "" : sets[i % sets.length]!;
      const svg = giornatev2Svg(await sampleSeed(i), params);
      const problem = svgProblem(svg, MAX_SVG_BYTES);
      expect(problem, `seed ${i} ${params}`).toBeNull();
      max = Math.max(max, new TextEncoder().encode(svg).length);
    }
    expect(max).toBeLessThanOrEqual(MAX_SVG_BYTES);
  }, 120_000); // heavy: full-suite runs share the CPU

  it("fixed traits never move the seed's other traits", async () => {
    const ps = '{"palette":"Verdaccio","scene":"Annunciation","sky":"Gold Ground","stage":"Half Wall"}';
    for (let i = 0; i < 40; i++) {
      const seed = await sampleSeed(i);
      const free = giornatev2TraitSet(seed);
      const fixed = giornatev2TraitSet(seed, ps);
      expect([fixed.Pigments, fixed.Scene, fixed.Sky, fixed.Completion]).toEqual(["Verdaccio", "Annunciation", "Gold Ground", "Half Wall"]);
      expect(fixed.Condition).toBe(free.Condition);
      // Giornate/Drawing read "None"/"Covered" when the seed's own stage hides them
      if (free.Completion !== "Pure Sinopia" && free.Completion !== "Finished") {
        expect([fixed.Giornate, fixed.Drawing]).toEqual([free.Giornate, free.Drawing]);
      }
    }
  });
});
