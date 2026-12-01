import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/chain/provenance";
import { svgProblem } from "@/chain/assertSvg";
import { parseParamsSchema, defaults, encodeParams } from "./paramsSchema";
import {
  KATMAN_DEFAULT_PARAMS,
  KATMAN_LIMITS,
  KATMAN_PALETTE_NAMES,
  KATMAN_PARAMS_SCHEMA,
  KATMAN_TRAIT_TYPES,
  composeParts,
  demoSvg,
  draw,
  katmanParams,
  katmanSvg,
  katmanTraitString,
  katmanTraits,
  kitRoot,
  kitSvg,
  kitTraits,
  parseKatmanParams,
  pick,
  render,
  validateKatmanParams,
  type KatmanKit,
} from "./katman";

/**
 * Golden vectors asserted by the Gno engine's own tests
 * (realms/p/art/katman/v1/katman_test.gno TestGoldenVectors / TestKitGolden,
 * realms/r/engines/katman TestStoreKitGolden):
 * name | seed | params | TraitString | len(SVG) | sha256(SVG).
 */
const GOLDEN: [string, string, string, string, number, string][] = [
  ["SampleInput", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "Ground=Sun Disc;Body=Amphora;Glaze=Dots;Face=Wink;Handle=Single;Crown=Steam", 1634, "f8418846a3c0632a7e89b9728127effb4567ee3523067f265ee50d7c191345ef"],
  ["SampleInput canonical defaults", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "{\"store\":0,\"palette\":\"Terracotta\"}", "Ground=Sun Disc;Body=Amphora;Glaze=Dots;Face=Wink;Handle=Single;Crown=Steam", 1634, "f8418846a3c0632a7e89b9728127effb4567ee3523067f265ee50d7c191345ef"],
  ["SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "Ground=Polka;Body=Pot;Glaze=Zigzag;Face=Happy;Handle=Single;Crown=Bird", 2522, "ec568f890986be378bf2dc3bc34599a12f069f24d0d7533bf475b8bd51aa5875"],
  ["SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "Ground=Bands;Body=Jar;Glaze=Twin Bands;Face=Happy;Handle=None;Crown=Steam", 1367, "1dd99ff8a78b36f2240d21a70bb4d973ce38f174e7eb96b580121d78e17b19a5"],
  ["SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "Ground=Sun Disc;Body=Pitcher;Glaze=Zigzag;Face=Wink;Handle=Pair;Crown=Steam", 1756, "5b17a13bb5f25f61664ee04ab769d98c55bbd0dde87c54d83b4b1f9e5666d19b"],
  ["SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "Ground=Bands;Body=Jar;Glaze=Twin Bands;Face=Happy;Handle=Pair;Crown=Steam", 1640, "4ac89a9290731581aa4b324868484aa844e754eb7916db7815ee8a0881c0f0e7"],
  ["SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "Ground=Sun Disc;Body=Jar;Glaze=Wave;Face=Sleepy;Handle=Pair;Crown=Lid", 1581, "f12fe016fbfc73449468da3af822edead9bc303c7c3275af62c695afa9c027b9"],
  ["SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "Ground=Sun Disc;Body=Jar;Glaze=Twin Bands;Face=Happy;Handle=Single;Crown=Flower", 1745, "ddaaa589511f3e011a53e49aa39f87c02fd00763f8c1d4e663d4312970dcea85"],
  ["SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "Ground=Sun Disc;Body=Jar;Glaze=Dots;Face=Sleepy;Handle=Single;Crown=Steam", 1499, "b465555aaa44a583de07d5ad841838bf82198aa11dd4868c16181cc87947d407"],
  ["SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "Ground=Plain;Body=Jar;Glaze=Dots;Face=Sleepy;Handle=Ears;Crown=Sprout", 1412, "88800b1715968f6373e9a6333a1aa79e973ac0dcbcfdc82e886c96465ad8b65d"],
  ["SampleSeed(8)", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", "Ground=Bands;Body=Jar;Glaze=Dots;Face=Surprised;Handle=Pair;Crown=Steam", 1609, "d89bbb154ff16f1cd59bfc3853ff54c8ba530487be1f1c8b50fb4bc9069b00aa"],
  ["SampleSeed(9)", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", "Ground=Arch;Body=Pot;Glaze=Zigzag;Face=Grumpy;Handle=Single;Crown=Lid", 1634, "8e62bd2fb5123f49f64f0c6fae7ada7fbce41ce646af62f9603fa7a01247bc9d"],
  ["SampleSeed(10)", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", "Ground=Arch;Body=Pitcher;Glaze=Twin Bands;Face=Wink;Handle=Single;Crown=Flower", 1765, "48e85e3b5a2cb36e23ef3819fbf221a5907d997db2152b4b4041ca8fb469fe7f"],
  ["SampleSeed(11)", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", "Ground=Arch;Body=Jar;Glaze=Dots;Face=Sleepy;Handle=Single;Crown=Lid", 1528, "d8c0689e7d49cd6d153787b1dbca031e701006143a60cf743bc6df1beadd39c7"],
  ["SampleSeed(12)", "0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "", "Ground=Polka;Body=Pitcher;Glaze=Wave;Face=Sleepy;Handle=Single;Crown=Flower", 2340, "48798fc7def0f20eb7bef1e2af1b7597f094ef4e397ffc2dc7330c3c16a01a2c"],
  ["SampleSeed(13)", "32eee930a11b6411215ec69958c8a7a6ef13c645641c9f2d347ac98886b3c56c", "", "Ground=Arch;Body=Jar;Glaze=Dots;Face=Happy;Handle=Pair;Crown=Sprout", 1767, "30ac75a5dce4623706c659de961af9ebd4de040833dfea11e47d6b81aa20dd16"],
  ["SampleSeed(14)", "1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed", "", "Ground=Plain;Body=Pot;Glaze=Wave;Face=Sleepy;Handle=Pair;Crown=Steam", 1349, "f99ca19f217203324c702f6bf3f3d625145ed05363f509c25487f04508c567d6"],
  ["SampleSeed(15)", "1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "", "Ground=Arch;Body=Pot;Glaze=Dots;Face=Grumpy;Handle=None;Crown=Sprout", 1426, "ac4624545184ed85adcb2bb4588413928d20075e862eef8d67bf6bb38c870dd0"],
  ["SampleSeed(16)", "c37e1cddcc034ea6c73456b2a6daeb7cce67646d79347496705c293496ee136d", "", "Ground=Polka;Body=Pitcher;Glaze=Dots;Face=Happy;Handle=Single;Crown=Lid", 2422, "cb9c75fd669838e39539ded9d570d5a307bf66cc2e71817c55021709e574ef94"],
  ["SampleSeed(17)", "33f6c84f653aa24ec8f247735227a589b4939ea53f3b50710769be1ccc41f879", "", "Ground=Polka;Body=Amphora;Glaze=Zigzag;Face=Happy;Handle=Single;Crown=Sprout", 2437, "fbbc1f5949baaf113c8c130c0dbe1c9a9f157fd1e56c335c8edb664e3f63ccd3"],
  ["SampleSeed(18)", "8c0ab932c489309f4dc7a593a940efa721f93f9e4fcef6fcd2fa78b3af779985", "", "Ground=Sun Disc;Body=Pot;Glaze=Bare;Face=Happy;Handle=Ears;Crown=Lid", 1624, "22d38ea98496f5566b4300aa44fbed05629a97ea728dda692b918d8f1dad8c4a"],
  ["SampleSeed(19)", "ba0898c003011625a8692aef284da3f819c56eb7e61bee27f3db9e52559f0dba", "", "Ground=Bands;Body=Pitcher;Glaze=Zigzag;Face=Sleepy;Handle=Single;Crown=Sprout", 1663, "4fcd5875f717b885b10828abd137e4eb968a5a415861602fd045b30094221f15"],
  ["SampleSeed(20)", "424e11b99459641ed622c20ad371c6c4efc89b099cd853db99411759b5bda660", "", "Ground=Bands;Body=Jar;Glaze=Twin Bands;Face=Sleepy;Handle=Pair;Crown=Lid", 1540, "5f116a0c9d9ff2a92393f37bdf803bdee09c82e871601c39f8268cfac70931a6"],
  ["SampleSeed(21)", "639779c3d3beae79b82e8a54be865421db0944cc773788a52c1b409fbc7d7d32", "", "Ground=Bands;Body=Pitcher;Glaze=Dots;Face=Sleepy;Handle=Ears;Crown=Lid", 1630, "148353a0c5ed6fdf45c485885e0c2bbb806f60d1f3d625ef700da4429968721a"],
  ["SampleSeed(22)", "43d57e604735d028148790893dcdc76ab13fc06ea24dd1f4a043af1704f79515", "", "Ground=Bands;Body=Pot;Glaze=Twin Bands;Face=Grumpy;Handle=None;Crown=Steam", 1299, "bf43f031bbd74658a567e25280eabb346e0267643d2f28eaaec73ff5f5a63cba"],
  ["SampleSeed(23)", "b95b61db082596c271ec4ac610f527d85856ca0ff462b1284a86228d914ba646", "", "Ground=Sun Disc;Body=Jar;Glaze=Twin Bands;Face=Wink;Handle=None;Crown=Bird", 1513, "18fcac6fc237e99c44a4bae823c48069126e8f0334a183180ac577d9aa237263"],
  ["empty seed", "", "", "Ground=Sun Disc;Body=Amphora;Glaze=Zigzag;Face=Grumpy;Handle=None;Crown=Bird", 1488, "19cb62e553abf2e255d81249e9809de4bb23c1e399a53748ccbc7622a13bc0ad"],
  ["non-hex seed", "çü|katman", "", "Ground=Sun Disc;Body=Pitcher;Glaze=Bare;Face=Happy;Handle=Single;Crown=Steam", 1558, "7680dbca43c5400e331a23882689d76ba28513e8abd9dd3f667815a49510f542"],
  ["palette Riso", "08e80cc79d3977b832717f4c82fd93db4c2c02f1a75bca0f098890196fc17169", "{\"store\":0,\"palette\":\"Riso\"}", "Ground=Bands;Body=Pitcher;Glaze=Zigzag;Face=Surprised;Handle=Single;Crown=Flower", 1781, "a56713244c461712121cb607093dff404eeeff362fe61b606c67f4d0a24ae600"],
  ["palette Iznik", "785a8f7420c81a92e5f6ac303ed4dc744573b03b0ba5f611ec021de7b49f7c55", "{\"store\":0,\"palette\":\"Iznik\"}", "Ground=Bands;Body=Jar;Glaze=Zigzag;Face=Happy;Handle=Pair;Crown=Flower", 1824, "b0b4e1555bd2da0f454fe59b50b196f48f6f09ba41d7062336a2cf8f3ca3ff8a"],
  ["palette Sea Glass", "43c853eed0161359b470880cb6440fecc583c3913bc7a8aade1f2eadfade9406", "{\"store\":0,\"palette\":\"Sea Glass\"}", "Ground=Plain;Body=Amphora;Glaze=Wave;Face=Wink;Handle=None;Crown=Flower", 1299, "4a48b1cf8d9439e42021b33eeb4f1ff69bb236c19900e246d52d23d7c2773cf8"],
  ["palette Dusk", "bcb592f9ab2bec3da0594139c01cbb9de450745b76c527ce31acc9489cd0fd2f", "{\"store\":0,\"palette\":\"Dusk\"}", "Ground=Bands;Body=Pitcher;Glaze=Dots;Face=Sleepy;Handle=Pair;Crown=Sprout", 1681, "32a2aa8e36400785ff6b9f20abd4db36fe5ade1b7dbda98f0e1dd3d4663a8442"],
  ["palette Sinopia", "c164df534141d5316fe1bf55715fc0a472d9f0e5e3494ab50ef371aed2d15bf7", "{\"store\":0,\"palette\":\"Sinopia\"}", "Ground=Bands;Body=Pot;Glaze=Wave;Face=Happy;Handle=Single;Crown=Flower", 1788, "0d87ffea7e8f0f6f12fd97962fa1c1b1490e6fe625fc4ceae7e7992184a78855"],
  ["palette Mono", "f7047453c16dcdb7b830d031efab36ea9bea6f31098b18ac272303b52b49d3ff", "{\"store\":0,\"palette\":\"Mono\"}", "Ground=Bands;Body=Jar;Glaze=Zigzag;Face=Surprised;Handle=Single;Crown=Flower", 1719, "eef9060226d46e3653a3ec95aafbf60a7b00d3e0560c812ef8cf82232dbd3c75"],
  ["palette Kit Colours", "98d8f00ae0c6a5c14d1730c0de84f2a3ffb8d691a5a90a4ff4cc8d923a7cee4c", "{\"store\":0,\"palette\":\"Kit Colours\"}", "Ground=Bands;Body=Jar;Glaze=Dots;Face=Wink;Handle=Pair;Crown=Sprout", 1605, "6cbea572ef6c49f52a4bb2823063a9fad2eab3dfe6e469e592d8c4b69e31a019"],
];

/** Store-kit vectors over TEST_KIT_LAYERS: name | seed | palette | TraitString | len | sha256 (adapter: TestStoreKitGolden). */
const KIT_GOLDEN: [string, string, string, string, number, string][] = [
  ["kit SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "Terracotta", "Back=Sky;Head=Ghost;Hat=None", 413, "ef0e57275dc22d8e01cce43a0d83883bada4a11432a20596ca8c28b3c5d2e724"],
  ["kit SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "Riso", "Back=Glow;Head=Square;Hat=None", 497, "8db56f10daaaa271681b078a487ad3c49d79579b613a5a4b97be28520ce31ae6"],
  ["kit SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "Iznik", "Back=Glow;Head=Round;Hat=None", 478, "f3d87504a1c9b5c2ee6b2412e9526eb1fd9c96b38a7ef488e57197d587f1cd50"],
  ["kit SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "Sea Glass", "Back=Glow;Head=Round;Hat=None", 478, "0d8617af214127230f6db7b162ea37557c2dbe419621b155f956baa2a55ea420"],
  ["kit SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "Dusk", "Back=Sky;Head=Ghost;Hat=None", 413, "2423194abeba01485d674a68e1cdc86bb70b414cfdd4777e8f9365d349242d21"],
  ["kit SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "Sinopia", "Back=Sky;Head=Round;Hat=None", 330, "964137206955e1ec364c99a645ef85ff0ade0cb810ce49b6b65ea94e92401bdd"],
  ["kit SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "Mono", "Back=Sky;Head=Round;Hat=None", 330, "35e9beaab505b1c29baa6e71eda0ed17972792d0e7ac8e70b63d1fd86a4b99c2"],
  ["kit SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "Kit Colours", "Back=Glow;Head=Round;Hat=None", 385, "e33f9031d11c38cb0101b61adf90d7af5587a1e836aef4c35c3e956281e788e6"],
  ["kit SampleSeed(8)", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "Terracotta", "Back=Glow;Head=Square;Hat=None", 497, "623fb8bf4124a4c9f2fc065fb573c1266d5639e86540b80c846b5f2b6a876d29"],
  ["kit SampleSeed(9)", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "Riso", "Back=Glow;Head=Round;Hat=Cap", 525, "1912bdf05ed199ddf608f9ad4ce38dbbc7931abbc3ae91827172f76ee40a01f8"],
  ["kit SampleSeed(10)", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "Iznik", "Back=Glow;Head=Ghost;Hat=None", 561, "023f6359ef8cfac22b0f02608d032b53eada2ed1387ce86844e4e645079810cb"],
  ["kit SampleSeed(11)", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "Sea Glass", "Back=Glow;Head=Round;Hat=Crown", 537, "4ca673723eb36547f40024839f24595165e2679522e41e37378af30a0947993c"],
  ["kit SampleSeed(12)", "0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "Dusk", "Back=Glow;Head=Round;Hat=Cap", 525, "640da37873b6e5d6c0df882fc90c288ab22d2728dac9e512e0a48f0676eaaf11"],
  ["kit SampleSeed(13)", "32eee930a11b6411215ec69958c8a7a6ef13c645641c9f2d347ac98886b3c56c", "Sinopia", "Back=Sky;Head=Round;Hat=None", 330, "b60c49454af2000556e72c221b3caee5c8cc0299bfe3b525924fe84c22d5a88d"],
  ["kit SampleSeed(14)", "1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed", "Mono", "Back=Sky;Head=Round;Hat=Cap", 377, "c73d99d64e43e1cf19bd6b7b862c899e21a0ed92c009099c36aff8130eff597f"],
  ["kit SampleSeed(15)", "1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "Kit Colours", "Back=Glow;Head=Round;Hat=None", 385, "e33f9031d11c38cb0101b61adf90d7af5587a1e836aef4c35c3e956281e788e6"],
];

/** The shared store-kit fixture (katman_test.gno testKit): layer, then part name, weight, inner SVG. */
const TEST_KIT_LAYERS: readonly (readonly [string, readonly (readonly [string, number, string])[]])[] = [
  ["Back", [
    ["Sky", 5, "<rect width=\"64\" height=\"64\" fill=\"currentColor\"/>"],
    ["Glow", 3, "<defs><linearGradient id=\"k0-g\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#fff\"/><stop offset=\"1\" stop-color=\"currentColor\"/></linearGradient></defs><rect width=\"64\" height=\"64\" fill=\"url(#k0-g)\"/>"],
    ["Blank", 1, "<g id=\"k0-none\"/>"],
  ]],
  ["Head", [
    ["Round", 4, "<circle cx=\"32\" cy=\"34\" r=\"18\" fill=\"currentColor\" stroke=\"#111\" stroke-width=\"2\"/>"],
    ["Square", 2, "<rect x=\"14\" y=\"16\" width=\"36\" height=\"36\" rx=\"6\" fill=\"currentColor\" stroke=\"#111\" stroke-width=\"2\"/>"],
    ["Ghost", 1, "<path d=\"M16 50V30a16 16 0 0 1 32 0v20l-6-4-5 4-5-4-5 4-5-4z\" fill=\"#eee\" stroke=\"#111\"/><text x=\"32\" y=\"60\" font-size=\"6\" text-anchor=\"middle\">büyü &amp; ş</text>"],
  ]],
  ["Hat", [
    ["Cap", 3, "<path d=\"M14 22q18-16 36 0z\" fill=\"currentColor\" stroke=\"#111\"/>"],
    ["Crown", 1, "<path d=\"M18 20l4-12 6 8 4-10 4 10 6-8 4 12z\" fill=\"#e9c46a\" stroke=\"#111\"/>"],
    ["None", 6, "<g id=\"k2-none\"/>"],
  ]],
];

const TEST_KIT: KatmanKit = {
  layers: TEST_KIT_LAYERS.map(([name, parts]) => ({
    name,
    parts: parts.map(([n, weight, inner]) => ({ name: n, weight, svg: kitRoot(64, 64) + inner + "</svg>" })),
  })),
};

/** sha256 of Render(SampleInput()): the fingerprint core stores at Register. */
const FINGERPRINT = "f8418846a3c0632a7e89b9728127effb4567ee3523067f265ee50d7c191345ef";

const byteLength = (s: string) => new TextEncoder().encode(s).length;
const sampleSeed = (i: number) => sha256Hex(`art|sample|v1|${i}`);

describe("katman TypeScript port", () => {
  it.each(GOLDEN)("demo kit matches the Gno engine byte for byte: %s", async (_name, seed, params, traits, len, hash) => {
    expect(validateKatmanParams(params)).toBe(true);
    expect(katmanTraitString(seed, params)).toBe(traits);
    const svg = katmanSvg(seed, params);
    expect(byteLength(svg)).toBe(len);
    expect(await sha256Hex(svg)).toBe(hash);
  });

  it.each(KIT_GOLDEN)("store kit matches the adapter byte for byte: %s", async (_name, seed, palette, traits, len, hash) => {
    const params = katmanParams(1, palette);
    expect(kitTraits(seed, TEST_KIT).map((t) => `${t.trait_type}=${t.value}`).join(";")).toBe(traits);
    const svg = kitSvg(seed, TEST_KIT, params);
    expect(byteLength(svg)).toBe(len);
    expect(await sha256Hex(svg)).toBe(hash);
  });

  it("has at least 32 golden demo seeds and pins the fingerprint", async () => {
    expect(GOLDEN.length).toBeGreaterThanOrEqual(32);
    expect(await sha256Hex("art|engine-sample|v1")).toBe(GOLDEN[0]![1]);
    for (let i = 0; i <= 7; i++) expect(await sampleSeed(i)).toBe(GOLDEN[2 + i]![1]);
    expect(await sha256Hex(katmanSvg(GOLDEN[0]![1]))).toBe(FINGERPRINT);
  });

  it("render() returns the svg and the traits in layer order (<= 8 trait types)", () => {
    const { svg, traits } = render(GOLDEN[0]![1], "");
    expect(svg).toBe(katmanSvg(GOLDEN[0]![1]));
    expect(traits.map((t) => t.trait_type)).toEqual([...KATMAN_TRAIT_TYPES]);
    expect(KATMAN_TRAIT_TYPES.length).toBeLessThanOrEqual(8);
  });

  it("Studio's canonical defaults are accepted and render like empty params; a palette never moves the parts", () => {
    const schema = parseParamsSchema(KATMAN_PARAMS_SCHEMA);
    expect(schema.ignored).toEqual([]);
    expect(schema.props.map(([k]) => k)).toEqual(["store", "palette"]);
    const canonical = encodeParams(schema, defaults(schema));
    expect(canonical).toBe(KATMAN_DEFAULT_PARAMS);
    expect(katmanSvg(GOLDEN[3]![1], canonical)).toBe(katmanSvg(GOLDEN[3]![1], ""));
    const enumNames = (JSON.parse(KATMAN_PARAMS_SCHEMA) as { properties: { palette: { enum: string[] } } }).properties.palette.enum;
    expect(enumNames).toEqual([...KATMAN_PALETTE_NAMES]);
    for (const palette of KATMAN_PALETTE_NAMES) {
      const p = encodeParams(schema, { store: 0, palette });
      expect(p).toBe(katmanParams(0, palette));
      expect(validateKatmanParams(p)).toBe(true);
      expect(katmanTraits(GOLDEN[4]![1], p)).toEqual(katmanTraits(GOLDEN[4]![1]));
    }
    expect(parseKatmanParams(katmanParams(12, "Sea Glass"))).toEqual({ store: 12, palette: 3 });
    expect(() => katmanSvg("x", katmanParams(12, "Riso"))).toThrow(/store kit/);
  });

  it("rejects everything but the canonical form (same list as katman_test.gno)", () => {
    for (const p of ["{}", " ", "x", `{"store":0}`, `{"palette":"Riso","store":0}`, `{"store":00,"palette":"Riso"}`,
      `{"store":01,"palette":"Riso"}`, `{"store":-1,"palette":"Riso"}`, `{"store":1000000000,"palette":"Riso"}`,
      `{"store":1,"palette":"riso"}`, `{"store":1,"palette":""}`, `{"store": 1,"palette":"Riso"}`,
      `{"store":1,"palette":"Riso"} `, `{"store":1,"palette":"Riso","x":1}`, `{"store":"1","palette":"Riso"}`,
      `{"store":1.0,"palette":"Riso"}`, `{"store":,"palette":"Riso"}`, `{"store":1,"palette":"Ri"so"}`]) {
      expect(validateKatmanParams(p)).toBe(false);
    }
    for (const p of [`{"store":1,"palette":"Riso"}`, `{"store":999999999,"palette":"Kit Colours"}`]) expect(validateKatmanParams(p)).toBe(true);
  });

  it("draw() is the slot range of the drawn part (adapter SlotArtwork = pick's walk)", async () => {
    const ws = TEST_KIT.layers.map((l) => l.parts.map((p) => p.weight));
    for (let i = 0; i < 50; i++) {
      const seed = await sampleSeed(i);
      const at = draw(seed, ws.map((w) => w.reduce((s, x) => s + x, 0)));
      const k = pick(seed, ws);
      ws.forEach((w, layer) => {
        const lo = w.slice(0, k[layer]).reduce((s, x) => s + x, 0);
        expect(at[layer]).toBeGreaterThanOrEqual(lo);
        expect(at[layer]).toBeLessThan(lo + w[k[layer]!]!);
      });
    }
  });

  it("composes junk parts into an allowlisted document (unchecked kits)", () => {
    const ok = kitRoot(64, 64) + `<circle cx="9" cy="9" r="4"/></svg>`;
    const other = kitRoot(32, 32) + `<rect width="5" height="5"/></svg>`;
    expect(composeParts("seed", 7, ["", ok, other])).toBe(kitRoot(64, 64) + `<g><circle cx="9" cy="9" r="4"/></g></svg>`);
    for (const parts of [["\x89PNG", ok, other], ["", "", ""], [other, ok]]) {
      for (let pal = 0; pal < KATMAN_PALETTE_NAMES.length; pal++) expect(svgProblem(composeParts("s", pal, parts), KATMAN_LIMITS.maxSvgBytes)).toBeNull();
    }
  });

  it("passes the on-chain allowlist on 2,400 demo renders and 600 kit renders, stays small", async () => {
    let max = 0;
    for (let i = 0; i < 2400; i++) {
      const svg = demoSvg(await sampleSeed(i), i % KATMAN_PALETTE_NAMES.length);
      expect(svgProblem(svg, KATMAN_LIMITS.maxSvgBytes)).toBeNull();
      max = Math.max(max, byteLength(svg));
    }
    expect(max).toBeLessThanOrEqual(2586); // the largest of 10,000 (SampleSeed(5552), z2_worst_render)
    for (let i = 0; i < 600; i++) {
      const svg = kitSvg(await sampleSeed(i), TEST_KIT, katmanParams(1, KATMAN_PALETTE_NAMES[i % 8]!));
      expect(svgProblem(svg, KATMAN_LIMITS.maxSvgBytes)).toBeNull();
    }
  });
});
