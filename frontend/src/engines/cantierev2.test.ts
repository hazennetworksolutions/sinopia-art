import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/chain/provenance";
import { svgProblem } from "@/chain/assertSvg";
import { parseParamsSchema, defaults, encodeParams } from "./paramsSchema";
import {
  CANTIEREV2_DEFAULT_PARAMS,
  CANTIEREV2_MAX_SVG_BYTES,
  CANTIEREV2_PARAMS_SCHEMA,
  CANTIEREV2_TRAIT_TYPES,
  cantiereV2Svg,
  cantiereV2TraitList,
  cantiereV2TraitString,
  cantiereV2Traits,
  render,
  tavNumber,
  validateCantiereV2Params,
} from "./cantierev2";

/**
 * Golden vectors asserted by the Gno engine's own test
 * (realms/p/art/cantiere/v2/cantiere_test.gno, TestGoldenVectors):
 * name | seed | params | TokenID | TraitString | len(SVG) | sha256(SVG).
 * GOLDEN[0] is the engine fingerprint (SampleInput, TokenID "0").
 */
const GOLDEN: [string, string, string, string, string, number, string][] = [
  ["SampleInput", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "0", "Plan=Hill Town;Material=Basalt;Light=Noon;Scaffolding=Heavy;Landmark=Tower;Event=Festival;Tallest=7 storeys;Rarity=Rare", 16490, "4f16ecd23307b6f08a518d36adf908cb7d7999d1cb4d62c5cc68ce9b4d4a2c1c"],
  ["SampleInput canonical defaults", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "{\"plan\":\"Seeded\",\"material\":\"Seeded\",\"light\":\"Seeded\"}", "0", "Plan=Hill Town;Material=Basalt;Light=Noon;Scaffolding=Heavy;Landmark=Tower;Event=Festival;Tallest=7 storeys;Rarity=Rare", 16490, "4f16ecd23307b6f08a518d36adf908cb7d7999d1cb4d62c5cc68ce9b4d4a2c1c"],
  ["SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "1", "Plan=Coast;Material=Basalt;Light=Evening;Scaffolding=None;Landmark=Twin Towers;Event=None;Tallest=6 storeys;Rarity=Rare", 14276, "79988d3af1f431e244ef8e4bf9dd443c7e027f77f3a76c19489a7eb9b880d299"],
  ["SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "2", "Plan=Hill Town;Material=Tufa;Light=Morning;Scaffolding=Some;Landmark=Dome;Event=None;Tallest=7 storeys;Rarity=Common", 16746, "9f0e7b2284e221bc0aa94f8d3587b1aeb5e1a32cc608dc12da18b30759285042"],
  ["SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "3", "Plan=Citadel;Material=Painted Plaster;Light=Night;Scaffolding=Heavy;Landmark=Dome;Event=None;Tallest=4 storeys;Rarity=Legendary", 20781, "981470d694112b63bc3a165a5e6ec367a6819a8266cda0efe5603780d5398515"],
  ["SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "4", "Plan=Hill Town;Material=Whitewash;Light=Morning;Scaffolding=None;Landmark=Bell Tower;Event=None;Tallest=7 storeys;Rarity=Common", 15342, "0c5033c2dd4a3311416d3164a7f12c02315c575579fcee8263eec6d609a4053b"],
  ["SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "5", "Plan=Coast;Material=Travertine;Light=Morning;Scaffolding=Some;Landmark=Bell Tower;Event=Festival;Tallest=6 storeys;Rarity=Uncommon", 15515, "8d24f1a88936fc3c49828b2dfc3855e7e5454f01552e3228db2441383ad462f6"],
  ["SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "6", "Plan=Terraces;Material=Whitewash;Light=Noon;Scaffolding=Some;Landmark=Dome;Event=None;Tallest=7 storeys;Rarity=Common", 16493, "0ef26ef750a907a509d7ea6b46ee421722f6b5a93193bda5a0481e2093ccdd4b"],
  ["SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "7", "Plan=Terraces;Material=Tufa;Light=Morning;Scaffolding=Some;Landmark=Bell Tower;Event=None;Tallest=6 storeys;Rarity=Common", 16334, "6aec7d3bd98e10f28d4f79ad886c710f874d8e4223d2ab9ae403655ff79c0100"],
  ["SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "8", "Plan=Hill Town;Material=Painted Plaster;Light=Noon;Scaffolding=None;Landmark=Tower;Event=None;Tallest=6 storeys;Rarity=Common", 19504, "de467df986b34bf3ccce1fa002ec184319a842e3668917f70f0b1f409ec9e23c"],
  ["SampleSeed(8)", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", "9", "Plan=Hill Town;Material=Basalt;Light=Evening;Scaffolding=Heavy;Landmark=Bell Tower;Event=Fog;Tallest=5 storeys;Rarity=Rare", 15133, "90873bd7e9713c6d3dc0942bc9c9e373b76bd17eb61ab495ba1e4eef60b6530a"],
  ["SampleSeed(9)", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", "10", "Plan=Terraces;Material=Travertine;Light=Night;Scaffolding=Heavy;Landmark=Dome;Event=Fog;Tallest=7 storeys;Rarity=Rare", 17162, "3b244ab69897f7b53ad98f3136c6fad07701072d0fd6873fae891ca2b7af0126"],
  ["SampleSeed(10)", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", "11", "Plan=Hill Town;Material=Tufa;Light=Evening;Scaffolding=Some;Landmark=Tower;Event=None;Tallest=5 storeys;Rarity=Common", 16022, "bddce99a6b966ac5de69bc58c25ce63166ceeaa43fea2405f271be22abff6cc8"],
  ["SampleSeed(11)", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", "12", "Plan=Terraces;Material=Whitewash;Light=Noon;Scaffolding=None;Landmark=Dome;Event=Birds;Tallest=7 storeys;Rarity=Uncommon", 16150, "660f3fa0dd1791956c67502b2e64e874c75c4e3b18b2655138b29a5247e759ab"],
  ["SampleSeed(12)", "0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "", "13", "Plan=Coast;Material=Painted Plaster;Light=Morning;Scaffolding=Some;Landmark=Dome;Event=None;Tallest=4 storeys;Rarity=Common", 17446, "d6af3fe3a2326e10fc785455f1a413db1cbf2da30ff5af64bae2004a4d76b501"],
  ["SampleSeed(13)", "32eee930a11b6411215ec69958c8a7a6ef13c645641c9f2d347ac98886b3c56c", "", "14", "Plan=Hill Town;Material=Travertine;Light=Evening;Scaffolding=Some;Landmark=Twin Towers;Event=None;Tallest=6 storeys;Rarity=Uncommon", 17803, "33030708c15a1405be1510eb901ec9d6db202021dbf1cca6592a24dec12e5255"],
  ["SampleSeed(14)", "1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed", "", "15", "Plan=Hill Town;Material=Whitewash;Light=Noon;Scaffolding=Heavy;Landmark=Bell Tower;Event=None;Tallest=6 storeys;Rarity=Common", 15883, "053a29a142d936a488fd7d8480bd3aefefc9632937589ff3434989030cdc4103"],
  ["SampleSeed(15)", "1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "", "16", "Plan=Terraces;Material=Brick;Light=Night;Scaffolding=None;Landmark=Dome;Event=None;Tallest=4 storeys;Rarity=Uncommon", 16030, "1bf0c0ae9e486bb77fa24feadb6e3776dcfe87c98f9fdbff21db6e465db2a86a"],
  ["SampleSeed(6269) largest, Hill Town", "9ae37b24fdefb7ee7aae24b90fe75e057ed46538cc283e347a09a8b39073b08d", "", "10000", "Plan=Hill Town;Material=Painted Plaster;Light=Evening;Scaffolding=Heavy;Landmark=Tower;Event=Festival;Tallest=6 storeys;Rarity=Uncommon", 22131, "7a7cda5f47a9fa47743c85716267eaac5a08f7dc99d5d112955f9c9e481cd8d1"],
  ["SampleSeed(2657) largest Coast", "273663e98819d1e61e03c87855adeee3672bba5618fa66d9e769cea64cc14ec6", "", "2657", "Plan=Coast;Material=Painted Plaster;Light=Night;Scaffolding=Some;Landmark=Tower;Event=Festival;Tallest=4 storeys;Rarity=Rare", 20578, "727406596590430e39c88d79c7e2d8279d5824313e32dc878dff3e90aef9ef9c"],
  ["SampleSeed(681) largest Citadel", "7a6d5a473e88b26d144c6bca3c27f31264ef2fe0d4ec617781a7d4828f14038c", "", "681", "Plan=Citadel;Material=Painted Plaster;Light=Night;Scaffolding=Some;Landmark=Bell Tower;Event=Festival;Tallest=6 storeys;Rarity=Legendary", 21532, "b58e9e30cefb5c97b29553551945c87c9760e6d45c3dbaf0ce7e196d25bf7c1e"],
  ["SampleSeed(9715) largest Terraces", "2c418917e0326778e46e767601b1da41268ecd64c1f91b5c633c73cc62fa182e", "", "9715", "Plan=Terraces;Material=Painted Plaster;Light=Night;Scaffolding=Heavy;Landmark=Twin Towers;Event=Birds;Tallest=7 storeys;Rarity=Legendary", 21873, "abfbc218b054e3aa29fae4975d4973d5e71708c3866800b6ca388652401f637b"],
  ["SampleSeed(8759) largest Ruin", "eaf77f38fadd960f28a23c842d21c633aaf1f85cccf3a7ea3ae767b1ca5ef57a", "", "8759", "Plan=Ruin;Material=Painted Plaster;Light=Evening;Scaffolding=Some;Landmark=Twin Towers;Event=Birds;Tallest=6 storeys;Rarity=Legendary", 19835, "6851029583ddac170d9c39f93445fa80c817e0be9b22a791bd435d0e24ec285b"],
  ["SampleSeed(5364) largest Courtyard", "b42795e17cbc71374260fa917750d7d841435328cdb7fa483a637e2e91584535", "", "5364", "Plan=Courtyard;Material=Painted Plaster;Light=Night;Scaffolding=Some;Landmark=Dome;Event=Crane;Tallest=5 storeys;Rarity=Rare", 21344, "5c7a073febc697489cc42003344ebc574dfcc2889ac920c85f9392071770281a"],
  ["SampleSeed(356) largest with params", "7d7a6f01751dd64c702f739b8776912ffe9525b3ce0956c918bfaa8020559f14", "{\"plan\":\"Terraces\",\"material\":\"Painted Plaster\",\"light\":\"Night\"}", "10000", "Plan=Terraces;Material=Painted Plaster;Light=Night;Scaffolding=Heavy;Landmark=Twin Towers;Event=Crane;Tallest=7 storeys;Rarity=Legendary", 22345, "46432b467cec0303c3c0af4902ac6975d512f5dac66875596e9c8c5560abd134"],
  ["SampleSeed(24) Crane", "9e5d67e3fc44c83823d02b847361689b0b149aa71ba405af82224ed6405e5e3a", "", "24", "Plan=Citadel;Material=Travertine;Light=Evening;Scaffolding=Some;Landmark=Dome and Bell Tower;Event=Crane;Tallest=5 storeys;Rarity=Legendary", 18714, "3cb77ed60cb6600f3bd9fc9ed8e0feeee4ea5c78839b3f8b5bd9c3b9c7c6b0fa"],
  ["SampleSeed(26) Festival at night", "ef9201ac7e6c6cef8d9e510289b1ca1ce61e7b5a98221204a1b12ec44184aebb", "", "26", "Plan=Coast;Material=Tufa;Light=Night;Scaffolding=Some;Landmark=Dome and Bell Tower;Event=Festival;Tallest=7 storeys;Rarity=Legendary", 15613, "a59f2352944ed894a1411489ac53e0a21e37e2ed4c65712df094842becb63fc5"],
  ["SampleSeed(104) Ruin at night", "04da7a376ce82a2bba3e9ea112ed17e26f1d38317387bee0519babdbd107ecc7", "", "104", "Plan=Ruin;Material=Brick;Light=Night;Scaffolding=Heavy;Landmark=Dome;Event=None;Tallest=6 storeys;Rarity=Legendary", 14092, "5b0201db403328cbae1030689297d9461217364826aa8ca9acb2a30ea1f4c8ed"],
  ["SampleSeed(50) Twin Towers citadel", "3b509b3433f058c714d5256b609fa1cdb248813b5c1689fcfdfae5347bd84952", "", "50", "Plan=Citadel;Material=Painted Plaster;Light=Night;Scaffolding=Some;Landmark=Twin Towers;Event=None;Tallest=5 storeys;Rarity=Legendary", 20233, "a6bdf1f74ceb44577e1a43c142619d2734e21ff216ea520d5148cff3bdb9d77b"],
  ["SampleSeed(33) Mythic", "43c853eed0161359b470880cb6440fecc583c3913bc7a8aade1f2eadfade9406", "", "33", "Plan=Citadel;Material=Painted Plaster;Light=Night;Scaffolding=Heavy;Landmark=Tower;Event=Fog;Tallest=7 storeys;Rarity=Mythic", 20426, "10711dfa4f5f064d33570039dfbde152db8fe54ba6e2b19f5a74cd906cbf83f8"],
  ["SampleSeed(21) Birds on the coast", "639779c3d3beae79b82e8a54be865421db0944cc773788a52c1b409fbc7d7d32", "", "21", "Plan=Coast;Material=Travertine;Light=Evening;Scaffolding=Some;Landmark=Dome;Event=Birds;Tallest=7 storeys;Rarity=Uncommon", 15556, "430d3f2636a21c1d9c5423a922bccd295e71e9aa1a44415ed52b59b02539177e"],
  ["SampleSeed(186) Fog, dome and bell tower", "ba1c2e46d2d7bacb6a6281e4b50331c8370af02da2aee496ae967b5a1b7f57be", "", "186", "Plan=Hill Town;Material=Whitewash;Light=Noon;Scaffolding=None;Landmark=Dome and Bell Tower;Event=Fog;Tallest=7 storeys;Rarity=Uncommon", 16098, "14abdc77549ef2de51a8fa583e99b934836000fd3f6c28759876ccdd67bdf96c"],
  ["SampleSeed(342) 3 storeys", "db04218fa7c0b518f7faaa55c733a5150afa27d738d5a54a2840008f66eb9a6c", "", "342", "Plan=Ruin;Material=Whitewash;Light=Evening;Scaffolding=Some;Landmark=Tower;Event=Festival;Tallest=3 storeys;Rarity=Rare", 14618, "a033e0dbce2003fd826dbff5c3d9380a515f912e6f05316a1a7020f138f347b0"],
  ["empty seed", "", "", "1", "Plan=Terraces;Material=Painted Plaster;Light=Noon;Scaffolding=None;Landmark=Dome;Event=None;Tallest=7 storeys;Rarity=Common", 19758, "c5328f3c4e7eab98b96e7afffa8b4a06a07fa6b766bf77b05bbd390651771fb7"],
  ["non-hex seed", "çü|cantiere", "", "2", "Plan=Terraces;Material=Brick;Light=Evening;Scaffolding=Some;Landmark=Tower;Event=Birds;Tallest=7 storeys;Rarity=Uncommon", 16358, "34a49470b95b7d07640699cb25e224dec82a9cfb5c3135a491a2c169d9d318a5"],
  ["tokenID 99999", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "99999", "Plan=Hill Town;Material=Whitewash;Light=Morning;Scaffolding=None;Landmark=Bell Tower;Event=None;Tallest=7 storeys;Rarity=Common", 15350, "741cbb707345af8b401c9d4540b25c27c094369f69d71eb82920a3ae13a7c815"],
  ["tokenID 100000 wraps to 0", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "100000", "Plan=Hill Town;Material=Whitewash;Light=Morning;Scaffolding=None;Landmark=Bell Tower;Event=None;Tallest=7 storeys;Rarity=Common", 15340, "a5a82fd7210e2b11b1d87f10c7343a7a9c7cde4bf1f8d1e176d0aec181419f67"],
  ["tokenID not a number", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "c/7", "Plan=Hill Town;Material=Whitewash;Light=Morning;Scaffolding=None;Landmark=Bell Tower;Event=None;Tallest=7 storeys;Rarity=Common", 15340, "a5a82fd7210e2b11b1d87f10c7343a7a9c7cde4bf1f8d1e176d0aec181419f67"],
  ["tokenID empty", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "", "Plan=Hill Town;Material=Whitewash;Light=Morning;Scaffolding=None;Landmark=Bell Tower;Event=None;Tallest=7 storeys;Rarity=Common", 15340, "a5a82fd7210e2b11b1d87f10c7343a7a9c7cde4bf1f8d1e176d0aec181419f67"],
  ["tokenID leading zeros", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "0042", "Plan=Hill Town;Material=Whitewash;Light=Morning;Scaffolding=None;Landmark=Bell Tower;Event=None;Tallest=7 storeys;Rarity=Common", 15344, "2dbaafd3d58c6e3c95dfedb22f7c31b399cd3bd40c14b3ef90885be59687619f"],
  ["params {\"plan\":\"Coast\",\"material\":\"Basalt\",\"light\":\"Night\"}", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "{\"plan\":\"Coast\",\"material\":\"Basalt\",\"light\":\"Night\"}", "5", "Plan=Coast;Material=Basalt;Light=Night;Scaffolding=Some;Landmark=Dome;Event=None;Tallest=7 storeys;Rarity=Common", 15141, "53321e517153aafe0a62eb803aaecf3f82e38be3724a595f1ee6704e79ab762e"],
  ["params {\"plan\":\"Citadel\",\"material\":\"Seeded\",\"light\":\"Seeded\"}", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "{\"plan\":\"Citadel\",\"material\":\"Seeded\",\"light\":\"Seeded\"}", "6", "Plan=Citadel;Material=Tufa;Light=Morning;Scaffolding=Some;Landmark=Bell Tower;Event=None;Tallest=6 storeys;Rarity=Common", 17653, "9c650d5d38e5a70633b556a77521968bd01f06736cde73f169cc12b0065ec50f"],
  ["params {\"plan\":\"Seeded\",\"material\":\"Whitewash\",\"light\":\"Seeded\"}", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "{\"plan\":\"Seeded\",\"material\":\"Whitewash\",\"light\":\"Seeded\"}", "7", "Plan=Hill Town;Material=Whitewash;Light=Noon;Scaffolding=None;Landmark=Tower;Event=None;Tallest=6 storeys;Rarity=Common", 15805, "a1c764040708af4e4f95276b228d99c4900c4010b27b462d34934cc73e3025b9"],
  ["params {\"plan\":\"Ruin\",\"material\":\"Brick\",\"light\":\"Evening\"}", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "{\"plan\":\"Ruin\",\"material\":\"Brick\",\"light\":\"Evening\"}", "8", "Plan=Ruin;Material=Brick;Light=Evening;Scaffolding=Heavy;Landmark=Bell Tower;Event=Fog;Tallest=4 storeys;Rarity=Uncommon", 13947, "c73d87f9f6ddcdd1e99d7730972e9111707a3aa605036dc0a03006ca378d4148"],
  ["params {\"plan\":\"Courtyard\",\"material\":\"Travertine\",\"light\":\"Morning\"}", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "{\"plan\":\"Courtyard\",\"material\":\"Travertine\",\"light\":\"Morning\"}", "9", "Plan=Courtyard;Material=Travertine;Light=Morning;Scaffolding=Heavy;Landmark=Dome;Event=Fog;Tallest=7 storeys;Rarity=Uncommon", 16682, "2c3335a3072e21ad919797d13b3f3feda6f6f21d717b033c1ecc0537470f74a6"],
  ["params {\"plan\":\"Hill Town\",\"material\":\"Painted Plaster\",\"light\":\"Noon\"}", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "{\"plan\":\"Hill Town\",\"material\":\"Painted Plaster\",\"light\":\"Noon\"}", "10", "Plan=Hill Town;Material=Painted Plaster;Light=Noon;Scaffolding=Some;Landmark=Tower;Event=None;Tallest=5 storeys;Rarity=Common", 20097, "9b569ee0e67aded6d80ab5ce788d723808c9b11812e87ec3b243b27033dc583f"],
];

const byteLength = (s: string) => new TextEncoder().encode(s).length;

describe("cantiere v2 TypeScript port", () => {
  it.each(GOLDEN)("matches the Gno engine byte for byte: %s", async (_name, seed, params, tid, traits, len, hash) => {
    expect(validateCantiereV2Params(params)).toBe(true);
    expect(cantiereV2TraitString(seed, params)).toBe(traits);
    const svg = cantiereV2Svg(seed, params, tid);
    expect(byteLength(svg)).toBe(len);
    expect(await sha256Hex(svg)).toBe(hash);
  });

  it("uses the platform's sample seeds", async () => {
    expect(await sha256Hex("art|engine-sample|v1")).toBe(GOLDEN[0]![1]);
    for (let i = 0; i < 16; i++) expect(await sha256Hex(`art|sample|v1|${i}`)).toBe(GOLDEN[2 + i]![1]);
  });

  it("render() returns the svg and the traits in manifest order", () => {
    const { svg, traits } = render(GOLDEN[0]![1], "", "0");
    expect(svg).toBe(cantiereV2Svg(GOLDEN[0]![1]));
    expect(traits.map((t) => t.trait_type)).toEqual([...CANTIEREV2_TRAIT_TYPES]);
    for (const t of cantiereV2TraitList(GOLDEN[0]![1])) expect(byteLength(t.value)).toBeLessThanOrEqual(64);
  });

  it("writes the token number only into the title block", () => {
    const seed = GOLDEN[5]![1];
    const a = cantiereV2Svg(seed, "", "1"), b = cantiereV2Svg(seed, "", "2");
    expect(a).not.toBe(b);
    expect(a).toContain("CANTIERE · TAV. 1<");
    expect(b.replace("TAV. 2<", "TAV. 1<").replace("Tav. 2.", "Tav. 1.")).toBe(a);
    expect(cantiereV2Svg(seed, "", "100001")).toBe(a);
    expect(cantiereV2Svg(seed, "", "0")).toContain("CANTIERE · PROVA<");
    expect(tavNumber("0042")).toBe(42);
    expect(tavNumber("c/7")).toBe(0);
    expect(tavNumber("")).toBe(0);
    expect(tavNumber("99999999999999999999999")).toBe(99999);
  });

  it("Studio's canonical defaults are accepted and render like empty params", () => {
    const schema = parseParamsSchema(CANTIEREV2_PARAMS_SCHEMA);
    expect(schema.ignored).toEqual([]);
    expect(schema.props.map(([k]) => k)).toEqual(["plan", "material", "light"]);
    const canonical = encodeParams(schema, defaults(schema));
    expect(canonical).toBe(CANTIEREV2_DEFAULT_PARAMS);
    expect(cantiereV2Svg(GOLDEN[3]![1], canonical, "3")).toBe(cantiereV2Svg(GOLDEN[3]![1], "", "3"));
    const custom = encodeParams(schema, { ...defaults(schema), plan: "Citadel", light: "Night" });
    expect(validateCantiereV2Params(custom)).toBe(true);
    expect(cantiereV2Traits(GOLDEN[3]![1], custom).Plan).toBe("Citadel");
  });

  it("rejects everything but the canonical form", () => {
    for (const p of ["{}", " ", "x", `{"plan":"Seeded"}`, CANTIEREV2_DEFAULT_PARAMS + " ",
      `{"plan": "Seeded","material":"Seeded","light":"Seeded"}`,
      `{"material":"Seeded","plan":"Seeded","light":"Seeded"}`,
      `{"plan":"Village","material":"Seeded","light":"Seeded"}`,
      `{"plan":"Hill\\u0020Town","material":"Seeded","light":"Seeded"}`,
      `{"light":"Any","material":"Any","plan":"Any","scaffold":true}`]) {
      expect(validateCantiereV2Params(p)).toBe(false);
      expect(() => cantiereV2Svg("x", p)).toThrow(/cantierev2: params/);
    }
  });

  it("passes the platform allowlist over 1,200 renders", () => {
    let max = 0;
    const plans = ["Hill Town", "Terraces", "Courtyard", "Coast", "Citadel", "Ruin"];
    const lights = ["Morning", "Noon", "Evening", "Night"];
    for (let i = 0; i < 1200; i++) {
      const seed = `allowlist|${i}`;
      const params = i < 1000 ? "" : `{"plan":"${plans[i % 6]}","material":"Painted Plaster","light":"${lights[(i >> 2) % 4]}"}`;
      const svg = cantiereV2Svg(seed, params, String((i * 7919) % 10001));
      expect(svgProblem(svg, CANTIEREV2_MAX_SVG_BYTES)).toBeNull();
      max = Math.max(max, byteLength(svg));
    }
    expect(max).toBeLessThanOrEqual(23000);
  }, 120_000); // heavy: full-suite runs share the CPU
});
