import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/chain/provenance";
import { parseParamsSchema } from "./paramsSchema";
import { CANTIERE_PARAMS_SCHEMA, CANTIERE_TRAIT_TYPES, cantiereTraitString, render, validateCantiereParams } from "./cantiere";

/**
 * Golden vectors asserted by the Gno engine's own test
 * (realms/p/art/cantiere/v1/cantiere_test.gno, TestGoldenVectors, passing on
 * gno v1.7.0): seed | params | TraitString | len(SVG) | sha256(SVG).
 */
const GOLDEN: [string, string, string, number, string][] = [
  ["abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "Plan=Hill Town;Material=Basalt;Light=Evening;Scaffold=Heavy;Openings=Loggias;Garden=Cypresses;Water=None;Storeys=6;Rarity=Rare", 5667, "69902dba328df77cea56dc6635c1489f61bf386f108a6600df0eb8a0e08f8d76"],
  ["", "", "Plan=Ziggurat;Material=Painted Plaster;Light=Evening;Scaffold=None;Openings=Windows;Garden=None;Water=None;Storeys=5;Rarity=Common", 7621, "580240bae24a08b9636fa7c9fd1ad00c0af429d313758c416ee9471e16bd9a45"],
  ["çü", "", "Plan=Hill Town;Material=Travertine;Light=Morning;Scaffold=None;Openings=Windows;Garden=Roof Gardens;Water=Canal;Storeys=6;Rarity=Uncommon", 5318, "77638f79ffb8d7e32e4d28631cabb4aa8f9b8a186caff3800a6b7dfb0449ad15"],
  ["gen1:1", "", "Plan=Hill Town;Material=Brick;Light=Evening;Scaffold=None;Openings=Blind;Garden=Cypresses;Water=Pool;Storeys=6;Rarity=Uncommon", 4359, "aeacb3a573663b6eba5f54cf3ca86cf9ea8ab36b4e4739115d5404cd773c11aa"],
  ["ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff", "", "Plan=Terraces;Material=Painted Plaster;Light=Evening;Scaffold=None;Openings=Loggias;Garden=None;Water=None;Storeys=7;Rarity=Uncommon", 8510, "854ef84298f730c01ff8bef001a9c71c5e99cc94f05653f4ccc1f7a0f25b3e0f"],
  ["0000000000000000000000000000000000000000000000000000000000000000", "", "Plan=Hill Town;Material=Brick;Light=Morning;Scaffold=Some;Openings=Windows;Garden=None;Water=None;Storeys=6;Rarity=Common", 4310, "e47f6311d841c794f63e987c32cf227ab8ac89c734ec744e4eb21696391bff7e"],
  ["b93ae3f1389fb8f96312d3eee4e420a878335cc2ec0aef293efa9b5faf07654e", "", "Plan=Terraces;Material=Painted Plaster;Light=Night;Scaffold=Heavy;Openings=Windows;Garden=None;Water=None;Storeys=8;Rarity=Legendary", 15448, "742c49553332b1672f28e2d3aa211f6c348c0705de4ed2061edd29257615133e"],
  ["b95b61db082596c271ec4ac610f527d85856ca0ff462b1284a86228d914ba646", "{\"light\":\"Night\",\"material\":\"Painted Plaster\",\"plan\":\"Terraces\",\"scaffold\":true}", "Plan=Terraces;Material=Painted Plaster;Light=Night;Scaffold=Heavy;Openings=Windows;Garden=Cypresses;Water=None;Storeys=6;Rarity=Legendary", 15174, "04d33c11649caaa02263bf4f2891b16b60c7de7701f438ccd00d79e461d7b6ce"],
  ["b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "Plan=Towers;Material=Basalt;Light=Noon;Scaffold=None;Openings=Blind;Garden=None;Water=None;Storeys=9;Rarity=Rare", 3984, "f4a1037474de2f12dcd7c3009f086e62a15910c80f179adc82fea05cf2ed65db"],
  ["2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "Plan=Hill Town;Material=Tufa;Light=Morning;Scaffold=None;Openings=Windows;Garden=None;Water=Canal;Storeys=7;Rarity=Common", 4225, "c1f9c391be4b9032f61795e166f88eb65014a3fe0298c9d3817ecd14bbdfdd90"],
  ["d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "Plan=Towers;Material=Painted Plaster;Light=Night;Scaffold=Heavy;Openings=Loggias;Garden=None;Water=Canal;Storeys=10;Rarity=Mythic", 10756, "71df46536a631c677b5c96ddc7163a22ddafd6efca4a370b92d593c166b56ed8"],
  ["b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "Plan=Hill Town;Material=Concrete;Light=Morning;Scaffold=None;Openings=Windows;Garden=None;Water=None;Storeys=6;Rarity=Common", 3957, "ef76ab484f4101765b5b163891396aa6afc9c624c626b3be9631960ce2752b37"],
  ["d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "Plan=Terraces;Material=Travertine;Light=Morning;Scaffold=Some;Openings=Windows;Garden=Cypresses;Water=None;Storeys=7;Rarity=Common", 5064, "a8b5a15ca21559f237b18d8ca85cce12f49457205985e87fc2bdc53ae6b860ee"],
  ["fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "Plan=Ziggurat;Material=Concrete;Light=Evening;Scaffold=Some;Openings=Loggias;Garden=None;Water=None;Storeys=5;Rarity=Uncommon", 4060, "fd8c4f10f89b3fd302daa2a96189226583385056f771d0117420f07a4ca422bb"],
  ["459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "Plan=Ziggurat;Material=Tufa;Light=Morning;Scaffold=None;Openings=Windows;Garden=None;Water=None;Storeys=8;Rarity=Common", 5334, "4d70831fed64afd0242bcc1b812f67b427299b3907b567e22abf8522530ec63a"],
  ["2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "Plan=Hill Town;Material=Painted Plaster;Light=Evening;Scaffold=None;Openings=Loggias;Garden=None;Water=Pool;Storeys=6;Rarity=Uncommon", 6388, "6aa7729521f3b75c4210b3b7dc1ccd7da23e5138b173d9823b1eff707420b74c"],
  ["0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", "Plan=Hill Town;Material=Basalt;Light=Noon;Scaffold=Some;Openings=Windows;Garden=Cypresses;Water=None;Storeys=8;Rarity=Uncommon", 4553, "795fa4126535752b2ccfa7f9483729955a888ed3cff3391cb7a0984e40ae7a9a"],
  ["a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", "Plan=Courtyard;Material=Travertine;Light=Night;Scaffold=Heavy;Openings=Windows;Garden=Cypresses;Water=Pool;Storeys=8;Rarity=Legendary", 8412, "3bef45e8706164909635f429cd7eeb5df4ab457a90c3ae80d3df535aab4c1708"],
  ["b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "{\"light\":\"Any\",\"material\":\"Any\",\"plan\":\"Any\",\"scaffold\":true}", "Plan=Hill Town;Material=Concrete;Light=Morning;Scaffold=None;Openings=Windows;Garden=None;Water=None;Storeys=6;Rarity=Common", 3957, "ef76ab484f4101765b5b163891396aa6afc9c624c626b3be9631960ce2752b37"],
  ["b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "{\"light\":\"Night\",\"material\":\"Painted Plaster\",\"plan\":\"Towers\",\"scaffold\":true}", "Plan=Towers;Material=Painted Plaster;Light=Night;Scaffold=None;Openings=Windows;Garden=None;Water=None;Storeys=8;Rarity=Rare", 9424, "14ae9dada84d4c837543e7046b188e25d35002521886d0772f86b514ca8cbaf5"],
  ["b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "{\"light\":\"Any\",\"material\":\"Basalt\",\"plan\":\"Ruin\",\"scaffold\":false}", "Plan=Ruin;Material=Basalt;Light=Morning;Scaffold=None;Openings=Windows;Garden=None;Water=None;Storeys=4;Rarity=Rare", 4051, "47c017d3e0c864f6e83f2bede9625bcfcc7566c1de8e89a509280bad82d36700"],
  ["b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "{\"light\":\"Noon\",\"material\":\"Any\",\"plan\":\"Courtyard\",\"scaffold\":true}", "Plan=Courtyard;Material=Concrete;Light=Noon;Scaffold=None;Openings=Windows;Garden=None;Water=Pool;Storeys=6;Rarity=Uncommon", 4763, "100379f2e3977d0ea9b76879b246dd4378989305cb1ece82c22406326b3eae7f"],
  ["b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "{\"light\":\"Morning\",\"material\":\"Travertine\",\"plan\":\"Hill Town\",\"scaffold\":false}", "Plan=Hill Town;Material=Travertine;Light=Morning;Scaffold=None;Openings=Windows;Garden=None;Water=None;Storeys=6;Rarity=Common", 3957, "4b6f3073692eb16c558a0fa2c93fa8e921680cbdd6f76ba222271d04927e1c6a"],
  ["2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "{\"light\":\"Night\",\"material\":\"Brick\",\"plan\":\"Ziggurat\",\"scaffold\":true}", "Plan=Ziggurat;Material=Brick;Light=Night;Scaffold=None;Openings=Loggias;Garden=None;Water=Pool;Storeys=6;Rarity=Rare", 6052, "f0cdecd88d9d03a32e504d9df97076c963e48f9a9ad3036c9815855f08d23774"],
  ["0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "{\"light\":\"Evening\",\"material\":\"Concrete\",\"plan\":\"Terraces\",\"scaffold\":true}", "Plan=Terraces;Material=Concrete;Light=Evening;Scaffold=Some;Openings=Windows;Garden=Cypresses;Water=None;Storeys=8;Rarity=Uncommon", 5025, "0a7e23f70278bcc4bf818469ba027315f046e001989bee6bc890ca8effe3c55a"],
];

describe("cantiere TypeScript port", () => {
  it.each(GOLDEN)("matches the Gno engine byte for byte: %j %j", async (seed, params, traits, len, hash) => {
    expect(cantiereTraitString(seed, params)).toBe(traits);
    const { svg } = render(seed, params);
    expect(new TextEncoder().encode(svg).length).toBe(len);
    expect(await sha256Hex(svg)).toBe(hash);
  });

  it("validates params like the Gno engine", () => {
    expect(validateCantiereParams("")).toBe(true);
    expect(validateCantiereParams(`{"light":"Night","material":"Painted Plaster","plan":"Hill Town","scaffold":false}`)).toBe(true);
    for (const bad of ["{}", "x", `{"light":"Any","material":"Any","plan":"Any"}`, `{"light":"Dusk","material":"Any","plan":"Any","scaffold":true}`,
      `{"light":"Any","material":"Any","plan":"Any","scaffold":true} `, `{"material":"Any","light":"Any","plan":"Any","scaffold":true}`]) {
      expect(validateCantiereParams(bad)).toBe(false);
    }
  });

  it("exposes a Studio-compatible schema whose defaults encode to a valid params string", () => {
    const schema = parseParamsSchema(CANTIERE_PARAMS_SCHEMA);
    expect(schema.ignored).toEqual([]);
    expect(schema.props.map(([k]) => k)).toEqual(["light", "material", "plan", "scaffold"]);
    const canonical = JSON.stringify({ light: "Any", material: "Any", plan: "Any", scaffold: true });
    expect(validateCantiereParams(canonical)).toBe(true);
    expect(render(GOLDEN[0]![0], canonical).svg).toBe(render(GOLDEN[0]![0], "").svg);
    expect(Object.keys(render(GOLDEN[0]![0]).traits).filter((k) => k !== "Score")).toEqual([...CANTIERE_TRAIT_TYPES]);
  });
});
