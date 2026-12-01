import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/chain/provenance";
import { svgProblem } from "@/chain/assertSvg";
import { parseParamsSchema, defaults, encodeParams } from "./paramsSchema";
import {
  STRATAV2_DEFAULT_PARAMS,
  STRATAV2_MAX_SVG_BYTES,
  STRATAV2_PARAMS_SCHEMA,
  STRATAV2_TRAIT_TYPES,
  render,
  sectionNumber,
  strataV2Svg,
  strataV2TraitList,
  strataV2TraitString,
  strataV2Traits,
  validateStrataV2Params,
} from "./stratav2";

/**
 * Golden vectors asserted by the Gno engine's own test
 * (realms/p/art/strata/v2/strata_test.gno, TestGoldenVectors):
 * name | seed | params | TokenID | TraitString | len(SVG) | sha256(SVG).
 * GOLDEN[0] is the engine fingerprint (SampleInput, TokenID "0").
 */
const GOLDEN: [string, string, string, string, string, number, string][] = [
  ["SampleInput", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "0", "Era=Chalk Sea;Event=None;Fossil=Fish;Intrusion=Vein Swarm;Folding=Contorted;Tectonics=One Fault;Surface=Meadow;Rarity=Rare", 13214, "93c92a8bf12fcdb8ff28c1897c00c6a61806d489cbd48e81aa27ca76076f4f41"],
  ["SampleInput canonical defaults", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "{\"era\":\"Seeded\",\"folding\":\"Seeded\",\"surface\":\"Seeded\"}", "0", "Era=Chalk Sea;Event=None;Fossil=Fish;Intrusion=Vein Swarm;Folding=Contorted;Tectonics=One Fault;Surface=Meadow;Rarity=Rare", 13214, "93c92a8bf12fcdb8ff28c1897c00c6a61806d489cbd48e81aa27ca76076f4f41"],
  ["SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "1", "Era=Chalk Sea;Event=None;Fossil=None;Intrusion=None;Folding=Contorted;Tectonics=Two Faults;Surface=Bare Rock;Rarity=Uncommon", 10696, "6e56e86020e4baff7d8e585b53d2886fff1e7127aa7507121c8610845c7418cd"],
  ["SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "2", "Era=Volcanic Arc;Event=Oil Trap;Fossil=None;Intrusion=None;Folding=Flat;Tectonics=Undisturbed;Surface=Snow;Rarity=Uncommon", 10605, "63a743cecfcffbffabab25a1de8362140546535a562219543241ac7f7614d5a5"],
  ["SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "3", "Era=Red Beds;Event=Oil Trap;Fossil=None;Intrusion=Dike & Sill;Folding=Folded;Tectonics=Two Faults;Surface=Forest;Rarity=Rare", 10543, "20849460ee0698779748802ff0bc94e74f8c7f43b009b3a09c692840be92c3e5"],
  ["SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "4", "Era=Volcanic Arc;Event=None;Fossil=None;Intrusion=None;Folding=Folded;Tectonics=Undisturbed;Surface=Meadow;Rarity=Common", 9526, "323bdcf80ec430d18d9660e4a0de6292b1f0f0f8f1129af177e6b71541576103"],
  ["SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "5", "Era=Volcanic Arc;Event=None;Fossil=Fish;Intrusion=Dike;Folding=Gentle;Tectonics=Unconformity;Surface=Bare Rock;Rarity=Common", 10307, "f489c20c43ac40dbcecb0a07182c40b0b330e6e35f5a29d6929c980ea677e4ba"],
  ["SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "6", "Era=Volcanic Arc;Event=None;Fossil=Ammonite;Intrusion=Dike;Folding=Contorted;Tectonics=One Fault;Surface=Bare Rock;Rarity=Common", 12975, "3cfec58992d311f3798b0a4626fd9095462d1b4ce373712f36c08cda7e496ac8"],
  ["SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "7", "Era=Red Beds;Event=None;Fossil=Ammonite;Intrusion=None;Folding=Flat;Tectonics=Unconformity;Surface=Snow;Rarity=Common", 12057, "af46795425f9ca1b8c6b62e3e3f3ac388b0436cdd83b2711c38b24a3228f4f0e"],
  ["SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "8", "Era=Desert Dunes;Event=None;Fossil=Ammonite;Intrusion=None;Folding=Folded;Tectonics=One Fault;Surface=Meadow;Rarity=Common", 12151, "cd2988566b70f70350d3dbc8a28f665bd7daf35b15497381df093b0e4ffa2f8e"],
  ["SampleSeed(8)", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", "9", "Era=Red Beds;Event=None;Fossil=Leaf;Intrusion=Sill;Folding=Contorted;Tectonics=Unconformity + One Fault;Surface=Snow;Rarity=Uncommon", 13165, "3c976034d5db52d18c638730e9aad1ec57c2565f3315519a69e169dae3839ed9"],
  ["SampleSeed(9)", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", "10", "Era=Desert Dunes;Event=None;Fossil=Leaf;Intrusion=Dike & Sill;Folding=Gentle;Tectonics=Two Faults;Surface=Forest;Rarity=Uncommon", 12908, "45f3529ab3975561067a152d651e047a287f470ea44a1faa83ea29c1d9de24f5"],
  ["SampleSeed(10)", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", "11", "Era=Coal Age;Event=Aquifer;Fossil=Ammonite;Intrusion=None;Folding=Flat;Tectonics=One Fault;Surface=Forest;Rarity=Uncommon", 12066, "7b029ba6a803a12473e3bc3c7a57bbdacf79988a97b0254f4a4f93c0dd45aa05"],
  ["SampleSeed(11)", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", "12", "Era=Coal Age;Event=None;Fossil=Sea Urchin;Intrusion=None;Folding=Folded;Tectonics=One Fault;Surface=Meadow;Rarity=Common", 13040, "5dea4ed07848c38652e381cacd68b85a747f4da937566629c4d4f07047dd95d7"],
  ["SampleSeed(12)", "0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "", "13", "Era=Volcanic Arc;Event=None;Fossil=None;Intrusion=Dike;Folding=Folded;Tectonics=Undisturbed;Surface=Meadow;Rarity=Common", 12266, "efac4bf75c5947b1b8b845ae9a698711b3d610502fa1760ab9b53eee7a67de56"],
  ["SampleSeed(13)", "32eee930a11b6411215ec69958c8a7a6ef13c645641c9f2d347ac98886b3c56c", "", "14", "Era=Desert Dunes;Event=None;Fossil=None;Intrusion=Dike;Folding=Folded;Tectonics=Two Faults;Surface=Forest;Rarity=Common", 12076, "a941cd387a6981d5ce82d7bd2fb4b6805a6bfeb2361e24177d9a2904adba3e96"],
  ["SampleSeed(14)", "1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed", "", "15", "Era=Coal Age;Event=Karst Cave;Fossil=None;Intrusion=Sill;Folding=Folded;Tectonics=Unconformity + One Fault;Surface=Meadow;Rarity=Rare", 11019, "ee2177bb2e461be177ba8427a996083e00ec7cd1f74ba5d58ccdef86a831ff24"],
  ["SampleSeed(15)", "1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "", "16", "Era=Red Beds;Event=Aquifer;Fossil=None;Intrusion=None;Folding=Gentle;Tectonics=Two Faults;Surface=Forest;Rarity=Rare", 11981, "9f0762560ff38c5380b31b4eac06ed484defa891bbd909b39603e3bdeb7584a0"],
  ["SampleSeed(9101) largest default", "d0dfa0e91a319a5ec3a2e7eaf1db394e8b4c66322d19dd02d02a86f33e198c68", "", "10000", "Era=Desert Dunes;Event=Aquifer;Fossil=Fossil Bed;Intrusion=Vein Swarm;Folding=Gentle;Tectonics=Unconformity;Surface=Meadow;Rarity=Mythic", 16677, "d97d125186f9e8787125a3e70750f5fa3ea4f7d5849c0778afbd0f435736748f"],
  ["SampleSeed(1741) largest params", "c13d8f86086e54a458238cc97fc0ef143b98c378a7b41a9cca22d1dd83e4cae5", "{\"era\":\"Desert Dunes\",\"folding\":\"Contorted\",\"surface\":\"Forest\"}", "999999", "Era=Desert Dunes;Event=Karst Cave;Fossil=Fossil Bed;Intrusion=Dike & Sill;Folding=Contorted;Tectonics=Two Faults;Surface=Forest;Rarity=Legendary", 16755, "2ed3fc649a4643b8c2b666eda0a07fce86c6f0e84da3e53bc5008603eddafd1d"],
  ["SampleSeed(10) Aquifer", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", "10", "Era=Coal Age;Event=Aquifer;Fossil=Ammonite;Intrusion=None;Folding=Flat;Tectonics=One Fault;Surface=Forest;Rarity=Uncommon", 12066, "25f6aaa8aacd045519c8de21dad25a9aaed0169b3108ef41867a8eaa97c38164"],
  ["SampleSeed(14) Karst Cave", "1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed", "", "14", "Era=Coal Age;Event=Karst Cave;Fossil=None;Intrusion=Sill;Folding=Folded;Tectonics=Unconformity + One Fault;Surface=Meadow;Rarity=Rare", 11019, "ff79b0fc7ac7a0892e2f22ac398bf3ab5b6b47446284d0b722cd7a1c50b171ef"],
  ["SampleSeed(41) Gold Vein", "ad1508ca9e98fcf620a8c31d174aaeaffd0c5f1b4822d8bda2feaf3d2e5ee519", "", "41", "Era=Chalk Sea;Event=Gold Vein;Fossil=Ammonite;Intrusion=Dike;Folding=Contorted;Tectonics=Undisturbed;Surface=Meadow;Rarity=Rare", 11837, "9a49643932c9ab5c9c4328d2d0ff0d23ec2208732fae121f71da7f7b8569b6e2"],
  ["SampleSeed(31) Impact Boundary, Mythic", "08e80cc79d3977b832717f4c82fd93db4c2c02f1a75bca0f098890196fc17169", "", "31", "Era=Lapis Vein;Event=Impact Boundary;Fossil=None;Intrusion=Dike;Folding=Gentle;Tectonics=Two Faults;Surface=Meadow;Rarity=Mythic", 12534, "5dab304cb585d10d6edbb4374ead76fb2bbba04bcf93b823c79c9826d002dd2c"],
  ["SampleSeed(24) Fossil Bed", "9e5d67e3fc44c83823d02b847361689b0b149aa71ba405af82224ed6405e5e3a", "", "24", "Era=Coal Age;Event=None;Fossil=Fossil Bed;Intrusion=None;Folding=Gentle;Tectonics=One Fault;Surface=Meadow;Rarity=Uncommon", 13374, "a3cd2d47fb65a16d4b3382affb94fb2c8207979cc1a522f977dc9db0ba758fb3"],
  ["SampleSeed(35) Vein Swarm", "c164df534141d5316fe1bf55715fc0a472d9f0e5e3494ab50ef371aed2d15bf7", "", "35", "Era=Ice Age;Event=Karst Cave;Fossil=Fish;Intrusion=Vein Swarm;Folding=Flat;Tectonics=Unconformity;Surface=Bare Rock;Rarity=Mythic", 13330, "161e1620d2c1361487983269c43d190567340f078ad7489b897b36db3e521b52"],
  ["SampleSeed(208) Lapis, unconformity + two faults", "9523d6f64c02336ae6672415db27079d5b68d3e4b93df4a2c8ec9f308bc0a5cf", "", "208", "Era=Lapis Vein;Event=None;Fossil=Fossil Bed;Intrusion=None;Folding=Contorted;Tectonics=Unconformity + Two Faults;Surface=Meadow;Rarity=Mythic", 13836, "dabf5a8e47bf886fd74330413ac19ac965277cebd22dd9804a0119643ab0e628"],
  ["empty seed", "", "", "1", "Era=Coal Age;Event=None;Fossil=Ammonite;Intrusion=None;Folding=Folded;Tectonics=One Fault;Surface=Meadow;Rarity=Common", 12239, "3416732159ae52cf1fc269f7ac6b973c3f99451490cb11fbdc7c328357d966ca"],
  ["non-hex seed", "çü|strata", "", "2", "Era=Chalk Sea;Event=None;Fossil=None;Intrusion=None;Folding=Gentle;Tectonics=Two Faults;Surface=Bare Rock;Rarity=Common", 11558, "a5f6c24d0f8e7e9cf64a73bc6828f0a1b4167bf99a9e5395f95d2605cbb4e8d7"],
  ["tokenID 999999", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "999999", "Era=Volcanic Arc;Event=None;Fossil=None;Intrusion=None;Folding=Folded;Tectonics=Undisturbed;Surface=Meadow;Rarity=Common", 9536, "37dfee9ba60ba18b4c1dbb18439e1a2468c3c20505e6d190b8eb0bbd88b6a3c3"],
  ["tokenID 1000000 wraps to 0", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "1000000", "Era=Volcanic Arc;Event=None;Fossil=None;Intrusion=None;Folding=Folded;Tectonics=Undisturbed;Surface=Meadow;Rarity=Common", 9526, "346178e495e1a458639b6547602678435e2c69fa82e0bc738b01787e5ed29ed6"],
  ["tokenID not a number", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "c/7", "Era=Volcanic Arc;Event=None;Fossil=None;Intrusion=None;Folding=Folded;Tectonics=Undisturbed;Surface=Meadow;Rarity=Common", 9526, "346178e495e1a458639b6547602678435e2c69fa82e0bc738b01787e5ed29ed6"],
  ["tokenID empty", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "", "Era=Volcanic Arc;Event=None;Fossil=None;Intrusion=None;Folding=Folded;Tectonics=Undisturbed;Surface=Meadow;Rarity=Common", 9526, "346178e495e1a458639b6547602678435e2c69fa82e0bc738b01787e5ed29ed6"],
  ["tokenID leading zeros", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "0042", "Era=Volcanic Arc;Event=None;Fossil=None;Intrusion=None;Folding=Folded;Tectonics=Undisturbed;Surface=Meadow;Rarity=Common", 9528, "db7fa937eb4dc963cbe7a0f14e0efdb3a63fb602ed739d97cbe007b948709c60"],
  ["params Lapis Contorted Snow", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "{\"era\":\"Lapis Vein\",\"folding\":\"Contorted\",\"surface\":\"Snow\"}", "5", "Era=Lapis Vein;Event=None;Fossil=Ammonite;Intrusion=Dike;Folding=Contorted;Tectonics=One Fault;Surface=Snow;Rarity=Common", 13545, "97bca9f960538663da7cbfdc1c946d388ca42733c710f91d1cb73cda59a8bf9b"],
  ["params Red Beds Flat Bare Rock", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "{\"era\":\"Red Beds\",\"folding\":\"Flat\",\"surface\":\"Bare Rock\"}", "6", "Era=Red Beds;Event=None;Fossil=Ammonite;Intrusion=None;Folding=Flat;Tectonics=Unconformity;Surface=Bare Rock;Rarity=Common", 11843, "309fff628e05e80e7626f6ccf9abe1ccfe7f1a6f76fc55d57ccacc7b95cef096"],
  ["params era only Ice Age", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "{\"era\":\"Ice Age\",\"folding\":\"Seeded\",\"surface\":\"Seeded\"}", "7", "Era=Ice Age;Event=None;Fossil=Ammonite;Intrusion=None;Folding=Folded;Tectonics=One Fault;Surface=Meadow;Rarity=Common", 11871, "f191164e1ce64c749f13e16d4871532b7cb295d1970a032d6af5d24103263768"],
  ["params folding only Folded", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "{\"era\":\"Seeded\",\"folding\":\"Folded\",\"surface\":\"Seeded\"}", "8", "Era=Red Beds;Event=None;Fossil=Leaf;Intrusion=Sill;Folding=Folded;Tectonics=Unconformity + One Fault;Surface=Snow;Rarity=Common", 13147, "444e5d560af8f9311c712095fe3250897dae4fb8a3245803b6ce4fa1935c9233"],
  ["params surface only Forest", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "{\"era\":\"Seeded\",\"folding\":\"Seeded\",\"surface\":\"Forest\"}", "9", "Era=Desert Dunes;Event=None;Fossil=Leaf;Intrusion=Dike & Sill;Folding=Gentle;Tectonics=Two Faults;Surface=Forest;Rarity=Uncommon", 12906, "f1dac03b6a61913f7ee95ea4b831bad8f539d085e0a3bc1b815646a8615e1ec9"],
];

const byteLength = (s: string) => new TextEncoder().encode(s).length;

describe("strata v2 TypeScript port", () => {
  it.each(GOLDEN)("matches the Gno engine byte for byte: %s", async (_name, seed, params, tid, traits, len, hash) => {
    expect(validateStrataV2Params(params)).toBe(true);
    expect(strataV2TraitString(seed, params)).toBe(traits);
    const svg = strataV2Svg(seed, params, tid);
    expect(byteLength(svg)).toBe(len);
    expect(await sha256Hex(svg)).toBe(hash);
  });

  it("uses the platform's sample seeds", async () => {
    expect(await sha256Hex("art|engine-sample|v1")).toBe(GOLDEN[0]![1]);
    for (let i = 0; i < 16; i++) expect(await sha256Hex(`art|sample|v1|${i}`)).toBe(GOLDEN[2 + i]![1]);
    expect(await sha256Hex("art|sample|v1|9101")).toBe(GOLDEN[18]![1]);
  });

  it("render() returns the svg and the traits in manifest order", () => {
    const { svg, traits } = render(GOLDEN[0]![1], "", "0");
    expect(svg).toBe(strataV2Svg(GOLDEN[0]![1]));
    expect(traits.map((t) => t.trait_type)).toEqual([...STRATAV2_TRAIT_TYPES]);
    for (const t of strataV2TraitList(GOLDEN[0]![1])) expect(byteLength(t.value)).toBeLessThanOrEqual(64);
  });

  it("writes the token number only into the title", () => {
    const seed = GOLDEN[5]![1];
    const a = strataV2Svg(seed, "", "1"), b = strataV2Svg(seed, "", "2");
    expect(a).toContain(">Section 1<");
    expect(a.replaceAll("Section 1<", "Section 2<")).toBe(b);
    expect(strataV2Svg(seed, "", "1000001")).toBe(a);
    expect(sectionNumber("0042")).toBe(42);
    expect(sectionNumber("c/7")).toBe(0);
    expect(sectionNumber("")).toBe(0);
    expect(sectionNumber("1000000")).toBe(0);
  });

  it("Studio's canonical defaults are accepted and render like empty params", () => {
    const schema = parseParamsSchema(STRATAV2_PARAMS_SCHEMA);
    expect(schema.ignored).toEqual([]);
    expect(schema.props.map(([k]) => k)).toEqual(["era", "folding", "surface"]);
    const canonical = encodeParams(schema, defaults(schema));
    expect(canonical).toBe(STRATAV2_DEFAULT_PARAMS);
    expect(strataV2Svg(GOLDEN[3]![1], canonical, "3")).toBe(strataV2Svg(GOLDEN[3]![1], "", "3"));
    const custom = encodeParams(schema, { ...defaults(schema), era: "Lapis Vein", surface: "Bare Rock" });
    expect(validateStrataV2Params(custom)).toBe(true);
    expect(strataV2Traits(GOLDEN[3]![1], custom).Era).toBe("Lapis Vein");
  });

  it("rejects everything but the canonical form", () => {
    for (const p of ["{}", " ", "x", `{"era":"Seeded"}`, STRATAV2_DEFAULT_PARAMS + " ",
      `{"era": "Seeded","folding":"Seeded","surface":"Seeded"}`,
      `{"folding":"Seeded","era":"Seeded","surface":"Seeded"}`,
      `{"era":"Seeded","folding":"Wavy","surface":"Seeded"}`,
      `{"era":"Seeded","folding":"Seeded","surface":"Bare\\u0020Rock"}`]) {
      expect(validateStrataV2Params(p)).toBe(false);
      expect(() => strataV2Svg("x", p)).toThrow(/stratav2: params/);
    }
  });

  it("passes the platform allowlist over 1,200 renders", () => {
    let max = 0;
    const eras = ["Red Beds", "Chalk Sea", "Volcanic Arc", "Coal Age", "Desert Dunes", "Ice Age", "Lapis Vein"];
    for (let i = 0; i < 1200; i++) {
      const seed = `allowlist|${i}`;
      const params = i < 1000 ? "" : `{"era":"${eras[i % 7]}","folding":"Contorted","surface":"Forest"}`;
      const svg = strataV2Svg(seed, params, String((i * 7919) % 1000003));
      expect(svgProblem(svg, STRATAV2_MAX_SVG_BYTES)).toBeNull();
      max = Math.max(max, byteLength(svg));
    }
    expect(max).toBeLessThanOrEqual(18000);
  }, 120_000); // heavy: full-suite runs share the CPU
});
