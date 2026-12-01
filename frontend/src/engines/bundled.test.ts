import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/chain/provenance";
import type { Collection, Engine, Provenance } from "@/chain/schemas";
import { chain } from "@/config/chain";
import { ENGINE_TWINS, GENESIS_ENGINE_ID, platformEngineId } from "./bundled";
import { bundledFingerprint, bundledParamsOk, engineSampleSeed, engineTrust, localSampleSvg, localTokenSvg } from "./localArt";
import { defaults, encodeParams, parseParamsSchema } from "./paramsSchema";
import { LOCAL_ENGINES, localPreviewable } from "./studio";
import { smallReaderPages } from "@/chain/upload";

const REALMS = path.resolve(import.meta.dirname, "../../../realms");
const NAMES = ["kilim", "strata", "rubrica", "cantiere", "giornate"] as const;

/** sha256(Render(SampleInput())) per docs/engines/<name>.md — what core will store at Register. */
const FINGERPRINTS: Record<(typeof NAMES)[number], string> = {
  kilim: "a50693874cf408b5c24c306785bab1732af0d818952c9f8f892e19cc75bdebff",
  strata: "6b96256a0111a9508048e8226c0ba87435be040aedbfe407485b3391d46b84af",
  rubrica: "5565972025909a38ddc9e3e19dbcd1bbc7c1be3f8fe537ea98921b4f90650d04",
  cantiere: "69902dba328df77cea56dc6635c1489f61bf386f108a6600df0eb8a0e08f8d76",
  giornate: "44ec27ea29c5a7c38ac90e73de6be96ddd8d3a93e6741275719d5d9a68fa0e2e",
};

/**
 * The v2 and new engines (docs/engines/integration-2026-11.md): adapter name → art package file, the
 * fingerprint in core's reserved table (r/core config.gno), and whether the art reads Input.TokenID.
 */
const V2 = {
  kilimv2: { art: "kilim/v2/kilim.gno", fp: "13ef738418a6f8e586c48431f2e58d0963f7f6efabc98bc74f5400806e4449d6", tokenId: true },
  stratav2: { art: "strata/v2/strata.gno", fp: "93c92a8bf12fcdb8ff28c1897c00c6a61806d489cbd48e81aa27ca76076f4f41", tokenId: true },
  rubricav2: { art: "rubrica/v2/rubrica.gno", fp: "94976a6b2ff033d26c685fca5ad8a0feb1023b795a7af7cf84fd6c2d7733959f", tokenId: true },
  cantierev2: { art: "cantiere/v2/cantiere.gno", fp: "4f16ecd23307b6f08a518d36adf908cb7d7999d1cb4d62c5cc68ce9b4d4a2c1c", tokenId: true },
  giornatev2: { art: "giornate/v2/giornate.gno", fp: "d4e4e9e530cc25a7ecaba21bc44444cd7958b112d6981a7b094883257321f3b1", tokenId: false },
  sima: { art: "sima/v1/sima.gno", fp: "bbc39e8daf3e8c4501ebb1130b7990d7151b52d4623e2ca3de9eaf2f6633f7cc", tokenId: false },
  ebru: { art: "ebru/v1/ebru.gno", fp: "bb69fb3b0400d4e15156f9feeb400ffa882c1143872e4278c7f4fc254699c6d8", tokenId: false },
  pafta: { art: "pafta/v1/pafta.gno", fp: "ecba9be924f2f04fa5d4e05f9b87d32fb5547208b05d8ca36c0fa2ece9a0c4d7", tokenId: false },
  katman: { art: "katman/v1/katman.gno", fp: "f8418846a3c0632a7e89b9728127effb4567ee3523067f265ee50d7c191345ef", tokenId: false },
} as const;
type V2Name = keyof typeof V2;
const V2_NAMES = Object.keys(V2) as V2Name[];
/** Token art is the chain's (collection state the twin does not see). */
const CHAIN_TOKEN_ART: readonly V2Name[] = ["pafta", "katman"];
const CINAR_FP = "95d4922c9f9cdb02ab96e88c1628deb179ebb8d327054ab64d12040b38c00e83";

/** The in-source reserved table of r/core config.gno: name → fingerprint. */
function coreReserved(): Record<string, string> {
  const src = readFileSync(path.join(REALMS, "r/core/config.gno"), "utf8");
  return Object.fromEntries([...src.matchAll(/\{"(\w+)", "([0-9a-f]{64})", platformAuthor\}/g)].map((m) => [m[1]!, m[2]!]));
}

/** The ParamsSchema string constant of a Gno art package (concatenated raw-string literals). */
function gnoParamsSchema(name: string, file = `${name}/v1/${name}.gno`): string {
  const src = readFileSync(path.join(REALMS, `p/art/${file}`), "utf8");
  const m = /^const [pP]aramsSchema = /m.exec(src);
  if (!m) throw new Error(`no ParamsSchema in ${name}.gno`);
  let out = "";
  for (const line of src.slice(m.index + m[0].length).split("\n")) {
    for (const lit of line.matchAll(/`([^`]*)`/g)) out += lit[1];
    if (!line.trimEnd().endsWith("+")) break;
  }
  return out;
}

/** `var traitTypes = []string{…}` of a Gno art package (= Manifest.TraitTypes, Traits() order). */
function gnoTraitTypes(name: string, file = `${name}/v1/${name}.gno`): string[] {
  const src = readFileSync(path.join(REALMS, `p/art/${file}`), "utf8");
  const m = /^var traitTypes = \[\]string\{([^}]*)\}/m.exec(src);
  if (!m) throw new Error(`no traitTypes in ${name}.gno`);
  return [...m[1]!.matchAll(/"([^"]*)"/g)].map((x) => x[1]!);
}

function gnoModule(dir: string): string {
  const toml = readFileSync(path.join(REALMS, dir, "gnomod.toml"), "utf8");
  return /^module = "([^"]+)"/m.exec(toml)![1]!;
}

function record(name: string, over: Partial<Engine> = {}, manifest: Partial<Engine["manifest"]> = {}): Engine {
  const twin = ENGINE_TWINS[platformEngineId(name)]!;
  return {
    id: platformEngineId(name),
    pkgPath: `${chain.pkgNamespace}/art/${name}/v1`,
    manifest: {
      name: "anything — never used for trust",
      version: "1.0.0",
      description: "",
      license: "CC-BY-NC-4.0",
      author: "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06",
      paramsSchema: twin.paramsSchema ?? "",
      traitTypes: [],
      living: false,
      maxSVGBytes: 32768,
      feeBps: 100,
      kind: "svg",
      maxMediaBytes: 0,
      ...manifest,
    },
    status: "unverified",
    claimed: true,
    fingerprint: FINGERPRINTS[name as (typeof NAMES)[number]] ?? V2[name as V2Name]?.fp,
    effectiveFeeBps: 100,
    mutable: false,
    collections: 0,
    registeredHeight: 0,
    reservation: "",
    priority: 0,
    supersededBy: null,
    deprecatedBy: null,
    ...over,
  };
}

describe("bundled engine table", () => {
  it("registers the same engines for instant art and for Studio (all but the living Cinar)", () => {
    const ids = [GENESIS_ENGINE_ID, ...NAMES.map(platformEngineId), ...V2_NAMES.map(platformEngineId)].sort();
    expect(Object.keys(ENGINE_TWINS).sort()).toEqual(ids);
    expect(Object.keys(LOCAL_ENGINES).sort()).toEqual(ids);
  });

  it.each(NAMES)("%s: ids are the adapter paths of the current r/ set", (name) => {
    // sources name …/sinopia/…; deploy-onyx.sh rewrites the r/ part to the live SUB
    const mod = gnoModule(`r/engines/${name}`).replace(/\/sinopia\/engines\//, `/${chain.namespace.split("/").pop()}/engines/`);
    expect(platformEngineId(name)).toBe(mod);
    expect(gnoModule(`p/art/${name}/v1`)).toBe(`${chain.pkgNamespace}/art/${name}/v1`);
  });

  it.each(NAMES)("%s: the bundled fingerprint equals the one the Gno engine produces", async (name) => {
    expect(await engineSampleSeed()).toBe("abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675");
    expect(await bundledFingerprint(platformEngineId(name))).toBe(FINGERPRINTS[name]);
  });

  it.each(["genesis", ...NAMES])("%s: local traits come in the Gno engine's manifest order (core.TokenTraits shape)", async (name) => {
    const seed = await engineSampleSeed();
    expect(ENGINE_TWINS[platformEngineId(name)]!.traits(seed, "").map((t) => t.trait_type)).toEqual(gnoTraitTypes(name));
  });

  it.each(NAMES)("%s: ParamsSchema is the Gno manifest's byte for byte", (name) => {
    expect(ENGINE_TWINS[platformEngineId(name)]!.paramsSchema).toBe(gnoParamsSchema(name));
  });

  it.each(NAMES)("%s: Studio's untouched form is canonical, valid and renders like \"\"", async (name) => {
    const twin = ENGINE_TWINS[platformEngineId(name)]!;
    const schema = parseParamsSchema(twin.paramsSchema!);
    expect(schema.ignored).toEqual([]);
    const params = encodeParams(schema, defaults(schema));
    expect(params).not.toBe("");
    expect(twin.validateParams(params)).toBe(true);
    expect(bundledParamsOk(platformEngineId(name), params, record(name))).toBe(true);
    const seed = await sha256Hex(`studio|${name}`);
    expect(twin.render(seed, params)).toBe(twin.render(seed, ""));
    expect(twin.traits(seed, params)).toEqual(twin.traits(seed, ""));
  });
});

describe("local trust for params engines", () => {
  it.each(NAMES)("%s: trusted only by registry id + fingerprint + the engine's own validator", async (name) => {
    const id = platformEngineId(name);
    const fp = await bundledFingerprint(id);
    const schema = parseParamsSchema(ENGINE_TWINS[id]!.paramsSchema!);
    const canonical = encodeParams(schema, defaults(schema));
    const rec = record(name);
    expect(engineTrust(id, "", rec, false, fp)).toBe("trusted");
    expect(engineTrust(id, canonical, rec, false, fp)).toBe("trusted");
    expect(engineTrust(id, canonical, undefined, false, fp)).toBe("unknown");
    // not the canonical JSON the chain accepted: spaces, reordered keys, "{}", junk
    const spaced = canonical.replace(/,/g, ", ");
    const reordered = JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(canonical) as object).reverse()));
    for (const bad of [spaced, reordered, "{}", "x", canonical + " "]) {
      expect(engineTrust(id, bad, rec, false, fp), bad).toBe("untrusted");
    }
    // the registry says the engine behind this path is not our copy
    expect(engineTrust(id, canonical, record(name, { fingerprint: "0".repeat(64) }), false, fp)).toBe("untrusted");
    expect(engineTrust(id, canonical, record(name, {}, { paramsSchema: '{"type":"object","properties":{}}' }), false, fp)).toBe("untrusted");
    expect(engineTrust(id, canonical, record(name, {}, { living: true }), false, fp)).toBe("untrusted");
    expect(engineTrust(id, canonical, rec, true, fp)).toBe("untrusted");
    // a third party's adapter with the same manifest and fingerprint is not trusted by name
    const other = `${chain.namespace}/engines/${name}-copy`;
    expect(engineTrust(other, canonical, record(name, { id: other }), false, fp)).toBe("untrusted");
    // Studio's own gate uses the same validator and schema rule
    expect(localPreviewable(LOCAL_ENGINES[id]!, rec, canonical)).toBe(true);
    expect(localPreviewable(LOCAL_ENGINES[id]!, rec, spaced)).toBe(false);
    expect(localPreviewable(LOCAL_ENGINES[id]!, record(name, {}, { paramsSchema: "{}" }), canonical)).toBe(false);
  });

  it("genesis still trusts only empty params", async () => {
    const fp = await bundledFingerprint(GENESIS_ENGINE_ID);
    const rec = { ...record("kilim"), id: GENESIS_ENGINE_ID, fingerprint: fp };
    expect(engineTrust(GENESIS_ENGINE_ID, "", rec, false, fp)).toBe("trusted");
    expect(engineTrust(GENESIS_ENGINE_ID, "{}", rec, false, fp)).toBe("untrusted");
  });
});

describe("local art with params", () => {
  // giornate.test.ts golden row (pinned by the Gno engine's TestGoldenVectors on v1.7.0)
  const SEED = "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448";
  const PARAMS = `{"palette":"Seeded","stage":"Pure Sinopia","patches":"Few","grain":true}`;
  const GIORNATE = platformEngineId("giornate");

  it("RenderWith(engine, params, seed): the twin's bytes", async () => {
    const svg = localSampleSvg(GIORNATE, PARAMS, SEED, 24576);
    expect(new TextEncoder().encode(svg!).length).toBe(4297);
    expect(await sha256Hex(svg!)).toBe("e23b035ea46850d8849f79d15d980040af0d067539e4f4a2e545b3f2e14f71a7");
    expect(localSampleSvg(GIORNATE, PARAMS.replace(",", ", "), SEED, 24576)).toBeNull();
    expect(localSampleSvg(GIORNATE, PARAMS, SEED, 4000)).toBeNull(); // over the engine's cap
  });

  it("TokenURI of a params collection uses the collection's params", async () => {
    const c: Collection = {
      id: "7", name: "Cartoni", symbol: "CRTN", description: "", creator: "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06",
      engineID: GIORNATE, params: PARAMS, maxSupply: 4, minted: 4, royaltyBps: 500, state: "final", startHeight: 1, endHeight: 2,
      revealDeadline: 3, badge: "2/2", minter: chain.realms.mint, engineAuthor: "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06",
      engineFeeBps: 0, beaconSource: "committed", mode: "reveal", traitTypes: [],
      salt: "d6d0d3d82abff94ce48bd3ca9ad4f0ee5fde7fa8a48efd8397856756502e8156",
    };
    const prov: Provenance = {
      mode: "reveal", chainId: chain.chainId, cid: "7", creatorCommit: "", beaconCommit: null, creatorSecret: null, beaconSecret: null, entropy: "",
      salt: "d6d0d3d82abff94ce48bd3ca9ad4f0ee5fde7fa8a48efd8397856756502e8156", badge: "2/2", beaconSource: "committed", round: 0, reserves: [],
    };
    const seed = await sha256Hex(`${chain.provenanceDomain}|seed|v1|7|2|${prov.salt}`);
    const svg = await localTokenSvg(c, "2", prov, 24576);
    expect(svg).toBe(ENGINE_TWINS[GIORNATE]!.render(seed, PARAMS));
    expect(svg).not.toBe(ENGINE_TWINS[GIORNATE]!.render(seed, ""));
    expect(await localTokenSvg({ ...c, params: "{}" }, "2", prov, 24576)).toBeNull();
  });
});

describe("v2 and new engines (integration 2026-11)", () => {
  it("core's in-source reserved table holds every engine's fingerprint", () => {
    const table = coreReserved();
    for (const n of V2_NAMES) expect(table[n], n).toBe(V2[n].fp);
    expect(table.cinar).toBe(CINAR_FP);
    for (const n of NAMES) expect(table[n], n).toBe(FINGERPRINTS[n]);
  });

  it.each(V2_NAMES)("%s: the bundled fingerprint (TokenID \"0\") is the reserved one", async (name) => {
    expect(await bundledFingerprint(platformEngineId(name))).toBe(V2[name].fp);
  });

  it.each(V2_NAMES)("%s: ids are the adapter paths; ParamsSchema and trait order are the Gno manifest's", async (name) => {
    const mod = gnoModule(`r/engines/${name}`).replace(/\/sinopia\/engines\//, `/${chain.namespace.split("/").pop()}/engines/`);
    expect(platformEngineId(name)).toBe(mod);
    const twin = ENGINE_TWINS[platformEngineId(name)]!;
    expect(twin.paramsSchema).toBe(gnoParamsSchema(name, V2[name].art));
    if (name !== "katman") {
      const seed = await engineSampleSeed();
      expect(twin.traits(seed, "").map((t) => t.trait_type)).toEqual(gnoTraitTypes(name, V2[name].art));
    }
  });

  it.each(V2_NAMES)("%s: Studio's untouched form is canonical and trusted for samples", async (name) => {
    const id = platformEngineId(name);
    const twin = ENGINE_TWINS[id]!;
    const params = encodeParams(parseParamsSchema(twin.paramsSchema!), defaults(parseParamsSchema(twin.paramsSchema!)));
    expect(twin.validateParams(params)).toBe(true);
    const fp = await bundledFingerprint(id);
    const rec = record(name);
    expect(engineTrust(id, params, rec, false, fp)).toBe("trusted");
    expect(engineTrust(id, params, rec, false, fp, "token")).toBe(CHAIN_TOKEN_ART.includes(name) ? "untrusted" : "trusted");
    expect(localPreviewable(LOCAL_ENGINES[id]!, rec, params)).toBe(true);
  });

  it.each(V2_NAMES)("%s: the token id reaches the art exactly when the engine draws it", async (name) => {
    const twin = ENGINE_TWINS[platformEngineId(name)]!;
    const seed = await sha256Hex(`tid|${name}`);
    expect(twin.render(seed, "")).toBe(twin.render(seed, "", "0"));
    expect(twin.render(seed, "", "37") !== twin.render(seed, "", "0")).toBe(V2[name].tokenId);
  });

  it("token art passes the token's id; Pafta and Katman tokens stay on the chain's render", async () => {
    const prov: Provenance = {
      mode: "reveal", chainId: chain.chainId, cid: "9", creatorCommit: "", beaconCommit: null, creatorSecret: null, beaconSecret: null, entropy: "",
      salt: "d6d0d3d82abff94ce48bd3ca9ad4f0ee5fde7fa8a48efd8397856756502e8156", badge: "2/2", beaconSource: "committed", round: 0, reserves: [],
    };
    const coll = (name: string): Collection => ({
      id: "9", name: "T", symbol: "T", description: "", creator: "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06",
      engineID: platformEngineId(name), params: "", maxSupply: 256, minted: 256, royaltyBps: 500, state: "final", startHeight: 1, endHeight: 2,
      revealDeadline: 3, badge: "2/2", minter: chain.realms.mint, engineAuthor: "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06",
      engineFeeBps: 100, beaconSource: "committed", mode: "reveal", traitTypes: [], salt: prov.salt,
    });
    const seed = await sha256Hex(`${chain.provenanceDomain}|seed|v1|9|37|${prov.salt}`);
    for (const name of ["kilimv2", "stratav2", "rubricav2", "cantierev2"] as const) {
      const svg = await localTokenSvg(coll(name), "37", prov, 28672);
      expect(svg, name).toBe(ENGINE_TWINS[platformEngineId(name)]!.render(seed, "", "37"));
      expect(svg, name).not.toBe(ENGINE_TWINS[platformEngineId(name)]!.render(seed, "", "0"));
    }
    expect(await localTokenSvg(coll("ebru"), "37", prov, 28672)).toBe(ENGINE_TWINS[platformEngineId("ebru")]!.render(seed, ""));
    for (const name of CHAIN_TOKEN_ART) expect(await localTokenSvg(coll(name), "37", prov, 28672), name).toBeNull();
    // samples (RenderWith) of those engines are still local
    expect(localSampleSvg(platformEngineId("pafta"), "", seed, 28672)).toBe(ENGINE_TWINS[platformEngineId("pafta")]!.render(seed, ""));
  });

  it("reader page sizes: Katman kit collections page like uploads (reader.gno smallPages)", () => {
    expect(smallReaderPages(platformEngineId("katman"))).toBe(true);
    expect(smallReaderPages(platformEngineId("kilimv2"))).toBe(false);
    expect(smallReaderPages(`${chain.namespace}/engines/katman-copy`)).toBe(false);
  });

  it("Katman: only the demo kit (store 0) is drawn locally; Cinar has no twin entry (living)", () => {
    const k = ENGINE_TWINS[platformEngineId("katman")]!;
    expect(k.validateParams(`{"store":0,"palette":"Riso"}`)).toBe(true);
    expect(k.validateParams(`{"store":3,"palette":"Riso"}`)).toBe(false);
    expect(ENGINE_TWINS[platformEngineId("cinar")]).toBeUndefined();
    expect(LOCAL_ENGINES[platformEngineId("cinar")]).toBeUndefined();
  });
});
