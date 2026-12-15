import { describe, expect, it } from "vitest";
import live from "../../../deploy/chains/onyx-1.json";
import uploads from "../../../deploy/chains/onyx-1.uploads.json";
import uploadsNewPaths from "../../../deploy/chains/onyx-1.uploads.reader2.json";
import sinopia3 from "../../../deploy/chains/onyx-1.sinopia3.json";
import sinopia4 from "../../../deploy/chains/onyx-1.sinopia4.json";
import mainnet from "../../../deploy/chains/gnoland-1.json";
import { existsSync } from "node:fs";
import path from "node:path";
import { chain, ChainProfileSchema, parseProfile, PROFILE_ID, PROFILES } from "./chain";

/**
 * deploy/chains/onyx-1.uploads.json (reader/gallery redeployed in place,
 * the preferred route, upload review I2) or onyx-1.uploads.reader2.json (the
 * fallback at new paths) is copied over onyx-1.json by
 * `scripts/deploy-onyx.sh profile` once the upload realms and the new
 * reader/gallery are live. On Onyx the in-place route worked (2026-11-04,
 * docs/onyx-mvp-results.md "Uploaded collections"), so onyx-1.json now equals
 * onyx-1.uploads.json; the reader2 profile stays as the unused fallback.
 */
describe("chain profiles", () => {
  it("both parse", () => {
    expect(() => ChainProfileSchema.parse(live)).not.toThrow();
    expect(() => ChainProfileSchema.parse(uploads)).not.toThrow();
    expect(() => ChainProfileSchema.parse(uploadsNewPaths)).not.toThrow();
  });

  it("in place (deployed): the live profile is the upload profile, uploads on", () => {
    const a = ChainProfileSchema.parse(live);
    const b = ChainProfileSchema.parse(uploads);
    expect(b.uploadsDeployed).toBe(true);
    expect(a).toEqual(b);
    expect(a.realms.reader).toBe(`${a.namespace}/reader`);
    expect(a.realms.gallery).toBe(`${a.namespace}/gallery`);
  });

  it("fallback (unused): the reader2 profile differs from the live one only in the reader/gallery paths", () => {
    const a = ChainProfileSchema.parse(live);
    const b = ChainProfileSchema.parse(uploadsNewPaths);
    expect(b.uploadsDeployed).toBe(true);
    expect(b.realms.reader).toBe(`${a.namespace}/reader2`);
    expect(b.realms.gallery).toBe(`${a.namespace}/gallery2`);
    expect(b.realms.assets).toBe(`${a.namespace}/assets/v1`);
    expect(b.realms.upload).toBe(`${a.namespace}/engines/upload`);
    expect(b.uploadEngine).toBe(b.realms.upload);
    const strip = (p: typeof a) => ({ ...p, realms: { ...p.realms, reader: null, gallery: null } });
    expect(strip(b)).toEqual(strip(a));
  });
});

describe("core generation per profile (chain/coreApi.ts seam)", () => {
  it("the default build is the live sinopia3 site", () => {
    expect(PROFILE_ID).toBe("onyx-1");
    expect(chain.coreApi).toBe(3);
    expect(chain.realms.core).toMatch(/\/sinopia3\/core$/);
  });

  it("every PROFILES key is the name of its deploy/chains file (scripts/csp.mjs reads the same file)", () => {
    for (const [id, raw] of Object.entries(PROFILES)) {
      const file = path.resolve(import.meta.dirname, "../../../deploy/chains", `${id}.json`);
      expect(existsSync(file), id).toBe(true);
      expect(parseProfile(raw).chainId).toBe(id.split(".")[0]);
    }
  });

  it("sinopia3 profiles speak core API 3, the sinopia4 profile API 4", () => {
    expect(parseProfile(live).coreApi).toBe(3);
    expect(parseProfile(sinopia3).coreApi).toBe(3);
    const p4 = parseProfile(sinopia4);
    expect(p4.coreApi).toBe(4);
    expect(p4.coreVersion).toBe("sinopia-core/4");
    expect(p4.provenanceDomain).toBe("art");
  });

  it("the sinopia4 profile points every realm at …/sinopia4/ and nothing at sinopia3", () => {
    const p4 = parseProfile(sinopia4);
    for (const v of Object.values(p4.realms)) expect(v).toMatch(/\/r\/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06\/sinopia4\//);
    expect(JSON.stringify(p4)).not.toMatch(/sinopia3/);
    // endpoints identical to the live profile: one site, one chain, another core
    const p3 = parseProfile(live);
    expect(p4.rpc).toEqual(p3.rpc);
    // Same endpoints; sinopia4 prefers the public indexer first (ours sends no CORS header to browsers).
    expect([...p4.indexer].sort()).toEqual([...p3.indexer].sort());
  });

  it("refuses a core version this site does not speak", () => {
    expect(() => parseProfile({ ...sinopia4, coreVersion: "sinopia-core/5" })).toThrow(/Unsupported coreVersion/);
    expect(() => parseProfile({ ...sinopia4, coreVersion: "core/4" })).toThrow();
  });
  it("each site profile names its own origin; only mainnet is indexed", () => {
    expect(parseProfile(mainnet).siteUrl).toBe("https://sinopia.land");
    expect(parseProfile(mainnet).searchIndex).toBe(true);
    expect(parseProfile(sinopia4).siteUrl).toBe("https://testnet.sinopia.land");
    expect(parseProfile(sinopia4).searchIndex).toBe(false);
    expect(parseProfile(live).siteUrl).toBe("https://testnet.sinopia.land");
    expect(() => parseProfile({ ...mainnet, siteUrl: "not a url" })).toThrow();
  });
});
