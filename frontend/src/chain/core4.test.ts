import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ZodType } from "zod";

/**
 * The sinopia4 profile end to end (docs/mainnet/wp-c-api.md, C1 frozen):
 * this file loads deploy/chains/onyx-1.sinopia4.json as the build profile, so
 * every module below runs exactly as a `NEXT_PUBLIC_PROFILE=onyx-1.sinopia4`
 * build would. The sinopia3 behaviour stays covered by the other test files
 * (default profile onyx-1).
 *
 * Golden JSON is not written by hand: it is the `// Output:` of
 * realms/r/core/z_core_contract_filetest.gno ("CONTRACT <name> <json>"), i.e.
 * what the real core writers print (Collection draft/open, Engine media and
 * superseded, Provenance open, TokenMediaInfo for the four sources, TokenURI,
 * TokenCard, CollectionsByEngine, ReservedFingerprints, Reservation, the
 * ReservationCommit preimage and the open salt). A core change fails the Gno
 * filetest first and, once its golden is updated, this file (same pattern as
 * uploadContract.test.ts). No live sinopia4 read is possible yet (not deployed).
 */

vi.mock("@/config/chain", async (orig) => {
  const actual = await orig<typeof import("@/config/chain")>();
  const raw = (await import("../../../deploy/chains/onyx-1.sinopia4.json")).default;
  return { ...actual, chain: actual.parseProfile(raw), PROFILE_ID: "onyx-1.sinopia4" };
});

const FILETEST = path.resolve(import.meta.dirname, "../../../realms/r/core/z_core_contract_filetest.gno");
const SRC = readFileSync(FILETEST, "utf8");
const FX: Record<string, string> = {};
for (const line of SRC.slice(SRC.indexOf("// Output:")).split("\n")) {
  const m = /^\/\/ CONTRACT (\S+) (.*)$/.exec(line);
  if (m) FX[m[1]!] = m[2]!;
}
const fx = <T = Record<string, unknown>>(name: string): T => {
  const s = FX[name];
  if (s === undefined) throw new Error(`fixture ${name} missing from ${FILETEST}`);
  return JSON.parse(s) as T;
};

const NS = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4";
const CORE = `${NS}/core`;
// msgs tests (no core JSON involved)
const CREATOR = "g1nelq24z8gwzmusc82fhacxpe9s785s68l8l2ap";
const OTHER = "g1rgkq0xffznzrsempr4hqqgh5u6g7fnz3x9lr0s";

type Obj = Record<string, unknown>;
const OPEN = fx("Collection.open");
const DRAFT = fx("Collection.draft");
const OPEN_CID = OPEN.cid as string;
const DRAFT_CID = DRAFT.cid as string;
const ENGINE_MEDIA = fx("Engine.media");
const ENGINE_SUPERSEDED = fx("Engine.superseded");
const MEDIA_INFO: Record<string, Obj> = {
  data: fx("TokenMediaInfo.data"),
  ipfs: fx("TokenMediaInfo.ipfs"),
  card: fx("TokenMediaInfo.card"),
  placeholder: fx("TokenMediaInfo.placeholder"),
};
const RESERVATION = fx("Reservation.active");
// "art|fpres|v1|<chain>|<fp>|<author>|<salt>" as core computed it
const [, , , FX_CHAIN, FX_FP, FX_AUTHOR, FX_SALT] = fx<string>("ReservationCommit.preimage").split("|") as string[];

// access policy (I-19): the licensed engine and the three actors of the filetest
const ENGINE_LICENSED = fx("Engine.licensed");
const COLL_LICENSED = fx("Collection.licensed");
const LID = ENGINE_LICENSED.id as string;
const FX_ENGINE_AUTHOR = ENGINE_LICENSED.author as string;
const FX_CREATOR = COLL_LICENSED.creator as string;
const FX_SQUATTER = ENGINE_SUPERSEDED.author as string;

const str = (s: string) => `(${JSON.stringify(s)} string)`;
const pair = (s: string) => `(${JSON.stringify(s)} string)\n(nil error)`;
const raw = (name: string) => str(FX[name]!);
/** A fixture that is a Go string (printed JSON-quoted): qeval returns its value. */
const sval = (name: string) => str(fx<string>(name));

const ANSWERS: Record<string, string> = {
  "Version()": str(fx<string>("Version")),
  [`Collection("${OPEN_CID}")`]: raw("Collection.open"),
  [`Collection("${DRAFT_CID}")`]: raw("Collection.draft"),
  [`Engine("${ENGINE_SUPERSEDED.id as string}")`]: raw("Engine.superseded"),
  [`Engine("${ENGINE_MEDIA.id as string}")`]: raw("Engine.media"),
  [`Provenance("${OPEN_CID}")`]: raw("Provenance.open"),
  [`TokenMediaInfo("${OPEN_CID}", "1")`]: raw("TokenMediaInfo.data"),
  [`TokenMediaInfo("${OPEN_CID}", "2")`]: raw("TokenMediaInfo.ipfs"),
  [`TokenMediaInfo("${OPEN_CID}", "3")`]: raw("TokenMediaInfo.card"),
  [`TokenMediaInfo("${DRAFT_CID}", "1")`]: raw("TokenMediaInfo.placeholder"),
  [`TokenURI("${OPEN_CID}", "1")`]: pair(fx<string>("TokenURI.data")),
  [`TokenCard("${OPEN_CID}", "3")`]: pair(fx<string>("TokenCard.card")),
  [`CollectionsByEngine("${ENGINE_MEDIA.id as string}", 0, 50)`]: raw("CollectionsByEngine.media"),
  "ReservedFingerprints()": raw("ReservedFingerprints"),
  [`Reservation(address("${FX_AUTHOR}"), "${RESERVATION.commit as string}")`]: raw("Reservation.active"),
  [`Reservation(address("${CREATOR}"), "${RESERVATION.commit as string}")`]: raw("Reservation.none"),
  // engine access policy (I-19)
  [`Engine("${LID}")`]: raw("Engine.licensed"),
  [`Collection("${COLL_LICENSED.cid as string}")`]: raw("Collection.licensed"),
  [`EnginePolicy("${LID}")`]: sval("EnginePolicy.default"),
  [`Licence("${LID}", address("${FX_CREATOR}"))`]: raw("Licence.creator"),
  [`Licence("${LID}", address("${FX_SQUATTER}"))`]: raw("Licence.none"),
  [`Licences("${LID}", 0, 50)`]: raw("Licences"),
  [`ParamsTaken("${LID}", "p1")`]: sval("ParamsTaken.p1"),
  [`ParamsTaken("${LID}", "p2")`]: sval("ParamsTaken.free"),
  // CreateRefusal.ok and .closed ask the same question before/after the policy change: OVERRIDE switches
  [`CreateRefusal("${LID}", address("${FX_CREATOR}"), "p2")`]: sval("CreateRefusal.ok"),
  [`CreateRefusal("${LID}", address("${FX_SQUATTER}"), "")`]: sval("CreateRefusal.licence"),
  [`CreateRefusal("${LID}", address("${FX_ENGINE_AUTHOR}"), "p1")`]: sval("CreateRefusal.params"),
};
/** Per-test answers that win over ANSWERS (one expression, two chain states). */
const OVERRIDE: Record<string, string> = {};

const seen: string[] = [];
vi.mock("./rpc", async (orig) => ({
  ...(await orig<typeof import("./rpc")>()),
  qeval: vi.fn(async (pkg: string, expr: string) => {
    seen.push(`${pkg}.${expr}`);
    const a = OVERRIDE[expr] ?? ANSWERS[expr];
    if (a === undefined) throw new Error(`unexpected qeval ${expr}`);
    return a;
  }),
}));

const { chain } = await import("@/config/chain");
const { CORE_API, coreCallShapes } = await import("./coreApi");
const { liveRealms } = await import("./realms.live");
const msgs = await import("./msgs");
const { describeTx } = await import("./summary");
const { realmAddress } = await import("./address");
const prov = await import("./provenance");

const access = await import("./access");
const actions = await import("./actions");
const { PreflightError } = await import("./errors");

afterEach(() => {
  seen.length = 0;
  for (const k of Object.keys(OVERRIDE)) delete OVERRIDE[k];
});

describe("sinopia4 profile", () => {
  it("is selected and speaks core API 4", () => {
    expect(chain.realms.core).toBe(CORE);
    expect(chain.coreApi).toBe(4);
    expect(CORE_API).toBe(4);
    expect(coreCallShapes().approve).toEqual({ cid: 0, to: 1, tid: 2 });
  });
});

describe("sinopia4 reads (golden core JSON from z_core_contract_filetest)", () => {
  it("Version()", async () => {
    expect(await liveRealms.coreVersion()).toBe("sinopia-core/4");
  });

  it("collection JSON: mode, per-collection trait types, typed salt, open badge", async () => {
    const c = await liveRealms.collection(OPEN_CID);
    expect(c.mode).toBe("open");
    expect(c.badge).toBe("open");
    expect(c.salt).toBe(fx<string>("Salt.open"));
    expect(c.traitTypes).toEqual(["Mood"]);
    const d = await liveRealms.collection(DRAFT_CID);
    expect(d.mode).toBeUndefined();
    expect(d.badge).toBe("pending");
    expect(d.salt).toBeUndefined();
    expect(d.traitTypes).toEqual(["Colour", "Mood"]);
  });

  it("an unknown seed mode fails the parse (unknown fairness is never shown as known)", async () => {
    const { CollectionSchema } = await import("./schemas");
    expect(() => CollectionSchema.parse({ ...OPEN, mode: "lottery" })).toThrow();
    expect(CollectionSchema.parse({ ...OPEN, mode: "reveal", badge: "2/2" }).mode).toBe("reveal");
  });

  it("engine JSON: superseded status and the new registry keys", async () => {
    const e = await liveRealms.engine(ENGINE_SUPERSEDED.id as string);
    expect(e.status).toBe("superseded");
    expect(e.supersededBy).toBe("gno.land/r/test/ccart");
    expect(e.deprecatedBy).toBeNull();
    expect(e.reservation).toBe("");
    expect(e.manifest.kind).toBe("svg");
    expect(e.collections).toBe(0);
    const m = await liveRealms.engine(ENGINE_MEDIA.id as string);
    expect(m.manifest.kind).toBe("media");
    expect(m.manifest.maxMediaBytes).toBe(1024);
    expect(m.reservation).toBe("");
    expect(m.collections).toBe(2);
    expect(m.claimed).toBe(true);
  });

  it("open provenance parses and verifies against the open salt rule", async () => {
    const p = await liveRealms.provenance(OPEN_CID);
    expect(p.mode).toBe("open");
    expect(p.badge).toBe("open");
    expect(p.creatorSecret).toBeNull();
    expect(prov.expectedBadge(p)).toBe("open");
  });

  it("TokenMediaInfo: the four sources, payload-free", async () => {
    expect(await liveRealms.tokenMediaInfo(OPEN_CID, "1")).toEqual(MEDIA_INFO.data);
    expect(await liveRealms.tokenMediaInfo(OPEN_CID, "2")).toEqual(MEDIA_INFO.ipfs);
    expect(MEDIA_INFO.ipfs).toMatchObject({ source: "ipfs", mime: "image/webp" });
    expect((await liveRealms.tokenMediaInfo(OPEN_CID, "3"))?.source).toBe("card");
    expect((await liveRealms.tokenMediaInfo(DRAFT_CID, "1"))?.source).toBe("placeholder");
    const { TokenMediaInfoSchema } = await import("./schemas");
    // data without a hash, an http(s) URI, uri on a non-ipfs source: refused
    expect(() => TokenMediaInfoSchema.parse({ ...MEDIA_INFO.data, sha256: "" })).toThrow();
    expect(() => TokenMediaInfoSchema.parse({ ...MEDIA_INFO.ipfs, uri: "https://evil.example/x.png" })).toThrow();
    expect(() => TokenMediaInfoSchema.parse({ ...MEDIA_INFO.card, uri: MEDIA_INFO.ipfs!.uri })).toThrow();
    expect(() => TokenMediaInfoSchema.parse({ ...MEDIA_INFO.data, bytes: 262_145 })).toThrow();
  });

  it("tokenImage reads the file from core.TokenURI only when TokenMediaInfo says data", async () => {
    const uri = fx<string>("TokenURI.data");
    expect(uri.startsWith("data:image/png;base64,")).toBe(true);
    expect(await liveRealms.tokenImage(OPEN_CID, "1")).toBe(uri);
    expect(seen).toEqual([`${CORE}.TokenMediaInfo("${OPEN_CID}", "1")`, `${CORE}.TokenURI("${OPEN_CID}", "1")`]);
    seen.length = 0;
    expect(await liveRealms.tokenImage(OPEN_CID, "2")).toBe(""); // ipfs
    expect(await liveRealms.tokenImage(OPEN_CID, "3")).toBe(""); // card: core refused the file
    expect(await liveRealms.tokenImage(DRAFT_CID, "1")).toBe(""); // placeholder
    expect(seen.every((s) => s.includes("TokenMediaInfo"))).toBe(true);
    expect(seen.some((s) => s.includes("engines/upload"))).toBe(false);
    // the IPFS token's TokenURI is the ipfs:// URI as is (never fetched as an image source)
    expect(fx<string>("TokenURI.ipfs")).toBe(MEDIA_INFO.ipfs!.uri);
  });

  it("TokenCard, CollectionsByEngine, ReservedFingerprints, Reservation", async () => {
    expect(await liveRealms.tokenCard(OPEN_CID, "3")).toBe(fx<string>("TokenCard.card"));
    const list = await liveRealms.collectionsByEngine(ENGINE_MEDIA.id as string, 0, 500);
    expect(list?.map((c) => c.id)).toEqual([DRAFT_CID, OPEN_CID]);
    const fps = await liveRealms.reservedFingerprints();
    expect(fps.map((f) => f.name)).toEqual([
      "genesis", "kilim", "strata", "rubrica", "cantiere", "giornate", "upload",
      "kilimv2", "stratav2", "rubricav2", "cantierev2", "giornatev2", "sima", "cinar", "katman", "pafta", "ebru",
    ]);
    expect(fps.every((f) => /^[0-9a-f]{64}$/.test(f.fingerprint))).toBe(true);
    const r = await liveRealms.reservation(FX_AUTHOR!, RESERVATION.commit as string);
    expect(r).toMatchObject({ active: true, validFrom: (RESERVATION.height as number) + 1 });
    expect(await liveRealms.reservation(CREATOR, RESERVATION.commit as string)).toBeNull();
  });
});

describe("sinopia4 msgs allowlist (K-1 argument order)", () => {
  it("core.Approve(cid, to, tid) names the sinopia4 market", async () => {
    const market = await realmAddress(chain.realms.market);
    const m = await msgs.approveMarketMsg(CREATOR, "1", "4");
    expect(m).toEqual({
      type: "/vm.m_call",
      value: { caller: CREATOR, send: "", max_deposit: "310000ugnot", pkg_path: CORE, func: "Approve", args: ["1", market, "4"] },
    });
    await expect(msgs.assertAllowed([m], CREATOR)).resolves.toHaveLength(1);
  });

  it("refuses the sinopia3 order and an Approve to anyone but the market", async () => {
    const market = await realmAddress(chain.realms.market);
    const v3 = { ...(await msgs.approveMarketMsg(CREATOR, "1", "4")) };
    v3.value = { ...v3.value, args: ["1", "4", market] };
    await expect(msgs.assertAllowed([v3], CREATOR)).rejects.toThrow(msgs.MsgValidationError);
    const other = { ...v3, value: { ...v3.value, args: ["1", OTHER, "4"] } };
    await expect(msgs.assertAllowed([other], CREATOR)).rejects.toThrow(/market realm/);
  });

  it("listMsgs: Approve (new order) + market.List (unchanged)", async () => {
    const market = await realmAddress(chain.realms.market);
    const [a, l] = await msgs.listMsgs(CREATOR, "1", "4", 10_000_000);
    expect(a!.value.args).toEqual(["1", market, "4"]);
    expect(l!.value).toMatchObject({ pkg_path: `${NS}/market/v1`, func: "List", args: ["1", "4", "10000000"] });
    await expect(msgs.assertAllowed([a!, l!], CREATOR)).resolves.toHaveLength(2);
  });

  it("core.TransferFrom(cid, from, to, tid): from = the signer, no coins", async () => {
    const t = msgs.transferMsg(CREATOR, "1", "4", OTHER);
    expect(t.value).toEqual({ caller: CREATOR, send: "", max_deposit: "310000ugnot", pkg_path: CORE, func: "TransferFrom", args: ["1", CREATOR, OTHER, "4"] });
    await expect(msgs.assertAllowed([t], CREATOR)).resolves.toHaveLength(1);
    // someone else's token, to self, coins attached, the sinopia3 order: refused
    const fromOther = { ...t, value: { ...t.value, args: ["1", OTHER, CREATOR, "4"] } };
    await expect(msgs.assertAllowed([fromOther], CREATOR)).rejects.toThrow(/connected account/);
    const toSelf = { ...t, value: { ...t.value, args: ["1", CREATOR, CREATOR, "4"] } };
    await expect(msgs.assertAllowed([toSelf], CREATOR)).rejects.toThrow(/recipient/);
    const paid = { ...t, value: { ...t.value, send: "1ugnot" } };
    await expect(msgs.assertAllowed([paid], CREATOR)).rejects.toThrow(/exactly 0/);
    const v3order = { ...t, value: { ...t.value, args: ["1", "4", CREATOR, OTHER] } };
    await expect(msgs.assertAllowed([v3order], CREATOR)).rejects.toThrow(/argument 2 is invalid/);
    expect(() => msgs.transferMsg(CREATOR, "1", "4", CREATOR)).toThrow(/recipient/);
  });

  it("allowedCalls lists the sinopia4 core calls, nothing of sinopia3", () => {
    const calls = msgs.allowedCalls();
    const core = calls.filter((c) => c.pkgPath === CORE).map((c) => c.func);
    expect(core).toEqual(expect.arrayContaining(["Approve", "TransferFrom", "RevealCreatorSecret", "Finalize"]));
    expect(calls.every((c) => c.pkgPath.startsWith(`${NS}/`))).toBe(true);
  });

  it("the signing summary reads the new argument order", async () => {
    const market = await realmAddress(chain.realms.market);
    const checked = await msgs.assertAllowed(
      [await msgs.approveMarketMsg(CREATOR, "1", "4"), msgs.transferMsg(CREATOR, "1", "5", OTHER)],
      CREATOR,
    );
    const s = describeTx(checked, CREATOR, 0n);
    const titles = s.lines.map((l) => l.title).join("\n");
    expect(titles).toContain(`token #4 of collection #1`);
    expect(titles).toContain(market.slice(0, 6));
    expect(titles).toMatch(/Send token #5 of collection #1 to g1rgkq/);
  });
});

describe("sinopia4 hash twins (values computed by core in the contract filetest)", () => {
  const h = (s: string) => createHash("sha256").update(s).digest("hex");

  it("open salt = sha256(art|open|v1|<chain>|<cid>) (core provenance.gno openSalt)", async () => {
    expect(prov.openSaltPreimage("art", FX_CHAIN!, OPEN_CID)).toBe(`art|open|v1|${FX_CHAIN}|${OPEN_CID}`);
    expect(await prov.openSaltOf("art", FX_CHAIN!, OPEN_CID)).toBe(fx<string>("Salt.open"));
    expect(h(`art|open|v1|${FX_CHAIN}|${OPEN_CID}`)).toBe(fx<string>("Salt.open"));
  });

  it("reservation commit = sha256(art|fpres|v1|<chain>|<fp>|<author>|<salt>) (core.ReservationCommit)", async () => {
    const pre = fx<string>("ReservationCommit.preimage");
    expect(prov.reservationCommitPreimage("art", FX_CHAIN!, FX_FP!, FX_AUTHOR!, FX_SALT!)).toBe(pre);
    expect(await prov.reservationCommitOf("art", FX_CHAIN!, FX_FP!, FX_AUTHOR!, FX_SALT!)).toBe(fx<string>("ReservationCommit.value"));
    expect(RESERVATION.commit).toBe(fx<string>("ReservationCommit.value"));
  });
});

describe("every CONTRACT line parses with the frontend schemas", () => {
  it("has a parser for each line of the golden output, and each parses", async () => {
    const { z } = await import("zod");
    const S = await import("./schemas");
    const text = z.string();
    const byPrefix: [RegExp, ZodType][] = [
      [/^Version$/, text.regex(/^sinopia-core\/4$/)],
      [/^Engine\./, S.EngineSchema],
      [/^Reservation\./, S.ReservationSchema],
      [/^ReservationCommit\./, text],
      [/^Collection\./, S.CollectionSchema],
      [/^TokenMediaInfo\./, S.TokenMediaInfoSchema],
      [/^Provenance\./, S.ProvenanceSchema],
      [/^Salt\./, text.regex(/^[0-9a-f]{64}$/)],
      [/^Token(URI|Card)\./, text],
      [/^TokenTraits\./, S.TraitSchema.array()],
      [/^TokenState\./, S.TokenStateSchema],
      [/^FirstOwner\./, text.regex(/^g1[02-9ac-hj-np-z]{38}$/)],
      [/^CollectionsByEngine\./, S.CollectionListSchema],
      [/^ReservedFingerprints$/, S.ReservedFingerprintListSchema],
      [/^EnginePolicy\./, S.EnginePolicy],
      [/^Licence\./, S.LicenceOrNullSchema],
      [/^Licences$/, S.LicenceListSchema],
      [/^Licensed\./, z.boolean()],
      [/^ParamsTaken\./, text.regex(/^(?:[1-9]\d{0,8})?$/)],
      [/^CreateRefusal\./, text.max(512)],
    ];
    const names = Object.keys(FX);
    expect(names.length).toBeGreaterThanOrEqual(37);
    for (const name of names) {
      const parser = byPrefix.find(([re]) => re.test(name))?.[1];
      expect(parser, `no parser for CONTRACT ${name}`).toBeDefined();
      expect(() => parser!.parse(JSON.parse(FX[name]!)), `CONTRACT ${name}`).not.toThrow();
    }
  });
});

describe("core-final round: first owner and non-transferable collections (I-20)", () => {
  it("TokenState carries the first owner, the same address FirstOwner reads", async () => {
    const S = await import("./schemas");
    const st = S.TokenStateSchema.parse(fx("TokenState.open"));
    expect(st.firstOwner).toBe(fx<string>("FirstOwner.open"));
    expect(st.firstOwner).toBe(OPEN.creator);
    // sinopia3 TokenState has no firstOwner
    const { firstOwner: _f, ...v3 } = fx("TokenState.open");
    void _f;
    expect(S.TokenStateSchema.parse(v3).firstOwner).toBeUndefined();
  });

  it("collection JSON: soulbound right after access; true only for the badge drop", async () => {
    const S = await import("./schemas");
    const sb = S.CollectionSchema.parse(fx("Collection.soulbound"));
    expect(sb.soulbound).toBe(true);
    expect(S.isSoulbound(sb)).toBe(true);
    expect(sb.royaltyBps).toBe(0);
    expect(sb.mode).toBe("open");
    expect(sb.state).toBe("final");
    for (const name of ["Collection.open", "Collection.draft", "Collection.licensed"]) {
      expect(S.CollectionSchema.parse(fx(name)).soulbound, name).toBe(false);
    }
    const keys = Object.keys(fx("Collection.soulbound"));
    expect(keys[keys.indexOf("access") + 1]).toBe("soulbound");
    const { soulbound: _s, ...v3 } = fx("Collection.soulbound");
    void _s;
    expect(S.isSoulbound(S.CollectionSchema.parse(v3))).toBe(false);
    expect(() => S.CollectionSchema.parse({ ...fx<Obj>("Collection.soulbound"), soulbound: "yes" })).toThrow();
  });

  it("create flow: mint.CreateSoulbound is allowlisted on sinopia4 with royalty 0 only, and summarised as such", async () => {
    const up = await import("./uploadTx");
    const spec = { name: "Badge", symbol: "BDG", description: "", storeId: "7", maxSupply: 3, royaltyBps: 0, expectedCid: "2", createFeeUgnot: 1_000_000n };
    const m = up.createMsg(CREATOR, { ...spec, soulbound: true });
    expect(m.value.func).toBe("CreateSoulbound");
    expect(m.value.pkg_path).toBe(chain.realms.mint);
    expect(up.createMsg(CREATOR, spec).value.func).toBe("Create");
    const checked = await msgs.assertAllowed([m], CREATOR);
    expect(describeTx(checked, CREATOR, 0n).lines[0]!.title).toMatch(/NON-TRANSFERABLE/);
    expect(() => up.createMsg(CREATOR, { ...spec, soulbound: true, royaltyBps: 500 })).toThrow(msgs.MsgValidationError);
    expect(up.creatorAllowlist().map((e) => e.func)).toContain("CreateSoulbound");
    expect(up.checkCollectionSpec({ name: "B", symbol: "B", description: "", royaltyBps: 0, soulbound: true })).toBeNull();
    expect(up.checkCollectionSpec({ name: "B", symbol: "B", description: "", royaltyBps: 100, soulbound: true })).toMatch(/royalty is 0%/);
  });

  it("market: List is refused before signing for a non-transferable collection", async () => {
    const { PreflightError } = await import("./errors");
    const { planList } = await import("./actions");
    const sb = fx<Obj>("Collection.soulbound");
    OVERRIDE[`Collection("${sb.cid as string}")`] = raw("Collection.soulbound");
    try {
      const c = await liveRealms.collection(sb.cid as string);
      await expect(planList(sb.creator as string, c, "1", 1_000_000)).rejects.toThrow(PreflightError);
      await expect(planList(sb.creator as string, c, "1", 1_000_000)).rejects.toThrow(/non-transferable/);
    } finally {
      delete OVERRIDE[`Collection("${sb.cid as string}")`];
    }
  });
});

describe("sinopia4 engine access policy (I-19) reads", () => {
  it("engine JSON: policy and live licence count", async () => {
    const l = await liveRealms.engine(LID);
    expect(l.policy).toBe("licensed");
    expect(l.licences).toBe(1);
    expect((await liveRealms.engine(ENGINE_MEDIA.id as string)).policy).toBe("open");
    const sq = await liveRealms.engine(ENGINE_SUPERSEDED.id as string);
    expect(sq).toMatchObject({ policy: "closed", licences: 0 });
    const { EngineSchema } = await import("./schemas");
    expect(() => EngineSchema.parse({ ...ENGINE_LICENSED, policy: "public" })).toThrow();
    expect(() => EngineSchema.parse({ ...ENGINE_LICENSED, licences: -1 })).toThrow();
  });

  it("collection JSON: access right after traitTypes, licence fee snapshotted", async () => {
    const c = await liveRealms.collection(COLL_LICENSED.cid as string);
    expect(c.access).toBe("licence");
    expect(c.engineFeeBps).toBe(100);
    expect((await liveRealms.collection(OPEN_CID)).access).toBe("open");
    expect((await liveRealms.collection(DRAFT_CID)).access).toBe("open");
    const keys = Object.keys(COLL_LICENSED);
    expect(keys[keys.indexOf("traitTypes") + 1]).toBe("access");
    const { CollectionSchema } = await import("./schemas");
    expect(() => CollectionSchema.parse({ ...COLL_LICENSED, access: "admin" })).toThrow();
    // sinopia3 JSON has no access key
    const { access: _a, ...v3 } = COLL_LICENSED;
    void _a;
    expect(CollectionSchema.parse(v3).access).toBeUndefined();
  });

  it("EnginePolicy: every registration starts closed", async () => {
    expect(await liveRealms.enginePolicy(LID)).toBe("closed");
  });

  it("Licence / Licences / Licensed", async () => {
    const l = await liveRealms.licence(LID, FX_CREATOR);
    expect(l).toEqual(fx("Licence.creator"));
    expect(l).toMatchObject({ engine: LID, holder: FX_CREATOR, maxCollections: 2, used: 1, feeBps: 100 });
    expect(await liveRealms.licence(LID, FX_SQUATTER)).toBeNull();
    expect(await liveRealms.licences(LID, 0, 50)).toEqual([l]);
    // Licensed(id, holder) = a licence with room
    expect(fx<boolean>("Licensed.creator")).toBe(l!.used < l!.maxCollections);
    expect(access.licenceFeeBps(l!, ENGINE_LICENSED.feeBps as number)).toBe(100);
    const { LicenceSchema } = await import("./schemas");
    expect(() => LicenceSchema.parse({ ...l, used: 3 })).toThrow(); // used never exceeds max
    expect(() => LicenceSchema.parse({ ...l, feeBps: 501 })).toThrow();
    expect(() => LicenceSchema.parse({ ...l, feeBps: -2 })).toThrow();
    expect(() => LicenceSchema.parse({ ...l, maxCollections: 1001, used: 0 })).toThrow();
    expect(LicenceSchema.parse({ ...l, feeBps: -1 }).feeBps).toBe(-1);
  });

  it("ParamsTaken: the first collection with the exact pair, else empty", async () => {
    expect(await liveRealms.paramsTaken(LID, "p1")).toBe(COLL_LICENSED.cid);
    expect(await liveRealms.paramsTaken(LID, "p2")).toBe("");
  });

  it("CreateRefusal: core's texts, classified for the creator", async () => {
    expect(await liveRealms.createRefusal(LID, FX_CREATOR, "p2")).toBe("");
    const lic = (await liveRealms.createRefusal(LID, FX_SQUATTER, ""))!;
    expect(access.classifyRefusal(lic)).toEqual({ kind: "no-licence", author: FX_ENGINE_AUTHOR });
    const par = (await liveRealms.createRefusal(LID, FX_ENGINE_AUTHOR, "p1"))!;
    expect(access.classifyRefusal(par)).toEqual({ kind: "params", cid: COLL_LICENSED.cid });
    expect(access.refusalMessage(access.classifyRefusal(par))).toMatch(/already used by collection #3 of another creator/);
    // the same question after the author closed the engine
    OVERRIDE[`CreateRefusal("${LID}", address("${FX_CREATOR}"), "p2")`] = sval("CreateRefusal.closed");
    const closed = (await liveRealms.createRefusal(LID, FX_CREATOR, "p2"))!;
    expect(access.classifyRefusal(closed)).toEqual({ kind: "closed", author: FX_ENGINE_AUTHOR });
    expect(access.refusalMessage(access.classifyRefusal(closed))).toBe("Closed — only the author can create with this engine.");
    expect(access.classifyRefusal(fx<string>("CreateRefusal.ok"))).toEqual({ kind: "none" });
  });
});

describe("sinopia4 engine access calls (author only)", () => {
  const ENGINE = LID;

  it("core.SetEnginePolicy(id, policy): golden message, no coins", async () => {
    const m = msgs.setEnginePolicyMsg(CREATOR, ENGINE, "open");
    expect(m).toEqual({
      type: "/vm.m_call",
      value: { caller: CREATOR, send: "", max_deposit: "100000ugnot", pkg_path: CORE, func: "SetEnginePolicy", args: [ENGINE, "open"] },
    });
    const [c] = await msgs.assertAllowed([m], CREATOR);
    expect(c!.gas).toBe(25_000_000);
    for (const p of ["closed", "licensed"]) expect(msgs.setEnginePolicyMsg(CREATOR, ENGINE, p).value.args[1]).toBe(p);
    expect(() => msgs.setEnginePolicyMsg(CREATOR, ENGINE, "public")).toThrow(msgs.MsgValidationError);
    expect(() => msgs.setEnginePolicyMsg(CREATOR, ENGINE, "Open")).toThrow(msgs.MsgValidationError);
    for (const bad of ["", "gno.land/p/x/engine", "gno.land/r/", "gno.land/r/a//b", "gno.land/r/A", `gno.land/r/${"a".repeat(250)}`]) {
      expect(() => msgs.setEnginePolicyMsg(CREATOR, bad, "open"), bad).toThrow(msgs.MsgValidationError);
    }
    const paid = { ...m, value: { ...m.value, send: "1ugnot" } };
    await expect(msgs.assertAllowed([paid], CREATOR)).rejects.toThrow(/exactly 0/);
    const deep = { ...m, value: { ...m.value, max_deposit: "100001ugnot" } };
    await expect(msgs.assertAllowed([deep], CREATOR)).rejects.toThrow(/max_deposit/);
  });

  it("core.GrantLicence(id, holder, maxCollections, feeBps): bounds as in access.gno", async () => {
    const m = msgs.grantLicenceMsg(CREATOR, ENGINE, OTHER, 3, -1);
    expect(m.value).toEqual({ caller: CREATOR, send: "", max_deposit: "310000ugnot", pkg_path: CORE, func: "GrantLicence", args: [ENGINE, OTHER, "3", "-1"] });
    await expect(msgs.assertAllowed([m], CREATOR)).resolves.toHaveLength(1);
    for (const [max, fee] of [[1, 0], [1000, 500], [7, 250]] as const) {
      await expect(msgs.assertAllowed([msgs.grantLicenceMsg(CREATOR, ENGINE, OTHER, max, fee)], CREATOR)).resolves.toHaveLength(1);
    }
    for (const [max, fee] of [[0, -1], [1001, -1], [1, -2], [1, 501], [1.5, 0], [1, 1.5]] as const) {
      expect(() => msgs.grantLicenceMsg(CREATOR, ENGINE, OTHER, max, fee), `${max}/${fee}`).toThrow(msgs.MsgValidationError);
    }
    expect(() => msgs.grantLicenceMsg(CREATOR, ENGINE, "g1notanaddress", 1, -1)).toThrow(msgs.MsgValidationError);
    expect(() => msgs.grantLicenceMsg(CREATOR, ENGINE, CREATOR, 1, -1)).toThrow(/needs no licence/);
    const toSelf = { ...m, value: { ...m.value, args: [ENGINE, CREATOR, "3", "-1"] } };
    await expect(msgs.assertAllowed([toSelf], CREATOR)).rejects.toThrow(/needs no licence/);
    for (const args of [[ENGINE, OTHER, "03", "-1"], [ENGINE, OTHER, "3", "-0"], [ENGINE, OTHER, "3", "050"], [ENGINE, OTHER, "3"]]) {
      await expect(msgs.assertAllowed([{ ...m, value: { ...m.value, args } }], CREATOR), args.join(",")).rejects.toThrow(msgs.MsgValidationError);
    }
  });

  it("core.RevokeLicence(id, holder)", async () => {
    const m = msgs.revokeLicenceMsg(CREATOR, ENGINE, OTHER);
    expect(m.value).toEqual({ caller: CREATOR, send: "", max_deposit: "100000ugnot", pkg_path: CORE, func: "RevokeLicence", args: [ENGINE, OTHER] });
    await expect(msgs.assertAllowed([m], CREATOR)).resolves.toHaveLength(1);
    expect(() => msgs.revokeLicenceMsg(CREATOR, ENGINE, "nope")).toThrow(msgs.MsgValidationError);
  });

  it("allowedCalls lists the three; the signing summary names them", async () => {
    const core = msgs.allowedCalls().filter((c) => c.pkgPath === CORE).map((c) => c.func);
    expect(core).toEqual(expect.arrayContaining(["SetEnginePolicy", "GrantLicence", "RevokeLicence"]));
    const checked = await msgs.assertAllowed(
      [msgs.setEnginePolicyMsg(CREATOR, ENGINE, "licensed"), msgs.grantLicenceMsg(CREATOR, ENGINE, OTHER, 2, 150), msgs.revokeLicenceMsg(CREATOR, ENGINE, OTHER)],
      CREATOR,
    );
    const titles = describeTx(checked, CREATOR, 0n).lines.map((l) => l.title);
    expect(titles[0]).toMatch(/access policy of engine gno\.land\/r\/test\/ccart to “licensed”/);
    expect(titles[1]).toMatch(/up to 2 collections .* engine fee 1\.5%/);
    expect(titles[2]).toMatch(/Revoke the licence of g1rgkq/);
  });

  it("planners: the author only, pre-flight mirrors access.gno", async () => {
    const p = await actions.planSetEnginePolicy(FX_ENGINE_AUTHOR, LID, "open");
    expect(p.messages[0]!.value).toMatchObject({ func: "SetEnginePolicy", args: [LID, "open"] });
    await expect(actions.planSetEnginePolicy(FX_ENGINE_AUTHOR, LID, "closed")).rejects.toThrow(/already closed/);
    await expect(actions.planSetEnginePolicy(FX_CREATOR, LID, "open")).rejects.toThrow(PreflightError);
    // re-grant: max may not drop below used (1)
    const g = await actions.planGrantLicence(FX_ENGINE_AUTHOR, LID, FX_CREATOR, 1, -1);
    expect(g.messages[0]!.value.args).toEqual([LID, FX_CREATOR, "1", "-1"]);
    await expect(actions.planGrantLicence(FX_ENGINE_AUTHOR, LID, FX_ENGINE_AUTHOR, 1, -1)).rejects.toThrow(/needs no licence/);
    const r = await actions.planRevokeLicence(FX_ENGINE_AUTHOR, LID, FX_CREATOR);
    expect(r.messages[0]!.value).toMatchObject({ func: "RevokeLicence", args: [LID, FX_CREATOR] });
    await expect(actions.planRevokeLicence(FX_ENGINE_AUTHOR, LID, FX_SQUATTER)).rejects.toThrow(/holds no licence/);
    // superseded engine: no policy change, a revoke would still be allowed
    await expect(actions.planSetEnginePolicy(FX_SQUATTER, ENGINE_SUPERSEDED.id as string, "open")).rejects.toThrow(/superseded/);
  });
});
