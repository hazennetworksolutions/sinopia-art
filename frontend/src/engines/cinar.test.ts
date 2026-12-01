import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/chain/provenance";
import { svgProblem } from "@/chain/assertSvg";
import { defaults, encodeParams, parseParamsSchema } from "./paramsSchema";
import {
  CINAR_BLOCKS_PER_DAY,
  CINAR_BLOCKS_PER_SEASON,
  CINAR_BLOCKS_PER_YEAR,
  CINAR_CALENDAR_OFFSET,
  CINAR_DEFAULT_PARAMS,
  CINAR_PARAMS_SCHEMA,
  CINAR_TRAIT_TYPES,
  cinarClock,
  cinarSampleInput,
  cinarSvg,
  cinarTraits,
  cinarTraitString,
  render,
  validateCinarParams,
  type CinarInput,
} from "./cinar";

/** sha256(Render(engine.SampleInput())), = cinar.gno Fingerprint. */
const FINGERPRINT = "95d4922c9f9cdb02ab96e88c1628deb179ebb8d327054ab64d12040b38c00e83";
const MAX_SVG_BYTES = 28_672;

/**
 * Golden vectors asserted unchanged by the Gno engine's own test
 * (realms/p/art/cinar/v1/cinar_test.gno TestGoldenVectors):
 * name | seed | params | mintHeight | lastMoveHeight | moves | height | TraitString | len(SVG) | sha256(SVG).
 */
const GOLDEN: [string, string, string, number, number, number, number, string, number, string][] = [
  ["SampleInput (fingerprint)", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", 1, 1, 0, 1, "Species=Oriental Plane;Setting=Steppe;Season=Summer;Stage=Sapling;Roots=Fresh;Notches=First Owner;Mark=None;Rarity=Common", 4028, "95d4922c9f9cdb02ab96e88c1628deb179ebb8d327054ab64d12040b38c00e83"],
  ["SampleInput canonical defaults", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "{\"species\":\"Seeded\",\"setting\":\"Seeded\"}", 1, 1, 0, 1, "Species=Oriental Plane;Setting=Steppe;Season=Summer;Stage=Sapling;Roots=Fresh;Notches=First Owner;Mark=None;Rarity=Common", 4028, "95d4922c9f9cdb02ab96e88c1628deb179ebb8d327054ab64d12040b38c00e83"],
  ["SampleSeed(0) studio onyx", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", 1, 1, 0, 1060230, "Species=Cypress;Setting=Steppe;Season=Autumn;Stage=Young;Roots=Settled;Notches=First Owner;Mark=None;Rarity=Uncommon", 5078, "a7088e8a4e26168b5a19c636a35b1a09f279bdabb016ba6cbc50dd4d099f9f91"],
  ["SampleSeed(1) studio onyx", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", 1, 1, 0, 1060230, "Species=Oriental Plane;Setting=Hill;Season=Autumn;Stage=Young;Roots=Settled;Notches=First Owner;Mark=None;Rarity=Common", 5736, "c83571c8e8931371e6b0a05ab7a52e6a66fab76ddc3e9adff08b463f7ddec815"],
  ["SampleSeed(2) studio onyx", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", 1, 1, 0, 1060230, "Species=Cypress;Setting=Shore;Season=Autumn;Stage=Young;Roots=Settled;Notches=First Owner;Mark=None;Rarity=Rare", 5289, "1442b7cf0c9d2c6ef2dd3423c7e5f22fc9cd9fab382e54da8880ed4e1f8349bd"],
  ["SampleSeed(3) studio onyx", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", 1, 1, 0, 1060230, "Species=Oriental Plane;Setting=Steppe;Season=Autumn;Stage=Young;Roots=Settled;Notches=First Owner;Mark=None;Rarity=Common", 5699, "a36a0765381333aee9ae20dbb3714fa6a39db587f22276bebb89c1d689e1b8f3"],
  ["SampleSeed(4) studio onyx", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", 1, 1, 0, 1060230, "Species=Judas Tree;Setting=Courtyard;Season=Autumn;Stage=Young;Roots=Settled;Notches=First Owner;Mark=None;Rarity=Common", 5442, "070152115e1d8615d6675cf31a8e52efb095759fb32043dbe9c208c021242aaf"],
  ["SampleSeed(5) studio onyx", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", 1, 1, 0, 1060230, "Species=Olive;Setting=Steppe;Season=Autumn;Stage=Young;Roots=Settled;Notches=First Owner;Mark=None;Rarity=Common", 4631, "0b02e7e6787efbb44808fee3aff145ec7a24ae795023f9865a13e8890784e39a"],
  ["SampleSeed(6) studio onyx", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", 1, 1, 0, 1060230, "Species=Olive;Setting=Hill;Season=Autumn;Stage=Young;Roots=Settled;Notches=First Owner;Mark=None;Rarity=Common", 4703, "4b8f2017bee6ee5e5ee1a5bd902ea00edf87de0388e21a7a1533d6bca4163288"],
  ["SampleSeed(7) studio onyx", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", 1, 1, 0, 1060230, "Species=Oriental Plane;Setting=Shore;Season=Autumn;Stage=Young;Roots=Settled;Notches=First Owner;Mark=None;Rarity=Uncommon", 5796, "a3fb4cea322e6c2cd3e3abc63618d9a1c47314547e27f24b7041275549eb7f83"],
  ["gnoland-1 11 Nov 2026 young", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", 1000000, 1300000, 2, 1480355, "Species=Oriental Plane;Setting=Steppe;Season=Autumn;Stage=Sapling;Roots=Fresh;Notches=2-4 Notches;Mark=None;Rarity=Common", 6143, "a5f78c781e53cab7b70ca0986150305794e0ad176a53535ad8226ab40a86aae9"],
  ["sapling day 0 summer", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", 42901000, 42901000, 1, 42901000, "Species=Olive;Setting=Courtyard;Season=Summer;Stage=Sapling;Roots=Fresh;Notches=1 Notch;Mark=White Tree;Rarity=Legendary", 4231, "28f05b2c27e33251e5da5bfe4ffe94e84f47882ac68702957719148ef53b6639"],
  ["sapling summer", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", 42421000, 42661000, 2, 42901000, "Species=Oriental Plane;Setting=Hill;Season=Summer;Stage=Sapling;Roots=Fresh;Notches=2-4 Notches;Mark=None;Rarity=Common", 4873, "36efa591d28624783d185007123fb5752bed82dc2b3ec5811585b3ebdd4181df"],
  ["young summer", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", 40501000, 41701000, 3, 42901000, "Species=Oriental Plane;Setting=Steppe;Season=Summer;Stage=Young;Roots=Settled;Notches=2-4 Notches;Mark=None;Rarity=Common", 5457, "6c3a57d5b81d8747c23d3d30fc86bdbd85a61fa4a11ab53f3e6b2de209239189"],
  ["mature summer", "0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "", 33301000, 38101000, 0, 42901000, "Species=Judas Tree;Setting=Shore;Season=Summer;Stage=Mature;Roots=Deep;Notches=First Owner;Mark=None;Rarity=Uncommon", 6921, "5ebe4f6b4125b22125a167825f9cd805f573fe92a22e37c74ca2e7ed7056cf8b"],
  ["venerable summer", "32eee930a11b6411215ec69958c8a7a6ef13c645641c9f2d347ac98886b3c56c", "", 21301000, 32101000, 1, 42901000, "Species=Oriental Plane;Setting=Shore;Season=Summer;Stage=Venerable;Roots=Ancient;Notches=1 Notch;Mark=None;Rarity=Uncommon", 19517, "ac12086276bdb647e28d496e763102be2b270e1ef1e89df38e534b48aa647e3d"],
  ["full grown summer", "1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed", "", -5099000, 18901000, 2, 42901000, "Species=Oriental Plane;Setting=Steppe;Season=Summer;Stage=Venerable;Roots=Ancient;Notches=2-4 Notches;Mark=None;Rarity=Common", 19462, "92c868bcd801f2a8d1e76a74de737cd11321e46cae833ef7992b0af0694f3d10"],
  ["season 0 prog 50 old", "1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "", 18125500, 27725500, 1, 39725500, "Species=Olive;Setting=Hill;Season=Spring;Stage=Venerable;Roots=Ancient;Notches=1 Notch;Mark=Wish Tree;Rarity=Rare", 15770, "88366f3844daa538a4736a25e6f046021e505dd1c7967f7c184fa36df45952c8"],
  ["season 0 prog 600 old", "c37e1cddcc034ea6c73456b2a6daeb7cce67646d79347496705c293496ee136d", "", 19330000, 28930000, 1, 40930000, "Species=Cypress;Setting=Steppe;Season=Spring;Stage=Venerable;Roots=Ancient;Notches=1 Notch;Mark=None;Rarity=Uncommon", 21117, "52e3cf974a42eb35511a55ef0dfd6ad5f4ea07d2ca69bf4a4a76a11eed0135f3"],
  ["season 1 prog 50 old", "33f6c84f653aa24ec8f247735227a589b4939ea53f3b50710769be1ccc41f879", "", 20315500, 29915500, 1, 41915500, "Species=Judas Tree;Setting=Shore;Season=Summer;Stage=Venerable;Roots=Ancient;Notches=1 Notch;Mark=White Tree;Rarity=Mythic", 18992, "a66f2cb3f42e47937eee1641d24995408048a39b91dc35d5efd3e38409d41f15"],
  ["season 1 prog 600 old", "8c0ab932c489309f4dc7a593a940efa721f93f9e4fcef6fcd2fa78b3af779985", "", 21520000, 31120000, 1, 43120000, "Species=Oriental Plane;Setting=Shore;Season=Summer;Stage=Venerable;Roots=Ancient;Notches=1 Notch;Mark=None;Rarity=Uncommon", 19991, "9a87085f36c8d1e2627b36db4330af8f7c0bfcc5eb09651e77136b371a49f34c"],
  ["season 2 prog 50 old", "ba0898c003011625a8692aef284da3f819c56eb7e61bee27f3db9e52559f0dba", "", 22505500, 32105500, 1, 44105500, "Species=Cypress;Setting=Shore;Season=Autumn;Stage=Venerable;Roots=Ancient;Notches=1 Notch;Mark=None;Rarity=Rare", 21094, "d01ec86fd82c531cd3de7d3571fe420f80f8db145011ebf00560734939b81e7a"],
  ["season 2 prog 600 old", "424e11b99459641ed622c20ad371c6c4efc89b099cd853db99411759b5bda660", "", 23710000, 33310000, 1, 45310000, "Species=Oriental Plane;Setting=Shore;Season=Autumn;Stage=Venerable;Roots=Ancient;Notches=1 Notch;Mark=None;Rarity=Uncommon", 18270, "94aef800eaf7262e0e3c86677ab95c65559a8c7593d88297dadde673204365a9"],
  ["season 3 prog 50 old", "639779c3d3beae79b82e8a54be865421db0944cc773788a52c1b409fbc7d7d32", "", 24695500, 34295500, 1, 46295500, "Species=Judas Tree;Setting=Courtyard;Season=Winter;Stage=Venerable;Roots=Ancient;Notches=1 Notch;Mark=None;Rarity=Common", 12806, "113724914554f4a9a395d974e79ce75ec7a0bd9f3a709658ce177fe0b942a4c8"],
  ["season 3 prog 600 old", "43d57e604735d028148790893dcdc76ab13fc06ea24dd1f4a043af1704f79515", "", 25900000, 35500000, 1, 47500000, "Species=Olive;Setting=Shore;Season=Winter;Stage=Venerable;Roots=Ancient;Notches=1 Notch;Mark=None;Rarity=Uncommon", 18811, "2d1203a97130c3e32862e9fbdb7fb2940371d68642def3d1f36127d3302a7df4"],
  ["Oriental Plane season 0", "b95b61db082596c271ec4ac610f527d85856ca0ff462b1284a86228d914ba646", "{\"species\":\"Oriental Plane\",\"setting\":\"Seeded\"}", 23473000, 33073000, 3, 40273000, "Species=Oriental Plane;Setting=Steppe;Season=Spring;Stage=Mature;Roots=Deep;Notches=2-4 Notches;Mark=None;Rarity=Common", 19704, "c8e396040f63f42824e5cc42804e200803bae51ed3730f85d894c1b28a67d092"],
  ["Oriental Plane season 2", "9e5d67e3fc44c83823d02b847361689b0b149aa71ba405af82224ed6405e5e3a", "{\"species\":\"Oriental Plane\",\"setting\":\"Seeded\"}", 27853000, 37453000, 3, 44653000, "Species=Oriental Plane;Setting=Courtyard;Season=Autumn;Stage=Mature;Roots=Deep;Notches=2-4 Notches;Mark=None;Rarity=Common", 21858, "cce14b917026678c4ecf7d1988cf5e94dbc27582873fed09d9462980357395cd"],
  ["Olive season 0", "caf22330a6a9d3773b883c3b7d4945d05b33757ec58a5fcc95b89de114d7ff0b", "{\"species\":\"Olive\",\"setting\":\"Seeded\"}", 23473000, 33073000, 3, 40273000, "Species=Olive;Setting=Hill;Season=Spring;Stage=Mature;Roots=Deep;Notches=2-4 Notches;Mark=None;Rarity=Common", 14070, "ffcd008b7893ab8efb49c616e800500a878ee12083a5fe1a4bcc3385ec78129d"],
  ["Olive season 2", "ef9201ac7e6c6cef8d9e510289b1ca1ce61e7b5a98221204a1b12ec44184aebb", "{\"species\":\"Olive\",\"setting\":\"Seeded\"}", 27853000, 37453000, 3, 44653000, "Species=Olive;Setting=Hill;Season=Autumn;Stage=Mature;Roots=Deep;Notches=2-4 Notches;Mark=Lightning Scar;Rarity=Rare", 15311, "84e1cc84f3108368a430a1b8dfcfd3fb7ba0f0cac15f4a67652ed74e51e519fa"],
  ["Judas Tree season 0", "1cbc0ba211162e43c2c3118d17d878adbb5da553902bb5b05d27f543f48495c4", "{\"species\":\"Judas Tree\",\"setting\":\"Seeded\"}", 23473000, 33073000, 3, 40273000, "Species=Judas Tree;Setting=Hill;Season=Spring;Stage=Mature;Roots=Deep;Notches=2-4 Notches;Mark=None;Rarity=Common", 13095, "300c8596ad37d65f9e24cdd5c6ee4265595f591e3a5f7221d9e581d5a4a556c3"],
  ["Judas Tree season 2", "dee3ece75b165930f6a9f2018ee37af6007df59ffef1f8d0012627e93e413eea", "{\"species\":\"Judas Tree\",\"setting\":\"Seeded\"}", 27853000, 37453000, 3, 44653000, "Species=Judas Tree;Setting=Courtyard;Season=Autumn;Stage=Mature;Roots=Deep;Notches=2-4 Notches;Mark=None;Rarity=Common", 16169, "64d8248f2774122b614e0416f7403bd141a42ea05dd923794cac01651c8428b7"],
  ["Cypress season 0", "e21cc06976ccc5007bf52d6e63c80bb03660b6c269081ae52f9c6efa660a65a9", "{\"species\":\"Cypress\",\"setting\":\"Seeded\"}", 23473000, 33073000, 3, 40273000, "Species=Cypress;Setting=Hill;Season=Spring;Stage=Mature;Roots=Deep;Notches=2-4 Notches;Mark=None;Rarity=Common", 24091, "88539a1599f3064cb00240e79a7522839f2e61ac1b542e37ff772598c86d2e95"],
  ["Cypress season 2", "46e0b8c1dbbc59bb2736e3d25f37a067930e0926a2e64cd25240ff6d77a45c95", "{\"species\":\"Cypress\",\"setting\":\"Seeded\"}", 27853000, 37453000, 3, 44653000, "Species=Cypress;Setting=Steppe;Season=Autumn;Stage=Mature;Roots=Deep;Notches=2-4 Notches;Mark=None;Rarity=Common", 23782, "7e93ddb1396a8ef0b178954ef4babc3af99d238bb2d4860238710ec20b082f5c"],
  ["setting Hill winter", "08e80cc79d3977b832717f4c82fd93db4c2c02f1a75bca0f098890196fc17169", "{\"species\":\"Seeded\",\"setting\":\"Hill\"}", 27862000, 27862000, 0, 47062000, "Species=Olive;Setting=Hill;Season=Winter;Stage=Venerable;Roots=Ancient;Notches=First Owner;Mark=Lightning Scar;Rarity=Rare", 17646, "6b8331299bf143d9370672e82d4fa5cf4fc585746f30d7cefea3c103879677c3"],
  ["setting Courtyard winter", "785a8f7420c81a92e5f6ac303ed4dc744573b03b0ba5f611ec021de7b49f7c55", "{\"species\":\"Seeded\",\"setting\":\"Courtyard\"}", 27862000, 27862000, 0, 47062000, "Species=Oriental Plane;Setting=Courtyard;Season=Winter;Stage=Venerable;Roots=Ancient;Notches=First Owner;Mark=None;Rarity=Common", 15084, "54b267fd561468ff06575b65417c9710b582e64ef49601fabfca50eaaa0bf5e1"],
  ["setting Shore winter", "43c853eed0161359b470880cb6440fecc583c3913bc7a8aade1f2eadfade9406", "{\"species\":\"Seeded\",\"setting\":\"Shore\"}", 27862000, 27862000, 0, 47062000, "Species=Cypress;Setting=Shore;Season=Winter;Stage=Venerable;Roots=Ancient;Notches=First Owner;Mark=Lightning Scar;Rarity=Rare", 21207, "0c2fea075a5da30e16c8b878742d3718c0c24c6b82dee43e901ccf92af650843"],
  ["setting Steppe winter", "bcb592f9ab2bec3da0594139c01cbb9de450745b76c527ce31acc9489cd0fd2f", "{\"species\":\"Seeded\",\"setting\":\"Steppe\"}", 27862000, 27862000, 0, 47062000, "Species=Cypress;Setting=Steppe;Season=Winter;Stage=Venerable;Roots=Ancient;Notches=First Owner;Mark=None;Rarity=Uncommon", 20793, "77a39e8a087df9ef3fd4dafdcb4b44d4461eaa476a6e3da16ec57bb846a353d2"],
  ["many transfers just sold", "8b31068416e394bebf800586c88b0c01c011b151ce62c22250fc8ffca08e31b6", "", 18244000, 42243999, 250, 42244000, "Species=Oriental Plane;Setting=Hill;Season=Summer;Stage=Venerable;Roots=Fresh;Notches=10+ Notches;Mark=None;Rarity=Common", 19821, "115707c492ec0cad14a2db7d720e95d88363d72d0e44d49aeb5352195469bfb5"],
  ["first owner 3 years nest", "ad1508ca9e98fcf620a8c31d174aaeaffd0c5f1b4822d8bda2feaf3d2e5ee519", "", 13435000, 13435000, 0, 39835000, "Species=Oriental Plane;Setting=Steppe;Season=Spring;Stage=Venerable;Roots=Ancient;Notches=First Owner;Mark=None;Rarity=Common", 15639, "86df2d1a5b373fafb257601dc79fd6c526ba6c81a7a951351b06ba7f78b91117"],
  ["moves at u32 max", "9df358ae607358d208ab0eb7ad5deb9a847fa7e719013c02d10891b3ae1eef93", "", 36367000, 45727000, 4294967295, 45967000, "Species=Judas Tree;Setting=Hill;Season=Autumn;Stage=Mature;Roots=Fresh;Notches=10+ Notches;Mark=None;Rarity=Common", 7574, "a4d408236458d5aa5c526a795ce213cb4802a2abf38f8e83bd76e60100ca3aaa"],
  ["Lightning Scar SampleSeed(26)", "ef9201ac7e6c6cef8d9e510289b1ca1ce61e7b5a98221204a1b12ec44184aebb", "", 21739000, 42139000, 6, 43339000, "Species=Judas Tree;Setting=Hill;Season=Summer;Stage=Venerable;Roots=Settled;Notches=5-9 Notches;Mark=Lightning Scar;Rarity=Rare", 18593, "c9468ffa2ddf343cbba56d439707fe36685dbffb7f0f07d24b6bed6f254fcf39"],
  ["Wish Tree SampleSeed(15)", "1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "", 21739000, 42139000, 6, 43339000, "Species=Olive;Setting=Hill;Season=Summer;Stage=Venerable;Roots=Settled;Notches=5-9 Notches;Mark=Wish Tree;Rarity=Rare", 15685, "af08ff42ca6100e215b45c3f43d2640ea609fd863d7c0c4d7766e89e7db937be"],
  ["White Tree SampleSeed(9)", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", 21739000, 42139000, 6, 43339000, "Species=Olive;Setting=Courtyard;Season=Summer;Stage=Venerable;Roots=Settled;Notches=5-9 Notches;Mark=White Tree;Rarity=Legendary", 16694, "d0af09e3368010ba4701558287a61a6ec195aa1b7021b4fdc1b1255ae0242007"],
  ["Wish Tree many owners SampleSeed(15)", "1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "", 26092000, 40372000, 12, 40492000, "Species=Olive;Setting=Hill;Season=Spring;Stage=Mature;Roots=Fresh;Notches=10+ Notches;Mark=Wish Tree;Rarity=Rare", 11232, "52d2e4b60de0766f79eeaa38b1da50153f1a97084b6c190ee8770a83376b4de7"],
  ["worst size SampleSeed(590)", "46e71d56aea8c4429c9ceb2ef773879d133653aa18549288c9c829407d5e764f", "", 17605000, 36805000, 30, 46405000, "Species=Cypress;Setting=Courtyard;Season=Winter;Stage=Venerable;Roots=Ancient;Notches=10+ Notches;Mark=Wish Tree;Rarity=Legendary", 22524, "316064053115217951995e89c11cd435a5f478c6dc013c1640ea8fad427e1b42"],
  ["worst size olive courtyard", "6bed2df9adb143385c1631a015c0051dffb357f1875b91c42f94aecc8f49c055", "{\"species\":\"Olive\",\"setting\":\"Courtyard\"}", 15415000, 34615000, 30, 44215000, "Species=Olive;Setting=Courtyard;Season=Autumn;Stage=Venerable;Roots=Ancient;Notches=10+ Notches;Mark=Wish Tree;Rarity=Rare", 22655, "eca2e13c0d2431a146c8e89b4690f25e9590a8e1df99128dbf1d66db08bd61dd"],
  ["empty seed", "", "", 1, 1, 0, 1, "Species=Olive;Setting=Shore;Season=Summer;Stage=Sapling;Roots=Fresh;Notches=First Owner;Mark=None;Rarity=Uncommon", 4548, "a08cba392bbfceb0ad744947379b9705c07e59b308e9031cb84638b742cf9878"],
  ["non-hex seed", "çü|cinar", "", 100, 200, 1, 3000000, "Species=Olive;Setting=Steppe;Season=Winter;Stage=Young;Roots=Settled;Notches=1 Notch;Mark=None;Rarity=Common", 5004, "6472729b777c9e7d19a5ea41b501821dce94bb9713f371bad42fb30fab653bd3"],
  ["mint above height (clamped)", "1f9aece44a07d3feaa97a51f7e5c5ed289de7d7a5493d4427bbf1147919f8cf2", "", 9000000, 9500000, 2, 5000000, "Species=Oriental Plane;Setting=Shore;Season=Spring;Stage=Sapling;Roots=Fresh;Notches=2-4 Notches;Mark=None;Rarity=Uncommon", 3692, "3b54cae9483bf707f697b9eb6bdc9d7773499eaa13761643b30f72785ad4d6fc"],
  ["last below mint (clamped)", "d2b899bcdd56e9607249182b0ec516b8cfa2e8d44122e87ed5427222f542e1fc", "", 5000000, 10, 2, 20000000, "Species=Olive;Setting=Shore;Season=Winter;Stage=Mature;Roots=Ancient;Notches=2-4 Notches;Mark=None;Rarity=Uncommon", 11235, "97e26756acc94a6efcbaebe34db50abb1295ba7797f87831639ea0b66ab540fd"],
  ["negative and huge inputs", "02c7b8d6ea767f4f520c8bdcc81fd70633689dcd79e3287fc7401c0f8a182c2e", "", -5, -7, -1, 99999999999, "Species=Judas Tree;Setting=Shore;Season=Winter;Stage=Venerable;Roots=Ancient;Notches=First Owner;Mark=Wish Tree;Rarity=Legendary", 13204, "fa6a216ffb33f92c004c48400bc96589daab7541bddd3063d5c0b6c2e1335e6c"],
  ["height 0", "733f17c11dde7d08b647aa232b9a2e61f8b8250acd956a9bb61c91ed05024236", "", 0, 0, 0, 0, "Species=Cypress;Setting=Shore;Season=Summer;Stage=Sapling;Roots=Fresh;Notches=First Owner;Mark=None;Rarity=Rare", 4412, "6a9dff648030cdb4e143b230c1e9b990dcb483173dba367ba1cff88fd73418bd"],
];

const byteLength = (s: string) => new TextEncoder().encode(s).length;
const input = (g: (typeof GOLDEN)[number]): CinarInput => ({
  seed: g[1], params: g[2], collectionId: "0", tokenId: "0", mintHeight: g[3], lastMoveHeight: g[4], moves: g[5], height: g[6],
});

describe("cinar TypeScript twin", () => {
  it.each(GOLDEN)("matches the Gno engine byte for byte: %s", async (...g) => {
    expect(validateCinarParams(g[2])).toBe(true);
    const inp = input(g);
    expect(cinarTraitString(inp)).toBe(g[7]);
    const svg = cinarSvg(inp);
    expect(byteLength(svg)).toBe(g[8]);
    expect(await sha256Hex(svg)).toBe(g[9]);
  });

  it("uses the platform's sample input and seeds; the fingerprint is the sample render", async () => {
    expect(await sha256Hex("art|engine-sample|v1")).toBe(GOLDEN[0]![1]);
    for (let i = 0; i <= 7; i++) expect(await sha256Hex(`art|sample|v1|${i}`)).toBe(GOLDEN[2 + i]![1]);
    expect(await sha256Hex(cinarSvg(cinarSampleInput()))).toBe(FINGERPRINT);
  });

  it("render() returns the svg and the traits in manifest order", () => {
    const inp = input(GOLDEN[12]!);
    const { svg, traits } = render(inp);
    expect(svg).toBe(cinarSvg(inp));
    expect(traits.map((t) => t.trait_type)).toEqual([...CINAR_TRAIT_TYPES]);
  });

  it("Studio's canonical defaults are accepted and render like empty params", () => {
    const schema = parseParamsSchema(CINAR_PARAMS_SCHEMA);
    expect(schema.ignored).toEqual([]);
    expect(schema.props.map(([k]) => k)).toEqual(["species", "setting"]);
    const canonical = encodeParams(schema, defaults(schema));
    expect(canonical).toBe(CINAR_DEFAULT_PARAMS);
    const inp = input(GOLDEN[20]!);
    expect(cinarSvg({ ...inp, params: canonical })).toBe(cinarSvg({ ...inp, params: "" }));
    const custom = encodeParams(schema, { ...defaults(schema), species: "Judas Tree", setting: "Shore" });
    expect(validateCinarParams(custom)).toBe(true);
    expect(cinarTraits({ ...inp, params: custom }).Species).toBe("Judas Tree");
  });

  it("rejects everything but the canonical form", () => {
    for (const p of ["{}", " ", "x", "null", `{"species":"}`, `{"species":"Seeded"}`, CINAR_DEFAULT_PARAMS + " ",
      `{"setting":"Seeded","species":"Seeded"}`, `{"species": "Seeded","setting":"Seeded"}`, `{"species":"Oak","setting":"Seeded"}`,
      `{"species":"Seeded","setting":"Seeded","x":1}`, `{"species":"Olive\\"","setting":"Seeded"}`]) {
      expect(validateCinarParams(p)).toBe(false);
      expect(() => cinarSvg({ ...cinarSampleInput(), params: p })).toThrow();
    }
  });

  it("maps chain height to the documented calendar", () => {
    // gnoland-1 height 1,480,355 = 2026-11-11 = day 236 after the spring equinox
    const today = cinarClock({ ...cinarSampleInput(), height: 1_480_355 });
    expect(today.season).toBe(2);
    expect(Math.trunc(((1_480_355 + CINAR_CALENDAR_OFFSET) % CINAR_BLOCKS_PER_YEAR) / CINAR_BLOCKS_PER_DAY)).toBe(236);
    const eq = CINAR_BLOCKS_PER_YEAR * 5 - CINAR_CALENDAR_OFFSET;
    for (let s = 0; s < 4; s++) {
      expect(cinarClock({ ...cinarSampleInput(), height: eq + s * CINAR_BLOCKS_PER_SEASON })).toMatchObject({ season: s, progress: 0 });
      expect(cinarClock({ ...cinarSampleInput(), height: eq + s * CINAR_BLOCKS_PER_SEASON - 1 })).toMatchObject({ season: (s + 3) % 4, progress: 999 });
    }
    // clamps, and bigint heights from a chain read
    expect(cinarClock({ seed: "", mintHeight: 900, lastMoveHeight: 50, moves: -4, height: 500 })).toMatchObject({ mintHeight: 500, lastMoveHeight: 500, moves: 0 });
    expect(cinarClock({ seed: "", mintHeight: -1n, lastMoveHeight: 99_999_999_999n, moves: 2n ** 63n - 1n, height: 99_999_999_999n }))
      .toMatchObject({ height: 4294967295, mintHeight: 0, lastMoveHeight: 4294967295, moves: 4294967295 });
    const n = { seed: "s", mintHeight: 1, lastMoveHeight: 2, moves: 3, height: 4_000_000 };
    expect(cinarSvg({ ...n, mintHeight: 1n, lastMoveHeight: 2n, moves: 3n, height: 4_000_000n })).toBe(cinarSvg(n));
  });

  it("is living: age, holding time, transfers and height all show", () => {
    const base = input(GOLDEN[14]!);
    const svg = cinarSvg(base);
    expect(cinarSvg({ ...base, moves: Number(base.moves) + 1 })).not.toBe(svg);
    expect(cinarSvg({ ...base, lastMoveHeight: Number(base.height) - 1 })).not.toBe(svg);
    expect(cinarSvg({ ...base, height: Number(base.height) + CINAR_BLOCKS_PER_SEASON })).not.toBe(svg);
    expect(cinarSvg({ ...base, collectionId: "9", tokenId: "77" })).toBe(svg);
  });

  it("passes the safe/v2 allowlist twin over 4,000 renders and stays under MaxSVGBytes", async () => {
    const H0 = 40_000_000 - ((40_000_000 + CINAR_CALENDAR_OFFSET) % CINAR_BLOCKS_PER_YEAR);
    let max = 0;
    for (let i = 0; i < 500; i++) {
      const seed = await sha256Hex(`art|sample|v1|${i}`);
      for (let s = 0; s < 4; s++) {
        const h = H0 + s * CINAR_BLOCKS_PER_SEASON + ((i * 7919) % CINAR_BLOCKS_PER_SEASON);
        for (const [age, hold, moves] of [[1200, 400, 30], [(i * 37) % 900, i % 20, i % 7]] as const) {
          const svg = cinarSvg({ seed, mintHeight: h - age * CINAR_BLOCKS_PER_DAY, lastMoveHeight: h - Math.min(age, hold) * CINAR_BLOCKS_PER_DAY, moves, height: h });
          expect(svgProblem(svg, MAX_SVG_BYTES)).toBeNull();
          max = Math.max(max, byteLength(svg));
        }
      }
    }
    expect(max).toBeLessThanOrEqual(MAX_SVG_BYTES);
  }, 120_000);
});
