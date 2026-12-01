import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/chain/provenance";
import { svgProblem } from "@/chain/assertSvg";
import { parseParamsSchema, defaults, encodeParams } from "./paramsSchema";
import {
  KILIMV2_DEFAULT_PARAMS,
  KILIMV2_MAX_SVG_BYTES,
  KILIMV2_MOTIFS,
  KILIMV2_PARAMS_SCHEMA,
  KILIMV2_TRAIT_TYPES,
  kilimV2Svg,
  kilimV2TraitList,
  kilimV2TraitString,
  kunyeNumber,
  render,
  validateKilimV2Params,
} from "./kilimv2";

/**
 * Golden vectors asserted by the Gno engine's own test
 * (realms/p/art/kilim/v2/kilim_test.gno, TestGoldenVectors):
 * name | seed | params | TokenID | TraitString | len(SVG) | sha256(SVG).
 * GOLDEN[0] is the engine fingerprint (SampleInput, TokenID "0").
 */
const GOLDEN: [string, string, string, string, string, number, string][] = [
  ["SampleInput", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "0", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Kurt İzi (valour) + Akrep (safety);Layout=Lattice;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Madder & Indigo;Weaver's Mark=Nazar Bead;Rarity=Rare", 9947, "13ef738418a6f8e586c48431f2e58d0963f7f6efabc98bc74f5400806e4449d6"],
  ["SampleInput canonical defaults", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "{\"intent\":\"Seeded\",\"layout\":\"Seeded\",\"dyes\":\"Seeded\"}", "0", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Kurt İzi (valour) + Akrep (safety);Layout=Lattice;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Madder & Indigo;Weaver's Mark=Nazar Bead;Rarity=Rare", 9947, "13ef738418a6f8e586c48431f2e58d0963f7f6efabc98bc74f5400806e4449d6"],
  ["SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "1", "Intent=Wish;Main Motif=Sandık: the dowry chest: hope and a new home;Companions=Turna (longing) + Pıtrak (defence);Layout=Great Göl;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Night Indigo;Weaver's Mark=Nazar Bead;Rarity=Legendary", 8669, "17cbf28e88a9810cf545b6152e3a903427b4d103f035abf96d23758c2fc40466"],
  ["SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "2", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Muska (talisman) + Yıldız (luck);Layout=Three Göls;Border=Muska Dizisi: a belt of triangle amulets;Dyes=Sinopia Earth;Weaver's Mark=None;Rarity=Uncommon", 8509, "b2abb67a6738c73b8f8ed69f1f722d1f0f55d54705e1f5eaa59546324daa9c85"],
  ["SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "3", "Intent=Strength;Main Motif=Kurt İzi: guarding the flock; courage;Companions=Yıldız (luck) + Koçboynuzu (strength);Layout=Three Göls;Border=Muska Dizisi: a belt of triangle amulets;Dyes=Walnut & Fleece;Weaver's Mark=None;Rarity=Common", 9121, "57ce06e0bd10227ba9279abee86675089eae6344871b06487b03a41143ab042e"],
  ["SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "4", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Muska (talisman) + Saç Bağı (marriage);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Common", 9847, "5740d730b05f9cd5f363465ee499e44e5f091822d615dfd7e5e590222a7f767e"],
  ["SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "5", "Intent=Wish;Main Motif=Sandık: the dowry chest: hope and a new home;Companions=Saç Bağı (marriage) + Turna (longing);Layout=Lattice;Border=Su Yolu: the flow of life, never broken;Dyes=Sinopia Earth;Weaver's Mark=Nazar Bead;Rarity=Legendary", 10800, "46f6bb5b12c66a080d818a8af4defa1188d608488f847cf124c1ce9852be40f2"],
  ["SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "6", "Intent=Abundance;Main Motif=Bereket: plenty and a fruitful home;Companions=Elibelinde (motherhood) + Koçboynuzu (strength);Layout=Great Göl;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Highland Green;Weaver's Mark=None;Rarity=Rare", 8481, "097c72a743ac3a77b4df1b5da8d12601b740253ce64f0ac30031f28b8e85522f"],
  ["SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "7", "Intent=Abundance;Main Motif=Elibelinde: motherhood and fertility;Companions=Bereket (plenty) + Hayat Ağacı (eternity);Layout=Great Göl;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Saffron & Plum;Weaver's Mark=None;Rarity=Rare", 8999, "8bd180e2eba3c0ca5bb1ad211ccc1937594c126fdedc6d41a8a0bec148ea8f55"],
  ["SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "8", "Intent=Protection;Main Motif=Akrep: safety from scorpions and all harm;Companions=Kurt İzi (valour) + Hayat Ağacı (eternity);Layout=Great Göl;Border=Göz Dizisi: a row of eyes that seals the edge from harm;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Uncommon", 8647, "f3fd07a233071c181ca0d5ded7882059d0830a202ef948239c0c986c657d2aa1"],
  ["SampleSeed(8)", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", "9", "Intent=Protection;Main Motif=Akrep: safety from scorpions and all harm;Companions=Nazarlık (warding) + Pıtrak (defence);Layout=Bands;Border=Su Yolu: the flow of life, never broken;Dyes=Sinopia Earth;Weaver's Mark=None;Rarity=Uncommon", 8920, "adc0c04e1dde71a73852ae1d0056c3758ad92f4fab0a321b0d9c38ef42c22a81"],
  ["SampleSeed(9)", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", "10", "Intent=Abundance;Main Motif=Elibelinde: motherhood and fertility;Companions=Koçboynuzu (strength) + Hayat Ağacı (eternity);Layout=Bands;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Walnut & Fleece;Weaver's Mark=None;Rarity=Common", 8244, "0c481a16648768bef2a3de5e6448d1fbf33b0792ac10482d972f946b973b86b7"],
  ["SampleSeed(10)", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", "11", "Intent=Protection;Main Motif=Akrep: safety from scorpions and all harm;Companions=Nazarlık (warding) + Pıtrak (defence);Layout=Great Göl;Border=Muska Dizisi: a belt of triangle amulets;Dyes=Pomegranate;Weaver's Mark=None;Rarity=Uncommon", 8054, "157cfddffcbbeea99170951a35437e1ee6a5b0359d4a7d8bad3a3b1ce4f527e4"],
  ["SampleSeed(11)", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", "12", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Akrep (safety) + Elibelinde (motherhood);Layout=Mihrab;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Uncommon", 9724, "152b94c8ea254fe938a540b3ecc2fdd1f4192abb23685ccdb12f920b32cbb781"],
  ["SampleSeed(12)", "0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "", "13", "Intent=Wish;Main Motif=Turna: love, longing and news from afar;Companions=Saç Bağı (marriage) + Koçboynuzu (strength);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Walnut & Fleece;Weaver's Mark=Nazar Bead;Rarity=Rare", 8659, "8ac5b6337c5b30c10ba799449d1dc26b749904a3db6e8a51b3ceea27576f0873"],
  ["SampleSeed(13)", "32eee930a11b6411215ec69958c8a7a6ef13c645641c9f2d347ac98886b3c56c", "", "14", "Intent=Protection;Main Motif=Akrep: safety from scorpions and all harm;Companions=Muska (talisman) + Bereket (plenty);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Pomegranate;Weaver's Mark=None;Rarity=Common", 8955, "28b707b294f0799e37d1154c55f6fe690d3b478145365d57f1e9c66d77a6cb8d"],
  ["SampleSeed(14)", "1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed", "", "15", "Intent=Protection;Main Motif=Kurt İzi: guarding the flock; courage;Companions=Muska (talisman) + Pıtrak (defence);Layout=Three Göls;Border=Muska Dizisi: a belt of triangle amulets;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Common", 9290, "5455fbf8d649624d1d696069e048fd744e3883360062b1a0825cd40f08105ff0"],
  ["SampleSeed(15)", "1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "", "16", "Intent=Abundance;Main Motif=Koçboynuzu: strength, heroism and male fertility;Companions=Hayat Ağacı (eternity) + Turna (longing);Layout=Three Göls;Border=Muska Dizisi: a belt of triangle amulets;Dyes=Night Indigo;Weaver's Mark=None;Rarity=Common", 8915, "0bf534793392f47e95539d1ae4d87557f1fd2235fb2056191ca0eb672e743c06"],
  ["SampleSeed(6950) largest, Lattice", "8b313e9fee39e8ac4f67db634996f22c92016fd740303116a4d463f6e4ff976a", "", "10000", "Intent=Abundance;Main Motif=Hayat Ağacı: immortality and the line that goes on;Companions=Koçboynuzu (strength) + Bukağı (unity);Layout=Lattice;Border=Su Yolu: the flow of life, never broken;Dyes=Pomegranate;Weaver's Mark=None;Rarity=Uncommon", 14680, "3f33d745857266f715b5e27d9533f483b4cc27e361ae376926f880c01586a0ae"],
  ["SampleSeed(4504) largest Bands", "b05495928fa7bcff6b1384610401ce098abfe9f2e9078ea0c02194c9d989a957", "", "4504", "Intent=Protection;Main Motif=Pıtrak: a thorn that wards off evil;Companions=Akrep (safety) + Muska (talisman);Layout=Bands;Border=Göz Dizisi: a row of eyes that seals the edge from harm;Dyes=Pomegranate;Weaver's Mark=None;Rarity=Common", 12086, "a0d44273f38e637c6584443e43334ffdd66374c0137e873c70c48141b48bb766"],
  ["SampleSeed(1043) largest Great Göl", "0a575efa619c7f0491ffce74f19d26dbab94fd7524dca87b09895b7b12fa13a3", "", "1043", "Intent=Protection;Main Motif=Muska: an amulet for luck and safety;Companions=Nazarlık (warding) + Akrep (safety);Layout=Great Göl;Border=Yıldız Dizisi: guiding stars all around;Dyes=Walnut & Fleece;Weaver's Mark=None;Rarity=Uncommon", 11264, "8479525a0874bb5454c90440f0adca02807ffd5d12f8fbde7443befb9942154b"],
  ["SampleSeed(2067) largest Three Göls", "0182a6b1bbc52bfc10fe67cbf8b256e9dbdac978ea10f6ff3459298c2cb8b742", "", "2067", "Intent=Wish;Main Motif=Bukağı: unity; a family never parted;Companions=Yıldız (luck) + Sandık (hope);Layout=Three Göls;Border=Göz Dizisi: a row of eyes that seals the edge from harm;Dyes=Madder & Indigo;Weaver's Mark=Nazar Bead;Rarity=Rare", 11234, "49a04a700bc108cfe897231996a55976b87e4598265d93048d73ef6d704ae66a"],
  ["SampleSeed(9441) largest Mihrab", "0f957d1a4954d7c4426a4f941570951f5c16208e638c5c6bd424ccdc4b90a6b5", "", "9441", "Intent=Strength;Main Motif=Koçboynuzu: strength, heroism and male fertility;Companions=Akrep (safety) + Nazarlık (warding);Layout=Mihrab;Border=Göz Dizisi: a row of eyes that seals the edge from harm;Dyes=Night Indigo;Weaver's Mark=None;Rarity=Uncommon", 11100, "2367ac1284190014c7244b00f1ecbd591bba782643ad207e680d806c555a087a"],
  ["SampleSeed(38) On the Loom", "14fd6428a6c61e9ebb11f64652dbf72bf7b6abdd028ec2831c35e18a8d081ee8", "", "38", "Intent=Abundance;Main Motif=Bereket: plenty and a fruitful home;Companions=Koçboynuzu (strength) + Hayat Ağacı (eternity);Layout=Mihrab;Border=Su Yolu: the flow of life, never broken;Dyes=Saffron & Plum;Weaver's Mark=On the Loom;Rarity=Mythic", 9255, "22f645c343bc4147b2c16f75a9e443f3be85ba6813437ac7ba57ff899f2e1a26"],
  ["SampleSeed(187) Nazar Bead + On the Loom", "92ecde47c1869c076d7448e29dbb2c4bec6d013212e83a8a2784c990aad4eaad", "", "777", "Intent=Strength;Main Motif=Yıldız: happiness, luck and guidance;Companions=Koçboynuzu (strength) + Kurt İzi (valour);Layout=Lattice;Border=Göz Dizisi: a row of eyes that seals the edge from harm;Dyes=Night Indigo;Weaver's Mark=Nazar Bead + On the Loom;Rarity=Mythic", 12242, "67003c5b1cbe2ff51c5428c50b8ad115b83fd0e6909457b4996c56fdf21d3bb6"],
  ["SampleSeed(245) Mythic", "18e284f47eb3ccdd765bb4c044c872c7e329bc4a139a8a1c14a90e9d962190b5", "", "8191", "Intent=Abundance;Main Motif=Hayat Ağacı: immortality and the line that goes on;Companions=Koçboynuzu (strength) + Bereket (plenty);Layout=Mihrab;Border=Yıldız Dizisi: guiding stars all around;Dyes=Saffron & Plum;Weaver's Mark=Nazar Bead;Rarity=Mythic", 9621, "0b98c55f954d4ccd5a732e52acdef1273f438e3d235290286c68dbd8fdcd22a9"],
  ["empty seed", "", "", "1", "Intent=Abundance;Main Motif=Koçboynuzu: strength, heroism and male fertility;Companions=Bereket (plenty) + Yıldız (luck);Layout=Great Göl;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Uncommon", 9021, "4ab2b8752e6ae2cb7bfeab6de69d8d1cfe334cc5fcc46da19a5657326a75ff66"],
  ["non-hex seed", "çü|kilim", "", "2", "Intent=Protection;Main Motif=Akrep: safety from scorpions and all harm;Companions=Nazarlık (warding) + Muska (talisman);Layout=Three Göls;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Saffron & Plum;Weaver's Mark=None;Rarity=Uncommon", 9902, "2f4a6197da7c3ce425b5226a96f8fbbbca7c98f02af5a3589369643a8638a3e7"],
  ["tokenID 16383 (all ones)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "16383", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Muska (talisman) + Saç Bağı (marriage);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Common", 9849, "642838f7c91fc7eca43a407ca88afe9c3eec73a8802bff6cdb0ef879bf8c2e6b"],
  ["tokenID 16384 wraps to 0", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "16384", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Muska (talisman) + Saç Bağı (marriage);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Common", 9845, "ec5cfc5030cf15080df65a60112e9b4e7960e39e7d50f7b51361b8eaac0878c2"],
  ["tokenID not a number", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "c/7", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Muska (talisman) + Saç Bağı (marriage);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Common", 9845, "ec5cfc5030cf15080df65a60112e9b4e7960e39e7d50f7b51361b8eaac0878c2"],
  ["tokenID empty", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Muska (talisman) + Saç Bağı (marriage);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Common", 9845, "ec5cfc5030cf15080df65a60112e9b4e7960e39e7d50f7b51361b8eaac0878c2"],
  ["tokenID leading zeros", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "0042", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Muska (talisman) + Saç Bağı (marriage);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Common", 9848, "8c86b2a95d3fa77c42f2f546f3bea86e13b44a5859736be8c9c16493ac55f1f9"],
  ["params Protection Mihrab Night Indigo", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "{\"intent\":\"Protection\",\"layout\":\"Mihrab\",\"dyes\":\"Night Indigo\"}", "5", "Intent=Protection;Main Motif=Kurt İzi: guarding the flock; courage;Companions=Pıtrak (defence) + Akrep (safety);Layout=Mihrab;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Night Indigo;Weaver's Mark=None;Rarity=Common", 9073, "1aabed48aee53d3340180cac085921e7aa4efa4e2aac591fe578db582e524dc9"],
  ["params Abundance Great Göl Pomegranate", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "{\"intent\":\"Abundance\",\"layout\":\"Great Göl\",\"dyes\":\"Pomegranate\"}", "6", "Intent=Abundance;Main Motif=Elibelinde: motherhood and fertility;Companions=Bereket (plenty) + Hayat Ağacı (eternity);Layout=Great Göl;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Pomegranate;Weaver's Mark=None;Rarity=Common", 8999, "7eb20242812920909119813fa57c5e7bf81a2ed7010da83381565b1f5cc47cdb"],
  ["params Wish Bands Saffron & Plum", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "{\"intent\":\"Wish\",\"layout\":\"Bands\",\"dyes\":\"Saffron & Plum\"}", "7", "Intent=Wish;Main Motif=Sandık: the dowry chest: hope and a new home;Companions=Yıldız (luck) + Pıtrak (defence);Layout=Bands;Border=Göz Dizisi: a row of eyes that seals the edge from harm;Dyes=Saffron & Plum;Weaver's Mark=None;Rarity=Uncommon", 8304, "812441143e8b7e695a32dbf7e1d3ae8b3a9b5fc02c269ae0bdcc7f1b34f58795"],
  ["params Strength Lattice Walnut", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "{\"intent\":\"Strength\",\"layout\":\"Lattice\",\"dyes\":\"Walnut & Fleece\"}", "8", "Intent=Strength;Main Motif=Kurt İzi: guarding the flock; courage;Companions=Akrep (safety) + Koçboynuzu (strength);Layout=Lattice;Border=Su Yolu: the flow of life, never broken;Dyes=Walnut & Fleece;Weaver's Mark=None;Rarity=Common", 10722, "2dba5dc60ca7579b0ea6942dbf438d99d7674bd1e6ce3624410be0e391d3ab6a"],
  ["params layout only Three Göls", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "{\"intent\":\"Seeded\",\"layout\":\"Three Göls\",\"dyes\":\"Seeded\"}", "9", "Intent=Abundance;Main Motif=Elibelinde: motherhood and fertility;Companions=Koçboynuzu (strength) + Hayat Ağacı (eternity);Layout=Three Göls;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Walnut & Fleece;Weaver's Mark=None;Rarity=Common", 7946, "3eb2ba1b2908564a33b2a0022c149f6c0a0dd6be3e761d9172e3226d003073b8"],
  ["params dyes only Sinopia Earth", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "{\"intent\":\"Seeded\",\"layout\":\"Seeded\",\"dyes\":\"Sinopia Earth\"}", "10", "Intent=Protection;Main Motif=Akrep: safety from scorpions and all harm;Companions=Nazarlık (warding) + Pıtrak (defence);Layout=Great Göl;Border=Muska Dizisi: a belt of triangle amulets;Dyes=Sinopia Earth;Weaver's Mark=None;Rarity=Uncommon", 8054, "60f551cbf5a108cc465d7b8eec2ec70da1f48b41b404fb851b80724c9e20b077"],
];

const byteLength = (s: string) => new TextEncoder().encode(s).length;

describe("kilim v2 TypeScript port", () => {
  it.each(GOLDEN)("matches the Gno engine byte for byte: %s", async (_name, seed, params, tid, traits, len, hash) => {
    expect(validateKilimV2Params(params)).toBe(true);
    expect(kilimV2TraitString(seed, params)).toBe(traits);
    const svg = kilimV2Svg(seed, params, tid);
    expect(byteLength(svg)).toBe(len);
    expect(await sha256Hex(svg)).toBe(hash);
  });

  it("uses the platform's sample seeds", async () => {
    expect(await sha256Hex("art|engine-sample|v1")).toBe(GOLDEN[0]![1]);
    for (let i = 0; i < 16; i++) expect(await sha256Hex(`art|sample|v1|${i}`)).toBe(GOLDEN[2 + i]![1]);
  });

  it("render() returns the svg and the traits in manifest order", () => {
    const { svg, traits } = render(GOLDEN[0]![1], "", "0");
    expect(svg).toBe(kilimV2Svg(GOLDEN[0]![1]));
    expect(traits.map((t) => t.trait_type)).toEqual([...KILIMV2_TRAIT_TYPES]);
  });

  it("weaves the token number only into the künye band", () => {
    const seed = GOLDEN[5]![1];
    const a = kilimV2Svg(seed, "", "1"), b = kilimV2Svg(seed, "", "2");
    expect(a).not.toBe(b);
    expect(a).toContain("Künye 1.");
    expect(kilimV2Svg(seed, "", "16385")).toBe(a);
    expect(kunyeNumber("0042")).toBe(42);
    expect(kunyeNumber("c/7")).toBe(0);
    expect(kunyeNumber("")).toBe(0);
    expect(kunyeNumber("99999999999999999999999")).toBe(16383);
  });

  it("carries every motif meaning within core's 64-byte trait limit", () => {
    expect(KILIMV2_MOTIFS.length).toBe(14);
    for (const a of KILIMV2_MOTIFS) {
      expect(byteLength(`${a.name}: ${a.meaning}`)).toBeLessThanOrEqual(64);
      for (const b of KILIMV2_MOTIFS) expect(byteLength(`${a.name} (${a.gloss}) + ${b.name} (${b.gloss})`)).toBeLessThanOrEqual(64);
    }
    for (const t of kilimV2TraitList(GOLDEN[0]![1])) expect(byteLength(t.value)).toBeLessThanOrEqual(64);
  });

  it("Studio's canonical defaults are accepted and render like empty params", () => {
    const schema = parseParamsSchema(KILIMV2_PARAMS_SCHEMA);
    expect(schema.ignored).toEqual([]);
    expect(schema.props.map(([k]) => k)).toEqual(["intent", "layout", "dyes"]);
    const canonical = encodeParams(schema, defaults(schema));
    expect(canonical).toBe(KILIMV2_DEFAULT_PARAMS);
    expect(kilimV2Svg(GOLDEN[3]![1], canonical, "3")).toBe(kilimV2Svg(GOLDEN[3]![1], "", "3"));
    const custom = encodeParams(schema, { ...defaults(schema), layout: "Great Göl", dyes: "Madder & Indigo" });
    expect(validateKilimV2Params(custom)).toBe(true);
  });

  it("rejects everything but the canonical form", () => {
    for (const p of ["{}", " ", "x", `{"intent":"Seeded"}`, KILIMV2_DEFAULT_PARAMS + " ",
      `{"intent": "Seeded","layout":"Seeded","dyes":"Seeded"}`,
      `{"layout":"Seeded","intent":"Seeded","dyes":"Seeded"}`,
      `{"intent":"Seeded","layout":"Three Gols","dyes":"Seeded"}`,
      `{"intent":"Seeded","layout":"Seeded","dyes":"Madder \\u0026 Indigo"}`]) {
      expect(validateKilimV2Params(p)).toBe(false);
      expect(() => kilimV2Svg("x", p)).toThrow(/kilimv2: params/);
    }
  });

  it("passes the platform allowlist over 1,200 renders", () => {
    let max = 0;
    const layouts = ["Three Göls", "Great Göl", "Lattice", "Bands", "Mihrab"];
    for (let i = 0; i < 1200; i++) {
      const seed = `allowlist|${i}`;
      const params = i < 1000 ? "" : `{"intent":"Seeded","layout":"${layouts[i % 5]}","dyes":"Seeded"}`;
      const svg = kilimV2Svg(seed, params, String((i * 7919) % 10001));
      expect(svgProblem(svg, KILIMV2_MAX_SVG_BYTES)).toBeNull();
      max = Math.max(max, byteLength(svg));
    }
    expect(max).toBeLessThanOrEqual(16000);
  }, 120_000); // heavy: full-suite runs share the CPU
});
