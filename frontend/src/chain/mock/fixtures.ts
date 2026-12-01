import { chain } from "@/config/chain";
import type { Collection, Engine, Phase } from "../schemas";
import { GENESIS_ENGINE_ID, GENESIS_LOCAL_RECORD, platformEngineId } from "@/engines/studio";
import { CANTIERE_PARAMS_SCHEMA, CANTIERE_TRAIT_TYPES } from "@/engines/cantiere";
import { GIORNATE_PARAMS_SCHEMA, GIORNATE_TRAIT_TYPES } from "@/engines/giornate";
import { KILIM_PARAMS_SCHEMA, KILIM_TRAIT_TYPES } from "@/engines/kilim";
import { RUBRICA_PARAMS_SCHEMA, RUBRICA_TRAIT_TYPES } from "@/engines/rubrica";
import { STRATA_PARAMS_SCHEMA, STRATA_TRAIT_TYPES } from "@/engines/strata";
import { CANTIEREV2_PARAMS_SCHEMA, CANTIEREV2_TRAIT_TYPES } from "@/engines/cantierev2";
import { CINAR_PARAMS_SCHEMA, CINAR_TRAIT_TYPES } from "@/engines/cinar";
import { EBRU_PARAMS_SCHEMA, EBRU_TRAIT_TYPES } from "@/engines/ebru";
import { GIORNATEV2_PARAMS_SCHEMA, GIORNATEV2_TRAIT_TYPES } from "@/engines/giornatev2";
import { KATMAN_PARAMS_SCHEMA, KATMAN_TRAIT_TYPES } from "@/engines/katman";
import { KILIMV2_PARAMS_SCHEMA, KILIMV2_TRAIT_TYPES } from "@/engines/kilimv2";
import { PAFTA_PARAMS_SCHEMA, PAFTA_TRAIT_TYPES } from "@/engines/pafta";
import { RUBRICAV2_PARAMS_SCHEMA, RUBRICAV2_TRAIT_TYPES } from "@/engines/rubricav2";
import { SIMA_PARAMS_SCHEMA, SIMA_TRAIT_TYPES } from "@/engines/sima";
import { STRATAV2_PARAMS_SCHEMA, STRATAV2_TRAIT_TYPES } from "@/engines/stratav2";
import { CONTOUR_SCHEMA } from "./contour";
import { MOCK_UPLOAD_ENGINE_ID } from "./uploads";

/** MOCK DATA — realistic placeholders until the realms are deployed on Onyx. */

export const MOCK_ADDRESSES = [
  "g1c9ghmlhspgnmql8s4vk8u46y43mkd0v4en5d4w",
  "g1zp8rxzkvyg5n63nzjgj869nmjyeta35udgn800",
  "g1688qmqadc0vwqzc5lglhl3qtu3w6eqye4gg4r9",
  "g1fm4su7yv5gsndgsqwxtu6ja2h7qhdqkf459fsf",
  "g13vyhtpqad3r6nzfgdsd8v0kpvaa33ylqdepkz4",
  "g1s6krl5r5s8zhnhjdhqdczxnkw8q2t4de9v6nh0",
  "g1s2kc6uha747y93rqwr60x0dx88mv4ceamsk6h6",
  "g1jdfsght8jw9dvar8p26xkts3j0gupceur2hx59",
  "g1ldyallvth8grf8rrkfsjwgqae7u2r368w2vpxt",
  "g1hh066xcdsxs3ajtsjdpufskyrgcglkmkv7vhd8",
] as const;

/** The demo wallet used for actions in mock mode. */
export const DEMO_ADDRESS = MOCK_ADDRESSES[9];

export const MOCK_USERNAMES: Record<string, string> = {
  [MOCK_ADDRESSES[0]]: "mock_alba",
  [MOCK_ADDRESSES[1]]: "mock_bram",
  [MOCK_ADDRESSES[3]]: "mock_cato",
  [MOCK_ADDRESSES[5]]: "mock_dove",
  [MOCK_ADDRESSES[7]]: "mock_esk",
};

export const CONTOUR_ENGINE_ID = "gno.land/r/mock_bram/mockline/v1";
export const SEDIMENT_ENGINE_ID = "gno.land/r/mock_dove/mockstrata";

/**
 * MOCK registry records of the platform's five ported engines, as core.Engine
 * would return them (manifest text copied from realms/p/art/<name>/v1; the
 * fingerprints are the real sha256 of each sample render, so mock mode runs
 * the same local-trust path as the chain). Author/fee as set by the adapters.
 */
function platformEngine(
  name: string, description: string, paramsSchema: string, traitTypes: readonly string[], maxSVGBytes: number, fingerprint: string, collections = 0,
): Engine {
  const slug = name.toLowerCase();
  return {
    id: platformEngineId(slug),
    pkgPath: `${chain.pkgNamespace}/art/${slug}/v1`,
    manifest: {
      name, version: "1.0.0", description, license: "TBD", author: MOCK_ADDRESSES[0], paramsSchema, traitTypes: [...traitTypes],
      living: false, maxSVGBytes, feeBps: 100,
    },
    status: "unverified", claimed: true, fingerprint, effectiveFeeBps: 100, mutable: false, collections,
  };
}

/**
 * MOCK registry records of the v2 and new engines (docs/engines/integration-2026-11.md), manifest text
 * copied from realms/p/art/<dir>; fingerprints = core's reserved table (the bundled twins' sample render).
 */
function engineV2(
  id: string, artDir: string, name: string, version: string, description: string, paramsSchema: string,
  traitTypes: readonly string[], maxSVGBytes: number, fingerprint: string, living = false,
): Engine {
  return {
    id: platformEngineId(id),
    pkgPath: `${chain.pkgNamespace}/art/${artDir}`,
    manifest: {
      name, version, description, license: "CC-BY-NC-4.0", author: MOCK_ADDRESSES[0], paramsSchema, traitTypes: [...traitTypes],
      living, maxSVGBytes, feeBps: 100, kind: "svg", maxMediaBytes: 0,
    },
    status: "unverified", claimed: true, fingerprint, effectiveFeeBps: 100, mutable: false, collections: 0,
  };
}

const MOCK_ENGINES_V2: Engine[] = [
  engineV2("kilimv2", "kilim/v2", "Kilim · Niyet", "2.0.0",
    "Kilim v2: a flat-woven rug that speaks. Each rug chooses an intent (protection, abundance, a wish or strength) and weaves a main motif and two companions from fourteen Anatolian motif families, each with its traditional meaning, inside a meaningful border. The traits carry the meanings; the token number is woven into the bottom frame in binary.",
    KILIMV2_PARAMS_SCHEMA, KILIMV2_TRAIT_TYPES, 28672, "13ef738418a6f8e586c48431f2e58d0963f7f6efabc98bc74f5400806e4449d6"),
  engineV2("stratav2", "strata/v2", "Strata · Derin Zaman", "2.0.0",
    "Strata v2: a geological plate of an invented earth. A cross-section of textured beds, folded, faulted and cut by dikes, with fossils and the land surface on top, beside the stratigraphic column of the same beds: every formation named and dated. Rare events tell a story: an aquifer, a karst cave, an oil trap, a gold vein, an impact boundary. The token number titles the section.",
    STRATAV2_PARAMS_SCHEMA, STRATAV2_TRAIT_TYPES, 28672, "93c92a8bf12fcdb8ff28c1897c00c6a61806d489cbd48e81aa27ca76076f4f41"),
  engineV2("rubricav2", "rubrica/v2", "Rubrica v2 · Living Language", "2.0.0",
    "Every Rubrica invents a language, an alphabet of twelve to twenty letters and a lexicon of its own words, and writes one leaf of a manuscript in it: justified lines, rubrics, lombards, gilded initials, marginal drawings, and the token's number as the folio.",
    RUBRICAV2_PARAMS_SCHEMA, RUBRICAV2_TRAIT_TYPES, 28672, "94976a6b2ff033d26c685fca5ad8a0feb1023b795a7af7cf84fd6c2d7733959f"),
  engineV2("cantierev2", "cantiere/v2", "Cantiere · Kasaba Dili", "2.0.0",
    "Cantiere v2: an isometric maquette of an imaginary town on a drafting sheet, built from a vocabulary of architecture — gabled houses, towers, domes, a bell tower, arcades, gardens, a fountain square and building sites in red scaffolding — on hill, terrace, courtyard, coast, citadel or ruin plans. The title block carries the token number.",
    CANTIEREV2_PARAMS_SCHEMA, CANTIEREV2_TRAIT_TYPES, 28672, "4f16ecd23307b6f08a518d36adf908cb7d7999d1cb4d62c5cc68ce9b4d4a2c1c"),
  engineV2("giornatev2", "giornate/v2", "Giornate II", "2.0.0",
    "A fresco wall with a real scene, caught mid-work: finished day-patches (giornate) in pigment, the rest still in the red sinopia underdrawing the platform is named after.",
    GIORNATEV2_PARAMS_SCHEMA, GIORNATEV2_TRAIT_TYPES, 28672, "d4e4e9e530cc25a7ecaba21bc44444cd7958b112d6981a7b094883257321f3b1"),
  engineV2("sima", "sima/v1", "Sima", "1.0.0",
    "On-chain portraits printed like a risograph: three misregistered drum inks that overprint, halftone shadows and a one-line nose. Layered traits; the rare ones are print accidents.",
    SIMA_PARAMS_SCHEMA, SIMA_TRAIT_TYPES, 12288, "bbc39e8daf3e8c4501ebb1130b7990d7151b52d4623e2ca3de9eaf2f6633f7cc"),
  engineV2("cinar", "cinar/v1", "Cinar", "1.0.0",
    "A living tree: it grows with the token's age, turns with the chain's seasons and keeps its owners in its bark and roots (one notch per transfer, roots that deepen while it is held).",
    CINAR_PARAMS_SCHEMA, CINAR_TRAIT_TYPES, 28672, "95d4922c9f9cdb02ab96e88c1628deb179ebb8d327054ab64d12040b38c00e83", true),
  engineV2("ebru", "ebru/v1", "Ebru", "1.0.0",
    "Turkish paper marbling computed on chain: every drop of paint pushes the paint already floating, then the stylus and the comb drag it. Battal, Gelgit, Taraklı, Şal, Hatip, Bülbül Yuvası, Çiçekli.",
    EBRU_PARAMS_SCHEMA, EBRU_TRAIT_TYPES, 28672, "bb69fb3b0400d4e15156f9feeb400ffa882c1143872e4278c7f4fc254699c6d8"),
  engineV2("pafta", "pafta/v1", "Pafta", "1.0.0",
    "One map in 256 sheets. Every token is a survey sheet of a single island world whose edges join its neighbours exactly; the map and each token's place are fixed only at the reveal.",
    PAFTA_PARAMS_SCHEMA, PAFTA_TRAIT_TYPES, 28672, "ecba9be924f2f04fa5d4e05f9b87d32fb5547208b05d8ca36c0fa2ece9a0c4d7"),
  engineV2("katman", "katman/v1", "Katman", "1.0.0",
    "Open PFP tool: artists upload their own trait layers (SVG parts with rarity weights) to a sealed asset store; at reveal the chain draws one part per layer from each token's seed and stacks them. A palette can ink every layer per token. Params store 0 is the built-in demo kit.",
    KATMAN_PARAMS_SCHEMA, KATMAN_TRAIT_TYPES, 28672, "f8418846a3c0632a7e89b9728127effb4567ee3523067f265ee50d7c191345ef"),
];

export const MOCK_ENGINES: Engine[] = [
  { ...GENESIS_LOCAL_RECORD, manifest: { ...GENESIS_LOCAL_RECORD.manifest, author: MOCK_ADDRESSES[0] }, status: "reviewed", claimed: true, collections: 2 },
  platformEngine(
    "Kilim",
    "A flat-woven rug computed cell by cell on the loom grid: stepped medallions from an integer distance field, running borders and abrash dye-lot shifts.",
    KILIM_PARAMS_SCHEMA, KILIM_TRAIT_TYPES, 16384, "a50693874cf408b5c24c306785bab1732af0d818952c9f8f892e19cc75bdebff",
  ),
  platformEngine(
    "Strata",
    "Cross-sections of an invented earth: folded red beds, faults, dikes and unconformities in earth pigments.",
    STRATA_PARAMS_SCHEMA, STRATA_TRAIT_TYPES, 24576, "6b96256a0111a9508048e8226c0ba87435be040aedbfe407485b3391d46b84af",
  ),
  platformEngine(
    "Rubrica",
    "Every Rubrica invents an alphabet of nine to sixteen letters and writes one page in it, a manuscript, a stele, a scroll or a glossed text, with red ink marking where a reader should begin.",
    RUBRICA_PARAMS_SCHEMA, RUBRICA_TRAIT_TYPES, 28672, "5565972025909a38ddc9e3e19dbcd1bbc7c1be3f8fe537ea98921b4f90650d04",
  ),
  platformEngine(
    "Cantiere",
    "Isometric maquettes of imaginary hill towns on a ruled drafting sheet, with red scaffolding for the storeys not yet built.",
    CANTIERE_PARAMS_SCHEMA, CANTIERE_TRAIT_TYPES, 32768, "69902dba328df77cea56dc6635c1489f61bf386f108a6600df0eb8a0e08f8d76",
  ),
  platformEngine(
    "Giornate",
    "A fresco wall caught mid-work: finished day-patches (giornate) in pigment, the rest still in the red sinopia underdrawing.",
    GIORNATE_PARAMS_SCHEMA, GIORNATE_TRAIT_TYPES, 24576, "44ec27ea29c5a7c38ac90e73de6be96ddd8d3a93e6741275719d5d9a68fa0e2e", 1,
  ),
  {
    // The platform upload adapter (design §5.3): art read from sealed stores, fee 0 (D3).
    id: MOCK_UPLOAD_ENGINE_ID,
    pkgPath: MOCK_UPLOAD_ENGINE_ID,
    manifest: {
      name: "Sinopia Upload",
      version: "2.0.0",
      description: "Stateful platform engine: each collection is bound to one sealed asset store; art is the artist's own uploaded files, assigned to tokens by a salt-keyed shuffle after Final.",
      license: "artist's own",
      author: MOCK_ADDRESSES[0],
      paramsSchema: "{}",
      // sinopia4 media engine (WP-F): manifest default; each collection stores its own list (Tier?, store types, Edition?, Storage)
      traitTypes: ["Tier", "Edition", "Storage"],
      living: false,
      maxSVGBytes: 16384,
      feeBps: 0,
      kind: "media",
      maxMediaBytes: 262144,
    },
    status: "unverified",
    claimed: true,
    fingerprint: "5f1d2c3b4a5968778695a4b3c2d1e0f0e1d2c3b4a5968778695a4b3c2d1e0f0",
    effectiveFeeBps: 0,
    mutable: false,
    collections: 3,
  },
  {
    id: CONTOUR_ENGINE_ID,
    pkgPath: "gno.land/p/mock_bram/mockline/v1",
    manifest: {
      name: "Mockline",
      version: "0.3.0",
      description: "Topographic line fields: peaks, swell and density from a seed and four parameters.",
      license: "CC-BY-4.0",
      author: MOCK_ADDRESSES[1],
      paramsSchema: CONTOUR_SCHEMA,
      traitTypes: ["Palette", "Peaks", "Sea", "Density"],
      living: false,
      maxSVGBytes: 49152,
      feeBps: 250,
    },
    status: "unverified",
    claimed: true,
    fingerprint: "a41c0e9b77d2f35e8c61b0a9d4e3f2c1b0a99887766554433221100ffeeddcc",
    effectiveFeeBps: 250,
    mutable: false,
    collections: 1,
  },
  {
    id: SEDIMENT_ENGINE_ID,
    pkgPath: "gno.land/p/mock_dove/mockstrata",
    manifest: {
      name: "Mockstrata",
      version: "0.1.0",
      description: "Layered strata. Registered from a private (re-deployable) realm, so its output could change.",
      license: "MIT",
      author: MOCK_ADDRESSES[5],
      paramsSchema: "{}",
      traitTypes: ["Layers", "Tone"],
      living: false,
      maxSVGBytes: 32768,
      feeBps: 0,
    },
    status: "unverified",
    claimed: false,
    fingerprint: "0b9e2d7c5a4f31e8d6c4b2a09f8e7d6c5b4a39281706f5e4d3c2b1a09f8e7d6c",
    effectiveFeeBps: 0,
    mutable: true,
    collections: 0,
  },
  ...MOCK_ENGINES_V2,
];

/** Heights are relative to the simulated chain head at page load. */
export function mockCollections(h0: number): Collection[] {
  return [
    {
      id: "1", name: "Velloquin", symbol: "VLQ",
      description: "The first collection on the platform. 1,000 works from the Genesis engine, launched with a 2/2 commit–reveal.",
      creator: MOCK_ADDRESSES[0], engineID: GENESIS_ENGINE_ID, params: "{}",
      maxSupply: 1000, minted: 1000, royaltyBps: 500, state: "final",
      startHeight: h0 - 90_000, endHeight: h0 - 80_000, revealDeadline: h0 - 75_000, badge: "2/2", minter: chain.realms.mint,
      engineAuthor: MOCK_ADDRESSES[0], engineFeeBps: 0, beaconSource: "committed",
    },
    {
      id: "2", name: "Tamsil Drift", symbol: "TMSL",
      description: "A second Genesis run, sold by Dutch auction after a contributor allowlist phase.",
      creator: MOCK_ADDRESSES[3], engineID: GENESIS_ENGINE_ID, params: "{}",
      maxSupply: 777, minted: 412, royaltyBps: 600, state: "minting",
      startHeight: h0 - 4_000, endHeight: h0 + 4_600, revealDeadline: h0 + 53_000, badge: "pending", minter: chain.realms.mint,
      engineAuthor: MOCK_ADDRESSES[0], engineFeeBps: 100, beaconSource: "committed",
    },
    {
      id: "3", name: "Quorral Tide", symbol: "QRL",
      description: "Line fields from the Mockline engine in the Tide palette. Sold out; reveal in progress.",
      creator: MOCK_ADDRESSES[1], engineID: CONTOUR_ENGINE_ID, params: JSON.stringify({ lines: 16, palette: "Tide", jitter: 40, closed: true }),
      maxSupply: 24, minted: 24, royaltyBps: 750, state: "revealing",
      startHeight: h0 - 3_000, endHeight: h0 - 900, revealDeadline: h0 + 48_000, badge: "pending", minter: chain.realms.mint,
      engineAuthor: MOCK_ADDRESSES[1], engineFeeBps: 0, beaconSource: "committed",
    },
    {
      id: "4", name: "Brindlewick", symbol: "BRWK",
      description: "Scheduled. Allowlist for registered users opens first.",
      creator: MOCK_ADDRESSES[7], engineID: CONTOUR_ENGINE_ID, params: JSON.stringify({ lines: 28, palette: "Ink", jitter: 12, closed: false }),
      maxSupply: 300, minted: 0, royaltyBps: 500, state: "scheduled",
      startHeight: h0 + 340, endHeight: h0 + 12_000, revealDeadline: h0 + 60_000, badge: "pending", minter: chain.realms.mint,
      engineAuthor: MOCK_ADDRESSES[1], engineFeeBps: 250, beaconSource: "committed",
    },
    {
      id: "5", name: "Cartoni", symbol: "CRTN",
      description: "Giornate walls left in the red underdrawing only: one params collection (stage = Pure Sinopia), drawn locally and verified against the chain.",
      creator: MOCK_ADDRESSES[0], engineID: platformEngineId("giornate"),
      params: `{"palette":"Seeded","stage":"Pure Sinopia","patches":"Seeded","grain":true}`,
      maxSupply: 64, minted: 64, royaltyBps: 500, state: "final",
      startHeight: h0 - 60_000, endHeight: h0 - 55_000, revealDeadline: h0 - 50_000, badge: "2/2", minter: chain.realms.mint,
      engineAuthor: MOCK_ADDRESSES[0], engineFeeBps: 0, beaconSource: "committed",
    },
    {
      // Live IPFS drop: every file on IPFS (store 5), fixed price, 5 tokens left. Placed before #6 so the
      // live drop shows it once #2 sells out. Sold out → closed → revealed a few blocks later (realms.mock).
      id: "10", name: "Smalti", symbol: "SMLT",
      description: "Kiln enamels photographed and scanned in the studio: six artworks in editions, every file pinned on IPFS and hash-locked on chain. Which enamel you get is decided by the reveal.",
      creator: MOCK_ADDRESSES[7], engineID: MOCK_UPLOAD_ENGINE_ID, params: "store:5",
      maxSupply: 24, minted: 19, royaltyBps: 500, state: "minting",
      startHeight: h0 - 1_500, endHeight: h0 + 7_000, revealDeadline: h0 + 50_000, badge: "pending", minter: chain.realms.mint,
      engineAuthor: MOCK_ADDRESSES[0], engineFeeBps: 0, beaconSource: "committed",
    },
    {
      id: "6", name: "Tessere", symbol: "TSSR",
      description: "Forty glazed tiles drawn by hand: ten artworks in editions, every file stored on chain. Tiers are the artist's own; which tile you get is decided by the reveal.",
      creator: MOCK_ADDRESSES[5], engineID: MOCK_UPLOAD_ENGINE_ID, params: "store:3",
      maxSupply: 40, minted: 17, royaltyBps: 500, state: "minting",
      startHeight: h0 - 2_000, endHeight: h0 + 6_000, revealDeadline: h0 + 52_000, badge: "pending", minter: chain.realms.mint,
      engineAuthor: MOCK_ADDRESSES[0], engineFeeBps: 0, beaconSource: "committed",
    },
    {
      id: "7", name: "Vetri", symbol: "VTRI",
      description: "Studio glass photographed on a light table. Most files live on IPFS, hash-locked on chain; two are stored on chain.",
      creator: MOCK_ADDRESSES[3], engineID: MOCK_UPLOAD_ENGINE_ID, params: "store:4",
      maxSupply: 18, minted: 18, royaltyBps: 600, state: "final",
      startHeight: h0 - 66_000, endHeight: h0 - 64_000, revealDeadline: h0 - 60_000, badge: "2/2", minter: chain.realms.mint,
      engineAuthor: MOCK_ADDRESSES[0], engineFeeBps: 0, beaconSource: "committed",
    },
    {
      // Mint-day scenario: opens ~25 blocks (~1.5 min) after page load, then simulated collectors mint
      // (realms.mock LIVE_SIM). sinopia4 profile: an open edition (no reveal step) that is non-transferable.
      id: "8", name: "Lanterna", symbol: "LNTR",
      description: "A mint-day rehearsal: a short registered-users window, then a public edition. Opens a minute or two after you load the page.",
      creator: MOCK_ADDRESSES[3], engineID: GENESIS_ENGINE_ID, params: "{}",
      maxSupply: 120, minted: 0, royaltyBps: 0, state: "scheduled",
      startHeight: h0 + 25, endHeight: h0 + 3_000, revealDeadline: h0 + 52_000, badge: "pending", minter: chain.realms.mint,
      engineAuthor: MOCK_ADDRESSES[0], engineFeeBps: 100, beaconSource: "committed",
      ...(chain.coreApi >= 4 ? { mode: "open" as const, soulbound: true, revealDeadline: 0, beaconSource: "" } : {}),
    },
    {
      // Sold out, waiting for the reveal (stays unrevealed in mock mode, unlike #3).
      id: "9", name: "Ossidiana", symbol: "OSSD",
      description: "Sold out in its first hour. The creator and the beacon have not revealed yet.",
      creator: MOCK_ADDRESSES[1], engineID: CONTOUR_ENGINE_ID, params: JSON.stringify({ lines: 22, palette: "Ink", jitter: 30, closed: true }),
      maxSupply: 50, minted: 50, royaltyBps: 500, state: "closed",
      startHeight: h0 - 1_200, endHeight: h0 + 9_000, revealDeadline: h0 + 30_000, badge: "pending", minter: chain.realms.mint,
      engineAuthor: MOCK_ADDRESSES[1], engineFeeBps: 0, beaconSource: "committed",
    },
  ];
}

const GNOT = 1_000_000;

export function mockPhases(cid: string, h0: number): Phase[] {
  if (cid === "2") {
    return [
      { index: 0, kind: "allow", set: "merkle:9c1e…|src:3f2a1b0|data:77d0e4", startHeight: h0 - 4_000, endHeight: h0 - 1_500, startPrice: 30 * GNOT, floorPrice: 30 * GNOT, stepBlocks: 1, stepAmount: 0, walletCap: 2 },
      { index: 1, kind: "public", set: "", startHeight: h0 - 1_499, endHeight: h0 + 4_600, startPrice: 90 * GNOT, floorPrice: 30 * GNOT, stepBlocks: 508, stepAmount: 10 * GNOT, walletCap: 5 },
    ];
  }
  if (cid === "6") {
    return [
      { index: 0, kind: "public", set: "", startHeight: h0 - 2_000, endHeight: h0 + 6_000, startPrice: 12 * GNOT, floorPrice: 12 * GNOT, stepBlocks: 0, stepAmount: 0, walletCap: 4 },
    ];
  }
  if (cid === "10") {
    return [
      { index: 0, kind: "public", set: "", startHeight: h0 - 1_500, endHeight: h0 + 7_000, startPrice: 3 * GNOT, floorPrice: 3 * GNOT, stepBlocks: 0, stepAmount: 0, walletCap: 5 },
    ];
  }
  if (cid === "8") {
    return [
      { index: 0, kind: "allow", set: "users", startHeight: h0 + 25, endHeight: h0 + 180, startPrice: 1 * GNOT, floorPrice: 1 * GNOT, stepBlocks: 0, stepAmount: 0, walletCap: 1 },
      { index: 1, kind: "public", set: "", startHeight: h0 + 181, endHeight: h0 + 3_000, startPrice: 2 * GNOT, floorPrice: 2 * GNOT, stepBlocks: 0, stepAmount: 0, walletCap: 3 },
    ];
  }
  if (cid === "9") {
    return [
      { index: 0, kind: "public", set: "", startHeight: h0 - 1_200, endHeight: h0 + 9_000, startPrice: 5 * GNOT, floorPrice: 5 * GNOT, stepBlocks: 0, stepAmount: 0, walletCap: 2 },
    ];
  }
  if (cid === "4") {
    return [
      { index: 0, kind: "allow", set: "users", startHeight: h0 + 340, endHeight: h0 + 2_000, startPrice: 15 * GNOT, floorPrice: 15 * GNOT, stepBlocks: 1, stepAmount: 0, walletCap: 1 },
      { index: 1, kind: "public", set: "", startHeight: h0 + 2_001, endHeight: h0 + 12_000, startPrice: 45 * GNOT, floorPrice: 20 * GNOT, stepBlocks: 400, stepAmount: 5 * GNOT, walletCap: 3 },
    ];
  }
  return [
    { index: 0, kind: "public", set: "", startHeight: h0 - 90_000, endHeight: h0 - 80_000, startPrice: 40 * GNOT, floorPrice: 40 * GNOT, stepBlocks: 1, stepAmount: 0, walletCap: 5 },
  ];
}

export const GENESIS_SOURCE_EXCERPT = `// MOCK — excerpt of the genesis engine (port of the prototype gen1 engine).
// Deterministic: FNV-1a over the seed, then a splitmix64 mixer.
package genesis

func (r *rng) next() uint64 {
\tr.state += 0x9E3779B97F4A7C15
\tz := r.state
\tz = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9
\tz = (z ^ (z >> 27)) * 0x94D049BB133111EB
\treturn z ^ (z >> 31)
}

func derive(seed string) (Traits, palette) {
\tr := newRNG(seed)
\t// Draw order is part of the contract: changing it changes every artwork.
\tp := pickPalette(r)
\tshape := pick(r, shapes)
\tground := pick(r, grounds)
\tframe := pick(r, frames)
\tfinish := pick(r, finishes)
\taura := pick(r, auras)
\tt := Traits{Elements: 5 + r.intn(10), Symmetry: 2 + r.intn(7) /* … */}
\tscore := p.score + shape.score + ground.score + frame.score + finish.score + aura.score
\t// Common < 2 ≤ Uncommon < 5 ≤ Rare < 8 ≤ Legendary < 12 ≤ Mythic
\treturn t, p
}

func Render(in engine.Input) string {
\tt, p := derive(in.Seed)
\tr := newRNG(in.Seed + "|art") // separate stream: trait draws never shift the art
\t// ground → aura → Symmetry × Elements mirrored shapes → frame
\t…
}
`;
