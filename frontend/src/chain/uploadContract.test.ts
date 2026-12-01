import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Frontend ↔ realm contract for uploaded collections.
 *
 * The JSON below is not written by hand: it is the golden `// Output:` of
 * realms/r/engines/upload/z_upload_contract_filetest.gno, i.e. what the real
 * assets/v1, engines/upload and core (sinopia4) realms print for a mixed store
 * (on-chain SVG ×2 editions, on-chain PNG, IPFS raw, IPFS dag-pb) from draft
 * to Final — every token read through core (TokenURI = the file itself,
 * TokenMediaInfo, TokenCard, TokenTraits, TokenMetadata) and through the
 * adapter — plus a collection that is never bound, whose Launch core refuses
 * (T14). Drift breaks a test on both sides:
 *  - a realm change alters the printed JSON → the Gno filetest fails until its
 *    golden is updated (`gno test -update-golden-tests`);
 *  - the updated golden then reaches this file directly (it reads the .gno
 *    file) → the key lists and parses below fail until the frontend is
 *    reviewed and adapted.
 * Every realm read goes through the real live adapter (`realms.live.ts`,
 * `uploadTx.liveCreatorReads`) with qeval stubbed by these answers, so the
 * function names and argument shapes are checked too.
 */

const FILETEST = path.resolve(import.meta.dirname, "../../../realms/r/engines/upload/z_upload_contract_filetest.gno");
const SRC = readFileSync(FILETEST, "utf8");
const OUT = SRC.slice(SRC.indexOf("// Output:"));
const FX: Record<string, string> = {};
for (const line of OUT.split("\n")) {
  const m = /^\/\/ CONTRACT (\S+) (.*)$/.exec(line);
  if (m) FX[m[1]!] = m[2]!;
}
const fx = (name: string): unknown => {
  const s = FX[name];
  if (s === undefined) throw new Error(`fixture ${name} missing from ${FILETEST}`);
  return JSON.parse(s);
};

/** A Gno string as qeval prints it: ("…" string). */
const gnoStr = (s: string) => `(${JSON.stringify(s)} string)`;

// Which fixture answers a read. The fixture's store / collection ids are "1"
// (and "2" for the unbound collection); `phase` picks the draft or sealed view.
let phase: "draft" | "partial" | "sealed" | "closed" | "final" | "settled" = "final";
const calls: { pkg: string; expr: string }[] = [];

function answer(pkg: string, expr: string): string {
  calls.push({ pkg, expr });
  const m = /^(\w+)\((.*)\)$/.exec(expr);
  if (!m) throw new Error(`unexpected qeval ${expr}`);
  const fn = m[1]!;
  const args = m[2]!.split(/,\s*/).map((a) => a.replace(/^"|"$/g, ""));
  const realm = pkg.endsWith("/assets/v1") ? "assets" : pkg.endsWith("/engines/upload") ? "upload" : pkg.endsWith("/core") ? "core" : "?";
  const key = (() => {
    switch (`${realm}.${fn}`) {
      case "assets.Store":
        return `assets.Store.${phase === "draft" || phase === "partial" ? phase : "sealed"}`;
      case "assets.Artworks":
        return `assets.Artworks.${phase === "draft" || phase === "partial" ? "draft" : "sealed"}`;
      case "upload.Status":
        if (args[0] === "2") return "upload.Status.unbound";
        return `upload.Status.${phase === "draft" || phase === "partial" || phase === "sealed" ? "draft" : phase}`;
      case "upload.SetComposition":
        return "upload.SetComposition";
      case "upload.TokenArtwork":
        return phase === "closed" ? "upload.TokenArtwork.hidden" : `upload.TokenArtwork.${args[1]}`;
      case "upload.TokenImage":
        return `upload.TokenImage.${args[1]}`;
      case "core.Collection":
        return "core.Collection.draft";
      case "core.Provenance":
        return "core.Provenance.final";
      default:
        throw new Error(`no fixture for ${realm}.${fn}(${args.join(", ")})`);
    }
  })();
  const v = fx(key);
  return gnoStr(typeof v === "string" ? v : JSON.stringify(v));
}

vi.mock("./rpc", async (orig) => ({
  ...(await orig<typeof import("./rpc")>()),
  qeval: vi.fn(async (pkg: string, expr: string) => answer(pkg, expr)),
  withRetry: (f: () => Promise<unknown>) => f(),
}));

const { liveRealms } = await import("./realms.live");
const { liveCreatorReads } = await import("./uploadTx");
const schemas = await import("./schemas");
const { assignToken, slotEndsOf } = await import("./perm");
const { verifyDataUri } = await import("./ipfs");
const { isCidV1, parseCidV1 } = await import("./cid");
const { storeIdOf, ipfsUriCid, decodeDataUri, checkImage } = await import("./upload");
const { sha256Hex } = await import("./provenance");

afterEach(() => {
  phase = "final";
  calls.length = 0;
});

const keys = (o: unknown) => Object.keys(o as object).sort();
/** Every key the realm writes is either read by the frontend or deliberately ignored (and none is missing). */
function expectKeys(o: unknown, read: string[], ignored: string[] = []) {
  expect(keys(o)).toEqual([...read, ...ignored].sort());
}

const STORE_KEYS = ["id", "owner", "label", "state", "createdHeight", "sealedHeight", "artworks", "slots", "onchainN", "ipfsN", "onchainBytes", "received", "complete", "nextUpload", "badge", "traitTypes", "tiers"];
const ARTWORK_KEYS = ["index", "kind", "mime", "size", "have", "complete", "editions", "slotStart", "slotEnd", "sha256", "digest", "cid", "title", "tier", "traits"];
const STATUS_KEYS = ["cid", "upload", "state", "store", "bound", "ready", "reason", "badge", "settled", "maxSupply", "slots"];
const COMPOSITION_KEYS = ["store", "sealed", "artworks", "slots", "tiers", "untiered", "traits"];
const TOKEN_HEAD_KEYS = ["collection", "tid", "revealed", "ready", "reason"];
const TOKEN_ART_KEYS = ["store", "artwork", "slot", "edition", "editions", "assignment", "kind", "mime", "mimeVerified", "size", "sha256", "digest", "cid", "uri", "tier", "tierSource", "title", "traits"];
const VECTORS = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../docs/test-vectors/upload-v2.json"), "utf8")) as {
  uploadCard: { fingerprint: string };
};
const svgOfDataUri = (uri: string) => {
  const d = decodeDataUri(uri);
  if (!d || d.mime !== "image/svg+xml") throw new Error(`not an SVG data URI: ${uri.slice(0, 40)}`);
  return new TextDecoder().decode(d.bytes);
};

describe("the Gno filetest really produced the fixtures", () => {
  it("has every scenario line", () => {
    expect(Object.keys(FX).length).toBeGreaterThanOrEqual(50);
    for (const n of ["assets.Store.draft", "assets.Store.sealed", "upload.Status.final", "upload.TokenArtwork.1", "core.TokenURI.1", "core.Launch.unbound", "core.Provenance.final"]) {
      expect(FX[n], n).toBeDefined();
    }
  });
});

describe("assets/v1 reads", () => {
  it("Store: every key is read; draft → partial → sealed drives the wizard's resume", async () => {
    for (const p of ["draft", "partial", "sealed"] as const) expectKeys(fx(`assets.Store.${p}`), STORE_KEYS);
    phase = "draft";
    const d = await liveRealms.uploadStore("1");
    expect(d).toMatchObject({ id: "1", sealed: false, artworks: 4, slots: 5, onchainN: 2, ipfsN: 2, received: 0, complete: false, nextUpload: 0, badge: "mixed", traitTypes: ["Colour", "Shape"], tiers: ["Common", "Rare", "Legendary"] });
    phase = "partial";
    expect(await liveRealms.uploadStore("1")).toMatchObject({ sealed: false, received: 107, nextUpload: 1 });
    phase = "sealed";
    const s = await liveRealms.uploadStore("1");
    expect(s).toMatchObject({ sealed: true, received: s.onchainBytes, complete: true, nextUpload: -1, sealedHeight: 123 });
    expect(calls.every((c) => c.pkg.endsWith("/assets/v1") && c.expr === 'Store("1")')).toBe(true);
  });

  it("Artworks: kinds, short mime names, have, digest and slot ranges", async () => {
    for (const a of fx("assets.Artworks.sealed") as unknown[]) expectKeys(a, ARTWORK_KEYS, ["mimeType"]);
    expectKeys(fx("assets.ArtworkJSON.1"), ARTWORK_KEYS, ["mimeType"]);
    phase = "draft";
    const draft = await liveRealms.storeArtworks("1", 0, 50);
    expect(draft.map((a) => [a.kind, a.mime, a.have, a.complete])).toEqual([
      ["chain", "image/svg+xml", 0, false],
      ["chain", "image/png", 0, false],
      ["ipfs", "image/png", 7000, true],
      ["ipfs", "image/jpeg", 2_000_000, true],
    ]);
    phase = "sealed";
    const list = await liveRealms.storeArtworks("1", 0, 50);
    expect(list.map((a) => [a.slotStart, a.slotEnd, a.editions])).toEqual([[0, 2, 2], [2, 3, 1], [3, 4, 1], [4, 5, 1]]);
    expect(list[0]!.traits).toEqual([{ trait_type: "Colour", value: "Red" }]);
    expect(list[2]!.cid).toMatch(/^bafkrei/);
    expect(parseCidV1(list[2]!.cid).digestHex).toBe(list[2]!.sha256); // raw CID = sha256 (chain-verified binding)
    expect(list[3]!.cid).toMatch(/^bafybei/);
    expect(parseCidV1(list[3]!.cid).digestHex).toBe(list[3]!.digest); // dag-pb: root digest, sha256 separate
    expect(calls.at(-1)!.expr).toBe('Artworks("1", 0, 20)'); // assets.MaxPage since upload review M1
  });

  it("Composition (inside SetComposition) and the wizard's live reads", async () => {
    expectKeys(fx("assets.Composition"), COMPOSITION_KEYS);
    phase = "partial";
    const st = await liveCreatorReads.store("1");
    expect(st).toMatchObject({ id: "1", sealed: false, received: 107, nextUpload: 1, boundTo: "" });
    const arts = await liveCreatorReads.artworks("1", 0, 50);
    expect(arts.map((a) => [a.mime, a.have, a.complete])).toEqual([["svg", 0, false], ["png", 0, false], ["png", 7000, true], ["jpeg", 2_000_000, true]]);
  });
});

describe("engines/upload reads", () => {
  it("Status: every key is read; ready only when bound, sealed and supply == slots", async () => {
    for (const n of ["draft", "closed", "final", "settled", "unbound"]) expectKeys(fx(`upload.Status.${n}`), STATUS_KEYS);
    phase = "final";
    expect(await liveRealms.uploadStatus("1")).toEqual({
      cid: "1", upload: true, state: "final", store: "1", bound: true, ready: true, reason: "ready", badge: "mixed", settled: false, maxSupply: 5, slots: 5,
    });
    phase = "settled";
    expect((await liveRealms.uploadStatus("1")).settled).toBe(true);
    const u = await liveRealms.uploadStatus("2");
    expect(u).toMatchObject({ ready: false, bound: false, reason: "unbound", badge: "unbound", state: "draft" });
    expect(await liveCreatorReads.status("2")).toMatchObject({ ready: false, reason: "unbound" });
    expect(fx("upload.StorageBadge")).toBe("mixed");
    expect(fx("upload.StorageBadge.unbound")).toBe("unbound");
  });

  it("SetComposition: the drop table shown before Final (D8)", async () => {
    expectKeys(fx("upload.SetComposition"), ["store", "ready", "reason", "set"], ["collection"]);
    const sc = await liveRealms.setComposition("1");
    expect(sc).toMatchObject({ store: "1", sealed: true, artworks: 4, slots: 5, ready: true, reason: "ready", untiered: { artworks: 1, slots: 1 } });
    expect(sc.tiers).toEqual([
      { name: "Common", artworks: 1, slots: 1 },
      { name: "Rare", artworks: 1, slots: 2 },
      { name: "Legendary", artworks: 1, slots: 1 },
    ]);
    expect(sc.traits).toEqual({ Colour: { Red: 2, Grey: 1, Blue: 1 }, Shape: { Round: 1, Square: 1 } });
  });

  it("TokenArtwork before Final: nothing to show; a never-bound collection cannot launch (T14 in core)", async () => {
    expectKeys(fx("upload.TokenArtwork.hidden"), TOKEN_HEAD_KEYS);
    phase = "closed";
    expect(await liveRealms.tokenArtwork("1", "1")).toEqual({ revealed: false, notReady: false, reason: "ready" });
    expect(fx("upload.TokenTraits.hidden")).toEqual([{ trait_type: "Status", value: "Unrevealed" }]);
    expect(fx("core.TokenTraits.hidden")).toEqual([{ trait_type: "Status", value: "Unrevealed" }]);
    expect(schemas.TokenMediaInfoSchema.parse(fx("core.TokenMediaInfo.hidden"))).toMatchObject({ source: "placeholder", uri: "", bytes: 0 });
    const l = fx("core.Launch.unbound") as { refused: boolean; error: string; state: string };
    expect(l).toMatchObject({ refused: true, state: "draft" });
    expect(l.error).toContain("launch refused by engine");
    expect(l.error).toContain("not bound");
  });

  it("TokenArtwork after Final = the local recomputation (salt → K → slot → artwork/edition); traits = TokenTraits", async () => {
    const prov = schemas.ProvenanceSchema.parse(fx("core.Provenance.final"));
    expect(prov.salt).toMatch(/^[0-9a-f]{64}$/);
    phase = "sealed";
    const arts = await liveRealms.storeArtworks("1", 0, 50);
    const ends = slotEndsOf(arts.map((a) => a.editions));
    phase = "final";
    const seen = new Set<number>();
    for (let tid = 1; tid <= 5; tid++) {
      const raw = fx(`upload.TokenArtwork.${tid}`);
      expectKeys(raw, [...TOKEN_HEAD_KEYS, ...TOKEN_ART_KEYS], ["mimeType"]);
      const ta = await liveRealms.tokenArtwork("1", String(tid));
      if (!ta.revealed) throw new Error("expected a revealed token");
      const local = await assignToken("1", prov.salt!, tid, ends);
      expect([ta.slot, ta.artwork, ta.edition, ta.assignment], `tid ${tid}`).toEqual([local.slot, local.index, local.edition, local.mode]);
      seen.add(ta.slot);
      const rec = arts[ta.artwork]!;
      expect(ta).toMatchObject({ collection: "1", tid: String(tid), store: "1", kind: rec.kind, mime: rec.mime, size: rec.size, sha256: rec.sha256, cid: rec.cid, digest: rec.digest, tier: rec.tier, title: rec.title, editions: rec.editions, tierSource: "creator" });
      expect(ta.traits).toEqual(fx(`upload.TokenTraits.${tid}`));
      // uri: "" for on-chain art (bytes via TokenImage), ipfs://<cid> for IPFS art
      expect((raw as { mimeVerified: boolean }).mimeVerified, `tid ${tid}`).toBe(ta.kind === "chain"); // upload review I6
      if (ta.kind === "chain") expect(ta.uri).toBe("");
      else {
        expect(ipfsUriCid(ta.uri)).toBe(ta.cid);
        expect(isCidV1(ta.cid)).toBe(true);
      }
    }
    expect(seen.size).toBe(5); // U-2: distinct slots
  });

  it("TokenImage: on-chain bytes verify against the record (sha256, size, header); IPFS tokens have no inline image", async () => {
    for (let tid = 1; tid <= 5; tid++) {
      const ta = await liveRealms.tokenArtwork("1", String(tid));
      if (!ta.revealed) throw new Error("expected a revealed token");
      const img = await liveRealms.tokenImage("1", String(tid));
      const uri = (fx(`upload.TokenURI.${tid}`) as { uri: string; error: boolean });
      expect(uri.error).toBe(false);
      if (ta.kind === "ipfs") {
        expect(img).toBe("");
        expect(uri.uri).toBe(`ipfs://${ta.cid}`);
        continue;
      }
      expect(uri.uri).toBe(img); // TokenURI == TokenImage for on-chain art
      const r = await verifyDataUri(img, { sha256: ta.sha256, size: ta.size, mime: ta.mime });
      expect(r.status, `tid ${tid}`).toBe("verified");
    }
  });

  it("TokenMetadata keeps the documented shape (wallets / indexers)", () => {
    for (let tid = 1; tid <= 5; tid++) {
      const md = fx(`upload.TokenMetadata.${tid}`) as Record<string, unknown>;
      expectKeys(md, ["name", "description", "image", "image_mime", "image_sha256", "image_size", "attributes", "properties"]);
      const p = md.properties as Record<string, unknown>;
      expect(p.tierSource).toBe("creator");
      expect(md.attributes).toEqual(fx(`upload.TokenTraits.${tid}`));
      expect(keys(p)).toEqual(
        ["collection", "store", "artwork", "edition", "storage", "title", "tier", "tierSource", "assignment", "fair", "mimeVerified", ...(p.storage === "ipfs" ? ["cid"] : [])].sort(),
      );
      expect(p.mimeVerified).toBe(p.storage === "onchain"); // upload review I6: an IPFS mime is the creator's claim
      // the adapter's image is core's TokenURI
      expect(md.image).toBe((fx(`core.TokenURI.${tid}`) as { uri: string }).uri);
    }
  });

  it("the engine record: media engine v2, fee 0 (D3), default traits, 16 KiB card cap; fingerprint = the reserved upload card", () => {
    const raw = fx("core.Engine.upload") as Record<string, unknown>;
    expect(raw).toMatchObject({ version: "2.0.0", kind: "media", maxMediaBytes: 262_144, maxSvgBytes: 16_384, traitTypes: ["Tier", "Edition", "Storage"] });
    const e = schemas.EngineSchema.parse(raw);
    expect(e.manifest).toMatchObject({ name: "Sinopia Upload", feeBps: 0, maxSVGBytes: 16_384, living: false });
    expect(e.fingerprint).toBe(VECTORS.uploadCard.fingerprint);
    // core's in-source reservation (config.gno, filled by WP-Z) carries the same value: the record is "source"-reserved
    const cfg = readFileSync(path.resolve(import.meta.dirname, "../../../realms/r/core/config.gno"), "utf8");
    const reserved = /\{"upload", "([^"]+)"/.exec(cfg)?.[1];
    expect(reserved).toBe(e.fingerprint);
    expect(raw).toMatchObject({ reservation: "source", priority: 0 });
  });

  it("core serves upload art (sinopia4, M-3/M-30): TokenURI = the verified file, card, real-name traits, metadata", async () => {
    expect(fx("core.CollectionTraitTypes")).toEqual(["Tier", "Colour", "Shape", "Edition", "Storage"]);
    for (let tid = 1; tid <= 5; tid++) {
      const s = String(tid);
      const ta = (await liveRealms.tokenArtwork("1", s)) as Extract<Awaited<ReturnType<typeof liveRealms.tokenArtwork>>, { revealed: true }>;
      const cu = fx(`core.TokenURI.${s}`) as { uri: string; error: boolean };
      expect(cu.error).toBe(false);
      expect(cu.uri).toBe((fx(`upload.TokenURI.${s}`) as { uri: string }).uri);
      const info = schemas.TokenMediaInfoSchema.parse(fx(`core.TokenMediaInfo.${s}`));
      expect(info.sha256).toBe(ta.sha256);
      expect(info.mime).toBe(ta.mime);
      const card = svgOfDataUri(fx(`core.TokenCard.${s}`) as string);
      if (ta.kind === "chain") {
        expect(info).toMatchObject({ source: "data", uri: "", bytes: ta.size });
        const r = await verifyDataUri(cu.uri, { sha256: ta.sha256, size: ta.size, mime: ta.mime });
        expect(r.status, `tid ${s}`).toBe("verified");
        const d = decodeDataUri(cu.uri)!;
        expect(await sha256Hex(d.bytes)).toBe(ta.sha256);
        if (ta.mime === "image/svg+xml") expect(card).toBe(new TextDecoder().decode(d.bytes));
        else {
          expect(checkImage(ta.mime, d.bytes).width).toBeGreaterThan(0);
          expect(card).toContain("stored on-chain");
        }
      } else {
        expect(info).toMatchObject({ source: "ipfs", uri: `ipfs://${ta.cid}`, bytes: 0 });
        expect(ipfsUriCid(cu.uri)).toBe(ta.cid);
        expect(card).toContain(ta.cid);
      }
      if (ta.mime !== "image/svg+xml" || ta.kind !== "chain") expect(card).toContain("full image: core TokenURI");
      expect(fx(`core.TokenTraits.${s}`)).toEqual(fx(`upload.TokenTraits.${s}`));
      const md = fx(`core.TokenMetadata.${s}`) as { name: string; image: string; image_mime?: string; image_sha256?: string; attributes: { trait_type: string; traitType: string; value: string }[] };
      expect(md.name).toBe(`Contract #${s}`);
      expect(md.image).toBe(cu.uri);
      expect(md.image_mime).toBe(ta.mime);
      expect(md.image_sha256).toBe(ta.sha256);
      expect(md.attributes.map((a) => ({ trait_type: a.trait_type, value: a.value }))).toEqual(fx(`upload.TokenTraits.${s}`));
      expect(md.attributes.every((a) => a.traitType === a.trait_type)).toBe(true); // K-1 (Adena)
    }
  });

  it("the collection record names the upload engine and its store", async () => {
    const c = await liveRealms.collection("1");
    expect(c.engineID).toMatch(/\/engines\/upload$/);
    expect(storeIdOf(c.params)).toBe("1");
    expect(c.maxSupply).toBe(5);
  });
});
