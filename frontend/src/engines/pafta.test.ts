import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/chain/provenance";
import { svgProblem } from "@/chain/assertSvg";
import { defaults, encodeParams, parseParamsSchema } from "./paramsSchema";
import {
  PAFTA_DEFAULT_PARAMS,
  PAFTA_MAP_BOX,
  PAFTA_PARAMS_SCHEMA,
  PAFTA_SHEETS,
  PAFTA_TRAIT_TYPES,
  paftaMapSeed,
  paftaPlacement,
  paftaSheetSvg,
  paftaSheetTraits,
  paftaStandalonePlace,
  paftaSvg,
  paftaTraitString,
  render,
  sheetCode,
  validatePaftaParams,
} from "./pafta";

/**
 * Golden vectors asserted by the Gno engine's own test
 * (realms/p/art/pafta/v1/pafta_test.gno, TestGoldenVectors):
 * name | seed | params | mapSeed | tile | TraitString | len(SVG) | sha256(SVG).
 * tile -1: a standalone sheet (Render = core.RenderWith); otherwise a placed
 * sheet of that map (core's TokenURI for a Final collection).
 */
const GOLDEN: [string, string, string, string, number, string, number, string][] = [
  ["SampleInput", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "", -1, "Sheet=G11;Terrain=Inland;Relief=Uplands;Settlement=Hamlet;Landmark=None;Palette=Admiralty;Landform=Island;Rarity=Common", 9522, "ecba9be924f2f04fa5d4e05f9b87d32fb5547208b05d8ca36c0fa2ece9a0c4d7"],
  ["SampleInput canonical defaults", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "{\"palette\":\"Seeded\",\"landform\":\"Seeded\"}", "", -1, "Sheet=G11;Terrain=Inland;Relief=Uplands;Settlement=Hamlet;Landmark=None;Palette=Admiralty;Landform=Island;Rarity=Common", 9522, "ecba9be924f2f04fa5d4e05f9b87d32fb5547208b05d8ca36c0fa2ece9a0c4d7"],
  ["SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "", -1, "Sheet=F14;Terrain=Coast;Relief=Hills;Settlement=Town;Landmark=Castle;Palette=Admiralty;Landform=Mainland Coast;Rarity=Rare", 9836, "d4119c3538bd64a34a5c2b4f41928c1207e63359d83d5362da862004572d9e6a"],
  ["SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "", -1, "Sheet=G12;Terrain=Coast;Relief=Hills;Settlement=Hamlet;Landmark=None;Palette=Antique;Landform=Island;Rarity=Common", 11830, "e8b78767acba5bb0b7d1aba588c113ba4f5d8d599e4109a724d9b11a7885685c"],
  ["SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "", -1, "Sheet=I8;Terrain=Inland;Relief=Mountains;Settlement=None;Landmark=Ruins;Palette=Antique;Landform=Mainland Coast;Rarity=Uncommon", 13334, "92ed3baff9bb03fc7719ce0267ed5670a3195c0c8b6f33661885fc7196e112b3"],
  ["SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "", -1, "Sheet=K9;Terrain=Coast;Relief=Uplands;Settlement=Hamlet;Landmark=None;Palette=Atlas;Landform=Archipelago;Rarity=Common", 12946, "388e059f96aed880c0feb83b49e506f6c423147107a39aed7730130c0ce270cf"],
  ["SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "", -1, "Sheet=H1;Terrain=Inland;Relief=High Peaks;Settlement=None;Landmark=None;Palette=Survey;Landform=Inland Sea;Rarity=Uncommon", 15931, "64cb3bf61d660b0395d59f23a4e03f480346ab384ed6ded11b62fd0ca8bd474c"],
  ["SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "", -1, "Sheet=I3;Terrain=Coast;Relief=Hills;Settlement=Hamlet;Landmark=None;Palette=Survey;Landform=Mainland Coast;Rarity=Common", 10059, "84b06602baf53d414831215e98434be065115f0ae4e10075b8c9f677da5eec60"],
  ["SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "", -1, "Sheet=F10;Terrain=Inland;Relief=High Peaks;Settlement=None;Landmark=None;Palette=Survey;Landform=Island;Rarity=Uncommon", 12994, "65224aa473f87c481903e728e8a4b0a7e896ffd7665b0a273352878594eeb031"],
  ["SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "", -1, "Sheet=P5;Terrain=Coast;Relief=Hills;Settlement=Hamlet;Landmark=None;Palette=Admiralty;Landform=Island;Rarity=Common", 11850, "b769c81c645752e46baf252ee0a9bb98eac035e723a4ec2337ef4a024d9e0fd5"],
  ["SampleSeed(8)", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", "", -1, "Sheet=P4;Terrain=Inland;Relief=Mountains;Settlement=None;Landmark=None;Palette=Survey;Landform=Mainland Coast;Rarity=Common", 11532, "2390cf6642fb841043c73c878aa6477e72d175e72280a14e8fb3410294e2a773"],
  ["SampleSeed(9)", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", "", -1, "Sheet=F7;Terrain=Coast;Relief=Uplands;Settlement=Village;Landmark=Treasure;Palette=Survey;Landform=Archipelago;Rarity=Legendary", 9350, "f5af314192453f3f27fa5a1f7ef15445602eda2bbfa4d1995d1876465ef48da1"],
  ["SampleSeed(10)", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", "", -1, "Sheet=B8;Terrain=Coast;Relief=Uplands;Settlement=Hamlet;Landmark=Lighthouse;Palette=Admiralty;Landform=Inland Sea;Rarity=Rare", 13612, "dd27f09af9e6c8954280af8e17a47f258140d1d81aa1fdaf3f6f8cd7b2a35643"],
  ["SampleSeed(11)", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", "", -1, "Sheet=K7;Terrain=Coast;Relief=Hills;Settlement=Hamlet;Landmark=None;Palette=Antique;Landform=Island;Rarity=Common", 11801, "f09614970ba6f3eec11ac7503961ff624897f52f771d3d367ca765ca2002e5f9"],
  ["SampleSeed(12)", "0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "", "", -1, "Sheet=H1;Terrain=Coast;Relief=Hills;Settlement=Village;Landmark=None;Palette=Atlas;Landform=Island;Rarity=Common", 13671, "4164ea367b0cfa18d63f8ee3e8d42fc9623c7b9616dd7077721f395f74fc63f4"],
  ["SampleSeed(9885) largest standalone", "1b168e54b3a778f39ff7112b30db417e44ad7cea96b104260a3579131c28552b", "", "", -1, "Sheet=B13;Terrain=Coast;Relief=High Peaks;Settlement=Town;Landmark=Castle;Palette=Admiralty;Landform=Inland Sea;Rarity=Legendary", 18224, "2e43a3f35026279036d722e5997431a1e7bd8d130d2ef13f8e22447ec14c4fb5"],
  ["empty seed", "", "", "", -1, "Sheet=P7;Terrain=Inland;Relief=Mountains;Settlement=Village;Landmark=None;Palette=Survey;Landform=Inland Sea;Rarity=Common", 12759, "d88234dc883e809835baeab8d9c11bff2c9e4903b47247eb69d4dd07849e8a89"],
  ["non-hex seed", "çü|pafta", "", "", -1, "Sheet=G15;Terrain=Coast;Relief=Hills;Settlement=Hamlet;Landmark=Lighthouse;Palette=Survey;Landform=Island;Rarity=Uncommon", 14068, "2bc78c2440cb46b7afbf2e5109b0ac21899199e298ffd98b11db75a31dd8c5d1"],
  ["params 0", "28c30909594f34018d9decd9b9f14ca37662436bb3b0c3b9f83c683d5fd4984d", "{\"palette\":\"Survey\",\"landform\":\"Island\"}", "", -1, "Sheet=H12;Terrain=Inland;Relief=Uplands;Settlement=Town;Landmark=None;Palette=Survey;Landform=Island;Rarity=Common", 11262, "fdac55b4b1d85f51604035dd047fc5e06b6f50bfae2269254bb6cac6b1e7700b"],
  ["params 1", "98ce77c949cf9a6ed626e99985ba10608acbd2b9d014d313a87ea520358b42a7", "{\"palette\":\"Atlas\",\"landform\":\"Archipelago\"}", "", -1, "Sheet=F6;Terrain=Coast;Relief=Hills;Settlement=Village;Landmark=None;Palette=Atlas;Landform=Archipelago;Rarity=Common", 9469, "9f9b715e634e2c752c21049d7c56f8c56555e108eaf3a74df6af6ae85d2bee42"],
  ["params 2", "22009c6334068f98d368d8e1a1caa6da7845110ff610343774ec975c5739a940", "{\"palette\":\"Admiralty\",\"landform\":\"Mainland Coast\"}", "", -1, "Sheet=D10;Terrain=Inland;Relief=High Peaks;Settlement=None;Landmark=None;Palette=Admiralty;Landform=Mainland Coast;Rarity=Uncommon", 10693, "a715d56bd909e0b8a28ef0542b74e74be232ad3a96c546cb3b0647c5e329c58a"],
  ["params 3", "be286e193e3646c1028f63a4afc23c8f38ceb59af58791b06da303c1871a5da4", "{\"palette\":\"Antique\",\"landform\":\"Inland Sea\"}", "", -1, "Sheet=O9;Terrain=Inland;Relief=Mountains;Settlement=Town;Landmark=None;Palette=Antique;Landform=Inland Sea;Rarity=Uncommon", 9167, "f5419a3f43eb4cd607ed3baa3f62eff9e125b29c70a6bf204cf18069e0f8d5af"],
  ["params 4", "04da7a376ce82a2bba3e9ea112ed17e26f1d38317387bee0519babdbd107ecc7", "{\"palette\":\"Seeded\",\"landform\":\"Inland Sea\"}", "", -1, "Sheet=O4;Terrain=Inland;Relief=Hills;Settlement=Town;Landmark=Castle;Palette=Survey;Landform=Inland Sea;Rarity=Uncommon", 10809, "8b156ecf205ecb46a0e7969fb4ca41923ce39cebb09b5b2d5540aa32f3d0e982"],
  ["params 5", "020f24049a2559522d64e16129393d9a60df1138a98d582b79cb3bda437aea66", "{\"palette\":\"Atlas\",\"landform\":\"Seeded\"}", "", -1, "Sheet=L7;Terrain=Inland;Relief=Uplands;Settlement=Hamlet;Landmark=None;Palette=Atlas;Landform=Island;Rarity=Common", 8851, "be0c541431f6fabf50eac6aff61c74023d700fc9b07d9c38432edce7df03c675"],
  ["placed largest (map 29, B3)", "0a6c4f7913a7bdaa3253ba4d0f19ac31eb8a6d71a9d7be9cfcf8dcc1b3cce9c2", "", "df2b7aa2412a5daf90b7dbb9a15d6566f340e9c20aac78c693e60976515b7406", 18, "Sheet=B3;Terrain=Coast;Relief=Mountains;Settlement=Village;Landmark=None;Palette=Survey;Landform=Mainland Coast;Rarity=Uncommon", 17660, "530330a849ba2ea1b6404f098e42ce84bdde29dc9566edf53df57b007c9e0d65"],
  ["placed cover (map 0, A12)", "93212ed7473b136f0bec7d359449346b03dc15723a65f936a915e1496505d13a", "", "6836640078cfa77b0f7e5134dac006c89c8dcdbca8839e3d579a9e0175ea813b", 11, "Sheet=A12;Terrain=Inland;Relief=Uplands;Settlement=None;Landmark=Windmill;Palette=Survey;Landform=Inland Sea;Rarity=Uncommon", 10784, "062db0ed6b662d8c84c4f27d37d4720d2ea0526e3b2c1ed4cc15e21dbf566ce4"],
  ["placed cover (map 0, C5)", "f881af2024d69aa45ee211c1531e3175acaf2392ad168c00ce57a724b3165264", "", "6836640078cfa77b0f7e5134dac006c89c8dcdbca8839e3d579a9e0175ea813b", 36, "Sheet=C5;Terrain=Coast;Relief=Lowland;Settlement=Hamlet;Landmark=None;Palette=Survey;Landform=Inland Sea;Rarity=Common", 7642, "73819ac71524d4360b4dae92c3cdd56ce932ec2821a0303eb651ce643b9c46fa"],
  ["placed cover (map 0, C14)", "f17f47aab61c181dfc76ce83ce816f71fc1e79a72f36bd7a39a697f02c4cbee5", "", "6836640078cfa77b0f7e5134dac006c89c8dcdbca8839e3d579a9e0175ea813b", 45, "Sheet=C14;Terrain=Coast;Relief=Hills;Settlement=Town;Landmark=Wreck;Palette=Survey;Landform=Inland Sea;Rarity=Rare", 11502, "e07ae66f4c95bd983f4edecd257a43c196622cd26d414d82588e2c8e79fee080"],
  ["placed cover (map 0, D3)", "ae855d513400a4898acb0eeeaa4aa9c861824ac2abd169bed2bac7ea650db0e5", "", "6836640078cfa77b0f7e5134dac006c89c8dcdbca8839e3d579a9e0175ea813b", 50, "Sheet=D3;Terrain=Coast;Relief=Hills;Settlement=Port;Landmark=None;Palette=Survey;Landform=Inland Sea;Rarity=Common", 13255, "a733ad7ff93fb6a7e24b1e6d6a2cccbd298ee45512744642dcddc84e02bafb2d"],
  ["placed cover (map 0, D5)", "f6d3a6b6a6cbddf03d025728022741fde406bb59c8c345679976900dc32778b0", "", "6836640078cfa77b0f7e5134dac006c89c8dcdbca8839e3d579a9e0175ea813b", 52, "Sheet=D5;Terrain=Open Sea;Relief=Shoals;Settlement=None;Landmark=None;Palette=Survey;Landform=Inland Sea;Rarity=Common", 7614, "a0d8501c205836b122a000953027f7eaa494f3db4394f149d637ff851af29566"],
  ["placed cover (map 0, E6)", "e248b8f05f8d651c2456f79a7c92321914c45b1120b25015932652a650e53e3c", "", "6836640078cfa77b0f7e5134dac006c89c8dcdbca8839e3d579a9e0175ea813b", 69, "Sheet=E6;Terrain=Open Sea;Relief=Open Water;Settlement=None;Landmark=None;Palette=Survey;Landform=Inland Sea;Rarity=Common", 5784, "bd44c5c6fa2ec3e42a5a38db34dfe613d758b23bbe365c57d85887d202f9f73c"],
  ["placed cover (map 0, G11)", "3f229a9bbee8fb9fbfe4130d0dfb32c031a9c4206991be291fe4ba568e04daab", "", "6836640078cfa77b0f7e5134dac006c89c8dcdbca8839e3d579a9e0175ea813b", 106, "Sheet=G11;Terrain=Open Sea;Relief=Deep Water;Settlement=None;Landmark=None;Palette=Survey;Landform=Inland Sea;Rarity=Common", 5609, "ed38d4101168d08779e65dc48103bd160700f24e19c615724d2ec09938f2ace0"],
  ["placed cover (map 1, F7)", "2fe663d399468039d8d7da0816953538aed69af20fc63c57744d4af7822f922a", "", "b092bccb52a1e657c2fea53f9f168d2018774b927df8022bb8f8708d063057e9", 86, "Sheet=F7;Terrain=Coast;Relief=Mountains;Settlement=Town;Landmark=Treasure;Palette=Survey;Landform=Island;Rarity=Mythic", 12684, "5c51f62ea47d9335a77f97b2cbcd7f93f0f7d5ef17d0e8bb1c9ee04366db8e9f"],
  ["placed cover (map 6, K10)", "a6c3e2c22ce68273f7d8b8ac360d699adf379cd0a45f6b95d8fc7ea0f7af5dc7", "", "79f11c9ffbf5cb55a5f3506d8cf934e5abe178fdf88bb25ffeb423fbe5c71c47", 169, "Sheet=K10;Terrain=Lake;Relief=Hills;Settlement=Village;Landmark=None;Palette=Antique;Landform=Island;Rarity=Uncommon", 7196, "8033e443347e73fb3635a05d0316b4a396147da19e14a829a01061d29667fbd5"],
  ["placed cover (map 6, O10)", "e686fced2012ed3d25fff841d84f06014b391b7189e241052972e288870faf60", "", "79f11c9ffbf5cb55a5f3506d8cf934e5abe178fdf88bb25ffeb423fbe5c71c47", 233, "Sheet=O10;Terrain=Islet;Relief=Lowland;Settlement=Port;Landmark=None;Palette=Antique;Landform=Island;Rarity=Rare", 9201, "a80e3fadff4055a7a75b8181e12dbe0fcedcdcc560ad97a949a96f843d87adcf"],
];

/** sha256 of Render(SampleInput()): the fingerprint core stores at Register. */
const FINGERPRINT = "ecba9be924f2f04fa5d4e05f9b87d32fb5547208b05d8ca36c0fa2ece9a0c4d7";

/** art.Placement vectors (cid, salt, tid → mapSeed, tile), also in pafta_test.gno. */
const PLACEMENTS: [string, string, number, string, number][] = [
  ["1", "234752ee8cc644aec293d3a21b56754db3edb585654278c4ffd6ee80cab975fb", 1, "775e7e7a91a0903bffa50cef9b7d14d37c7bdbfe4aecd873c4baf4961940eabb", 53],
  ["1", "234752ee8cc644aec293d3a21b56754db3edb585654278c4ffd6ee80cab975fb", 2, "775e7e7a91a0903bffa50cef9b7d14d37c7bdbfe4aecd873c4baf4961940eabb", 230],
  ["1", "234752ee8cc644aec293d3a21b56754db3edb585654278c4ffd6ee80cab975fb", 256, "775e7e7a91a0903bffa50cef9b7d14d37c7bdbfe4aecd873c4baf4961940eabb", 57],
  ["7", "c556e229368ebf0f5288ff71c3bbcf8b5db1cdfdc494d368b216f7d61734716b", 1, "809f692ebae24f9c1438b5016ee38c8b2c9b985e871029445a1bdb058e14b0d2", 218],
  ["7", "c556e229368ebf0f5288ff71c3bbcf8b5db1cdfdc494d368b216f7d61734716b", 128, "809f692ebae24f9c1438b5016ee38c8b2c9b985e871029445a1bdb058e14b0d2", 138],
  ["42", "047f3cd6abf399265e32233063892cbefee7b992dd5861ba197dcb8c6508d85e", 77, "373793e820eb26cd1b76beb8b3b0b9234f2d4c479c740e0ae05a714c92c31da9", 255],
];

/** pafta.gno MaxSVGBytes. */
const MAX_SVG_BYTES = 28672;

const byteLength = (s: string) => new TextEncoder().encode(s).length;
const sampleSeed = (i: number) => sha256Hex(`art|sample|v1|${i}`);
const params = (palette: string, landform: string) => `{"palette":"${palette}","landform":"${landform}"}`;

// --- seam check helpers: real output geometry -------------------------------------

type Pt = [number, number];

/** Absolute subpaths of a path made of M, l (implicit repeats), h and v. */
function subpaths(d: string): Pt[][] {
  const out: Pt[][] = [];
  const re = /([MlhvLHV])|(-?\d+(?:\.\d+)?)/g;
  let cmd = "";
  let x = 0;
  let y = 0;
  const nums: number[] = [];
  const cur = () => out[out.length - 1]!;
  const flush = () => {
    if (cmd === "M") {
      for (let k = 0; k + 1 < nums.length; k += 2) {
        x = nums[k]!;
        y = nums[k + 1]!;
        if (k === 0) out.push([[x, y]]);
        else cur().push([x, y]);
      }
    } else if (cmd === "l") {
      for (let k = 0; k + 1 < nums.length; k += 2) cur().push([(x += nums[k]!), (y += nums[k + 1]!)]);
    } else if (cmd === "h") {
      for (const n of nums) cur().push([(x += n), y]);
    } else if (cmd === "v") {
      for (const n of nums) cur().push([x, (y += n)]);
    }
    nums.length = 0;
  };
  for (const m of d.matchAll(re)) {
    if (m[1]) {
      flush();
      cmd = m[1];
    } else nums.push(Number(m[2]));
  }
  flush();
  return out;
}

interface Layers {
  fills: Map<string, Pt[][]>;
  strokes: Map<string, Pt[][]>;
}

/** The map face's layers, keyed by their paint (identical across one map's sheets). */
function layers(svg: string): Layers {
  const fills = new Map<string, Pt[][]>();
  const strokes = new Map<string, Pt[][]>();
  const defs = svg.slice(0, svg.indexOf("</defs>"));
  const start = svg.indexOf('<g transform="translate(40 96)" clip-path="url(#mc)">');
  let face = svg.slice(start, svg.indexOf('<path d="M40 92.5'));
  const marks = face.indexOf("<g font-family");
  if (marks >= 0) face = face.slice(0, marks); // token marks and soundings stay inside the sheet
  const hi = /<path id="hi" d="([^"]*)"/.exec(defs);
  if (hi) fills.set("hi", subpaths(hi[1]!));
  const k = /<path id="k" d="([^"]*)"/.exec(defs);
  if (k) strokes.set("coast", subpaths(k[1]!));
  for (const m of face.matchAll(/<path d="([^"]*)"([^>]*)>/g)) {
    const attrs = m[2]!;
    if (m[1]!.includes("V")) continue; // the km grid
    (attrs.includes('fill="none"') ? strokes : fills).set(attrs, subpaths(m[1]!));
  }
  return { fills, strokes };
}

/**
 * What a filled layer covers on the line coordinate c == at: the union of
 * the polygon sides lying on it (polygons close implicitly), as merged
 * intervals of the other coordinate.
 */
function coverage(polys: Pt[][] | undefined, c: 0 | 1, at: number): string {
  const iv: [number, number][] = [];
  for (const poly of polys ?? []) {
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k]!;
      const b = poly[(k + 1) % poly.length]!;
      if (a[c] === at && b[c] === at && a[1 - c] !== b[1 - c]) iv.push([Math.min(a[1 - c]!, b[1 - c]!), Math.max(a[1 - c]!, b[1 - c]!)]);
    }
  }
  iv.sort((p, q) => p[0] - q[0]);
  const merged: [number, number][] = [];
  for (const v of iv) {
    const last = merged[merged.length - 1];
    if (last && v[0] <= last[1]) last[1] = Math.max(last[1], v[1]);
    else merged.push([v[0], v[1]]);
  }
  return merged.map((v) => v.join("-")).join(",");
}

/** Stroke vertices strictly inside the strip lo < c < hi, shifted by -shift on c. */
function strip(lines: Pt[][] | undefined, c: 0 | 1, lo: number, hi: number, shift: number): string {
  const out = new Set<string>();
  for (const line of lines ?? []) {
    for (const p of line) {
      if (p[c]! > lo && p[c]! < hi) out.add(c === 0 ? `${p[0] - shift},${p[1]}` : `${p[0]},${p[1] - shift}`);
    }
  }
  return [...out].sort().join(" ");
}

/**
 * Every layer of sheet a meets sheet b (to the right: dir 0, below: dir 1):
 * fills cover exactly the same intervals of the shared edge, strokes have
 * the same vertices in the shared margin strip (the cells both sheets
 * compute).
 */
function seamProblems(a: Layers, b: Layers, dir: 0 | 1, label: string): string[] {
  const M = PAFTA_MAP_BOX.size;
  const c = dir;
  const bad: string[] = [];
  for (const k of new Set([...a.fills.keys(), ...b.fills.keys()])) {
    if (coverage(a.fills.get(k), c, M) !== coverage(b.fills.get(k), c, 0)) bad.push(`${label} fill ${k}`);
  }
  for (const k of new Set([...a.strokes.keys(), ...b.strokes.keys()])) {
    if (strip(a.strokes.get(k), c, M - 20, M + 20, M) !== strip(b.strokes.get(k), c, -20, 20, 0)) bad.push(`${label} stroke ${k}`);
  }
  return bad;
}

describe("pafta TypeScript port", () => {
  it.each(GOLDEN)("matches the Gno engine byte for byte: %s", async (_name, seed, p, mapSeed, tile, traits, len, hash) => {
    expect(validatePaftaParams(p)).toBe(true);
    const place = tile < 0 ? paftaStandalonePlace(seed, p) : { mapSeed, tile };
    if (tile < 0) expect(place.mapSeed).toBe(seed);
    expect(paftaTraitString(seed, p, place)).toBe(traits);
    const svg = tile < 0 ? paftaSvg(seed, p) : paftaSheetSvg(seed, p, place);
    expect(byteLength(svg)).toBe(len);
    expect(await sha256Hex(svg)).toBe(hash);
  });

  it("uses the platform's sample seeds and pins the fingerprint", async () => {
    expect(await sha256Hex("art|engine-sample|v1")).toBe(GOLDEN[0]![1]);
    for (let i = 0; i <= 7; i++) expect(await sampleSeed(i)).toBe(GOLDEN[2 + i]![1]);
    expect(await sha256Hex(paftaSvg(GOLDEN[0]![1]))).toBe(FINGERPRINT);
  });

  it("render() returns the svg and the traits in manifest order", () => {
    const { svg, traits } = render(GOLDEN[0]![1], "");
    expect(svg).toBe(paftaSvg(GOLDEN[0]![1]));
    expect(traits.map((t) => t.trait_type)).toEqual([...PAFTA_TRAIT_TYPES]);
    expect(traits.map((t) => `${t.trait_type}=${t.value}`).join(";")).toBe(GOLDEN[0]![5]);
  });

  it("Studio's canonical defaults are accepted and render like empty params", () => {
    const schema = parseParamsSchema(PAFTA_PARAMS_SCHEMA);
    expect(schema).not.toBeNull();
    const enc = encodeParams(schema!, defaults(schema!));
    expect(enc).toBe(PAFTA_DEFAULT_PARAMS);
    expect(validatePaftaParams(enc)).toBe(true);
    for (let i = 0; i < 3; i++) {
      const seed = GOLDEN[2 + i]![1];
      expect(paftaSvg(seed, enc)).toBe(paftaSvg(seed, ""));
    }
  });

  it("rejects everything but the canonical form", () => {
    for (const p of ["Seeded", "Survey", "Atlas", "Admiralty", "Antique"]) {
      for (const l of ["Seeded", "Island", "Archipelago", "Mainland Coast", "Inland Sea"]) expect(validatePaftaParams(params(p, l))).toBe(true);
    }
    for (const bad of [
      "{}", " ", "x", "null", `{"palette":"Seeded"}`, `{"landform":"Seeded","palette":"Seeded"}`,
      params("seeded", "Seeded"), params("Seeded", "Coast"), PAFTA_DEFAULT_PARAMS + " ", ` ${PAFTA_DEFAULT_PARAMS}`,
      `{"palette": "Seeded","landform":"Seeded"}`, `{"palette":"Seeded","landform":"Seeded","x":1}`, `{"palette":"`,
      `{"palette":"Survey","landform":"Island","landform":"Island"}`,
    ]) {
      expect(validatePaftaParams(bad)).toBe(false);
    }
    expect(() => paftaSvg("x", "{}")).toThrow(/pafta: params/);
  });

  it("places tokens exactly like art.Placement (sha256 + Feistel permutation)", async () => {
    for (const [cid, salt, tid, mapSeed, tile] of PLACEMENTS) {
      const p = await paftaPlacement(cid, tid, salt);
      expect(p).toEqual({ mapSeed, tile });
      expect(await paftaMapSeed(cid, salt)).toBe(mapSeed);
    }
    // one collection's 256 tokens take the 256 sheets exactly once
    const seen = new Set<number>();
    for (let tid = 1; tid <= PAFTA_SHEETS; tid++) seen.add((await paftaPlacement("9", tid, "ab".repeat(32))).tile);
    expect(seen.size).toBe(PAFTA_SHEETS);
    await expect(paftaPlacement("9", 0, "ab".repeat(32))).rejects.toThrow(RangeError);
    await expect(paftaPlacement("9", 257, "ab".repeat(32))).rejects.toThrow(RangeError);
  });

  it("before the reveal nothing is derivable: the sheet and the map are functions of the salt", async () => {
    // token 1's sheet over 64 equally likely salts: no sheet is predictable
    const tiles = new Map<number, number>();
    const maps = new Set<string>();
    for (let i = 0; i < 64; i++) {
      const salt = await sha256Hex(`salt|${i}`);
      const p = await paftaPlacement("9", 1, salt);
      tiles.set(p.tile, (tiles.get(p.tile) ?? 0) + 1);
      maps.add(p.mapSeed);
    }
    expect(maps.size).toBe(64);
    expect(tiles.size).toBeGreaterThanOrEqual(48);
    expect(Math.max(...tiles.values())).toBeLessThanOrEqual(4);
    // the token seed only decorates: two seeds on one sheet share the terrain
    const place = { mapSeed: GOLDEN[0]![1], tile: 119 };
    const a = paftaSheetTraits("tok-a", "", place);
    const b = paftaSheetTraits("tok-b", "", place);
    expect([a.Sheet, a.Terrain, a.Relief, a.Palette, a.Landform]).toEqual([b.Sheet, b.Terrain, b.Relief, b.Palette, b.Landform]);
  });

  it("joins every pair of neighbouring sheets (480 edges) for four maps", () => {
    const maps: [string, string][] = [
      ["5e2b0c1a", ""],
      ["seam-island", params("Survey", "Island")],
      ["seam-archipelago", params("Atlas", "Archipelago")],
      ["seam-coast", params("Admiralty", "Mainland Coast")],
      ["seam-inland", params("Antique", "Inland Sea")],
    ];
    for (const [mapSeed, p] of maps) {
      const ls: Layers[] = [];
      for (let t = 0; t < PAFTA_SHEETS; t++) ls.push(layers(paftaSheetSvg(`tok|${mapSeed}|${t}`, p, { mapSeed, tile: t })));
      let edges = 0;
      const bad: string[] = [];
      let crossing = 0;
      let covered = 0;
      for (let t = 0; t < PAFTA_SHEETS; t++) {
        const sx = t % 16;
        const sy = Math.floor(t / 16);
        if (sx < 15) {
          bad.push(...seamProblems(ls[t]!, ls[t + 1]!, 0, `${sheetCode(t)}|${sheetCode(t + 1)}`));
          edges++;
          if (strip(ls[t]!.strokes.get("coast"), 0, 460, 500, 480) !== "") crossing++;
          if ([...ls[t]!.fills.values()].some((f) => coverage(f, 0, 480) !== "")) covered++;
        }
        if (sy < 15) {
          bad.push(...seamProblems(ls[t]!, ls[t + 16]!, 1, `${sheetCode(t)}/${sheetCode(t + 16)}`));
          edges++;
        }
      }
      expect(edges).toBe(480);
      expect(bad).toEqual([]);
      // the check is not vacuous: coastlines and fills really cross the edges
      expect(crossing).toBeGreaterThan(5);
      expect(covered).toBeGreaterThan(30);
    }
  }, 120_000); // heavy: full-suite runs share the CPU

  it("passes the on-chain allowlist on 1,536 renders and stays under MaxSVGBytes", async () => {
    const sizes: number[] = [];
    for (let i = 0; i < 1024; i++) {
      const svg = paftaSvg(await sampleSeed(i));
      expect(svgProblem(svg, MAX_SVG_BYTES)).toBeNull();
      sizes.push(byteLength(svg));
    }
    const pals = ["Survey", "Atlas", "Admiralty", "Antique"];
    const forms = ["Island", "Archipelago", "Mainland Coast", "Inland Sea"];
    for (let t = 0; t < 512; t++) {
      const p = params(pals[t % 4]!, forms[Math.floor(t / 128)]!);
      const svg = paftaSheetSvg(`allow|${t}`, p, { mapSeed: `allow-map|${t >> 8}`, tile: t % 256 });
      expect(svgProblem(svg, MAX_SVG_BYTES)).toBeNull();
      sizes.push(byteLength(svg));
    }
    sizes.sort((x, y) => x - y);
    expect(sizes[sizes.length - 1]).toBeLessThanOrEqual(20000);
    expect(sizes[sizes.length >> 1]).toBeLessThanOrEqual(15000);
  }, 120_000); // heavy: full-suite runs share the CPU

  it("names the sheets A1 … P16", () => {
    expect(sheetCode(0)).toBe("A1");
    expect(sheetCode(15)).toBe("A16");
    expect(sheetCode(16)).toBe("B1");
    expect(sheetCode(255)).toBe("P16");
  });
});
