import { describe, expect, it } from "vitest";
import { chain } from "@/config/chain";
import { allowedCalls, assertAllowed, MsgValidationError, type MsgCall } from "./msgs";
import { sha256Hex } from "./provenance";
import {
  addArtworksGas,
  addArtworksMsg,
  addPhaseMsg,
  appendBytesMsg,
  appendOps,
  assertCreatorAllowed,
  base64Len,
  batchTxs,
  bindMsg,
  bytesToBase64,
  checkArtworkSet,
  checkCollectionSpec,
  checkLine,
  checkName,
  checkPhases,
  checkStoreSpec,
  checkValue,
  creatorAllowlist,
  creatorRealms,
  CREATOR_SPECS,
  createMsg,
  engineCreateMsg,
  estimateCosts,
  launchMsg,
  LIMITS,
  lineOf,
  newStoreMsg,
  normalizeCid,
  packOps,
  PACK,
  parseLine,
  PLAIN_FORBIDDEN,
  prepareCreatorTx,
  progressOf,
  rawCidFromSha256,
  reconcile,
  revealCreatorSecretMsg,
  sealMsg,
  storagePriceUgnot,
  truncateMsg,
  tryParseCid,
  UploadMismatchError,
  uploadEngineId,
  type ArtworkLine,
  type ArtworkView,
} from "./uploadTx";

const CREATOR = "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06";
const OTHER = "g1nelq24z8gwzmusc82fhacxpe9s785s68l8l2ap";
const EMPTY_SHA = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);
const r = creatorRealms();

const chainLine = (over: Partial<ArtworkLine> = {}): ArtworkLine => ({
  kind: "chain", mime: "png", size: 1000, sha256: SHA_A, cid: "", editions: 1, tier: "", title: "One", values: [], ...over,
});

describe("realm paths come from the chain profile", () => {
  it("uses the profile's assets / upload realms and upload engine", () => {
    expect(r.assets).toBe(chain.realms.assets ?? `${chain.namespace}/assets/v1`);
    expect(r.upload).toBe(chain.realms.upload ?? `${chain.namespace}/engines/upload`);
    expect(uploadEngineId()).toBe(chain.uploadEngine ?? r.upload);
    expect(storagePriceUgnot()).toBe(BigInt(chain.storagePriceUgnot));
  });

  it("is part of the one allowlist in msgs.ts, next to the trade calls", () => {
    const all = allowedCalls().map((e) => `${e.pkgPath.split("/").slice(-2).join("/")}.${e.func}`);
    expect(all).toEqual([
      "mint/v1.Mint", "sinopia3/core.Approve", "sinopia3/core.TransferFrom", "market/v1.List", "market/v1.Buy", "market/v1.Cancel", "market/v1.UpdatePrice",
      ...creatorAllowlist().map((e) => `${e.pkgPath.split("/").slice(-2).join("/")}.${e.func}`),
    ]);
  });

  it("AppendBytes gas: ≈ 600M for the chunk that completes a 16 KiB SVG, ≈ 50M for a 256 KiB raster chunk", () => {
    const svg = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg">${"x".repeat(16_384 - 46)}</svg>`);
    expect(svg.length).toBe(16_384);
    const gasOf = (m: MsgCall) => CREATOR_SPECS.find((s) => s.func === "AppendBytes")!.gas(m.value.args);
    const svgGas = gasOf(appendBytesMsg(CREATOR, "7", 0, 0, svg));
    expect(svgGas).toBeGreaterThanOrEqual(580_000_000);
    expect(svgGas).toBeLessThanOrEqual(620_000_000);
    const png = new Uint8Array(LIMITS.maxChunk);
    png.set([0x89, 0x50, 0x4e, 0x47]);
    const pngGas = gasOf(appendBytesMsg(CREATOR, "7", 1, 0, png));
    expect(pngGas).toBeGreaterThanOrEqual(45_000_000);
    expect(pngGas).toBeLessThanOrEqual(60_000_000);
    // a small SVG costs less (AssertSVG is linear in the file size); a raster tail past 16 KiB is never priced as SVG
    expect(gasOf(appendBytesMsg(CREATOR, "7", 0, 0, svg.subarray(0, 2_000)))).toBeLessThan(150_000_000);
    expect(gasOf(appendBytesMsg(CREATOR, "7", 1, 20_000, png.subarray(0, 1_000)))).toBeLessThan(60_000_000);
  });

  it("a sinopia3 profile has no non-transferable create (CreateSoulbound is sinopia4 only)", () => {
    expect(() =>
      createMsg(CREATOR, { name: "B", symbol: "B", description: "", storeId: "7", maxSupply: 1, royaltyBps: 0, expectedCid: "2", createFeeUgnot: 1n, soulbound: true }),
    ).toThrow(/CreateSoulbound is not an allowed call/);
    expect(checkCollectionSpec({ name: "B", symbol: "B", description: "", royaltyBps: 0, soulbound: true })).toMatch(/sinopia4/);
    expect(checkCollectionSpec({ name: "B", symbol: "B", description: "", royaltyBps: 0 })).toBeNull();
  });

  it("lists every creator call for the integrator, nothing else", () => {
    const list = creatorAllowlist().map((e) => `${e.pkgPath.split("/").slice(-2).join("/")}.${e.func}`);
    expect(list).toEqual([
      "assets/v1.NewStore", "assets/v1.AddArtworks", "assets/v1.AppendBytes", "assets/v1.Truncate", "assets/v1.Seal",
      "mint/v1.Create", "engines/upload.Bind", "engines/upload.Unbind", "mint/v1.AddPhase", "mint/v1.Launch", "mint/v1.Reserve",
      "sinopia3/core.RevealCreatorSecret", "sinopia3/core.Finalize", "engines/upload.Settle",
    ]);
  });
});

describe("golden creator MsgCall JSON (argument order = realm signatures)", () => {
  it("assets.NewStore(label, traitTypes, tiers)", () => {
    expect(newStoreMsg(CREATOR, "Harbour", ["Background", "Mood"], ["Common", "Rare"])).toEqual({
      type: "/vm.m_call",
      // (7,000 + 7 + 15 + 11 + 4 × 150) B × 100 ugnot × 1.5 = 1,144,950 (z_bytes_upload_store2: 7,200 B measured for 2 types + 2 tiers)
      value: { caller: CREATOR, send: "", max_deposit: "1144950ugnot", pkg_path: r.assets, func: "NewStore", args: ["Harbour", "Background|Mood", "Common|Rare"] },
    });
  });

  it("assets.AddArtworks(storeID, batch): one line per artwork, exactly one value per trait type", () => {
    const m = addArtworksMsg(CREATOR, "7", [chainLine({ values: ["Blue"] }), chainLine({ sha256: SHA_B, kind: "ipfs", cid: rawCidFromSha256(SHA_B), title: "Two", tier: "Rare", editions: 3, values: [""] })]);
    expect(m.value.args).toEqual(["7", `chain|png|1000|${SHA_A}||1||One|Blue\nipfs|png|1000|${SHA_B}|${rawCidFromSha256(SHA_B)}|3|Rare|Two|`]);
    expect(m.value.args[1]!.split("\n")[0]!.split("|")).toHaveLength(9);
    expect(m.value.send).toBe("");
  });

  it("assets.AppendBytes(storeID, idx, offset, chunk []byte): chunk travels as base64", () => {
    const chunk = new Uint8Array([0, 1, 2, 250, 251, 252]);
    const m = appendBytesMsg(CREATOR, "7", 2, 512, chunk);
    expect(m.value.args).toEqual(["7", "2", "512", "AAEC+vv8"]);
    expect(base64Len(m.value.args[3]!)).toBe(6);
  });

  it("Truncate, Seal, Bind, RevealCreatorSecret", () => {
    expect(truncateMsg(CREATOR, "7", 3).value.args).toEqual(["7", "3"]);
    expect(sealMsg(CREATOR, "7").value.func).toBe("Seal");
    expect(bindMsg(CREATOR, "12").value).toMatchObject({ pkg_path: r.upload, func: "Bind", args: ["12"], send: "" });
    expect(revealCreatorSecretMsg(CREATOR, "12", "ab".repeat(32)).value).toMatchObject({ pkg_path: r.core, args: ["12", "ab".repeat(32)] });
  });

  it("mint.Create sends the create fee, names the upload engine and store params, and pins the expected id", () => {
    const m = createMsg(CREATOR, { name: "Harbour", symbol: "HRB", description: "", storeId: "7", maxSupply: 25, royaltyBps: 500, expectedCid: "13", createFeeUgnot: 10_000_000n });
    expect(m.value).toMatchObject({
      pkg_path: r.mint,
      func: "Create",
      send: "10000000ugnot",
      args: ["Harbour", "HRB", "", uploadEngineId(), "store:7", "25", "500", "", "", "13"],
    });
  });

  it("mint.AddPhase and mint.Launch", () => {
    const p = addPhaseMsg(CREATOR, "13", { kind: "public", set: "", startHeight: 1000, endHeight: 2000, startPrice: 1_000_000n, floorPrice: 1_000_000n, stepBlocks: 0, stepAmount: 0n, walletCap: 2 });
    expect(p.value.args).toEqual(["13", "public", "", "1000", "2000", "1000000", "1000000", "0", "0", "2"]);
    const l = launchMsg(CREATOR, "13", "c".repeat(64), 1017, true);
    expect(l.value.args).toEqual(["13", "c".repeat(64), "1017", "true", ""]);
  });
});

describe("the one allowlist (msgs.ts assertAllowed) fails closed for creator calls", () => {
  const ok = () => sealMsg(CREATOR, "7");
  const tweak = (f: (m: MsgCall) => void) => {
    const m = structuredClone(ok());
    f(m);
    return m;
  };

  it("accepts its own messages", async () => {
    expect(await assertCreatorAllowed([ok()], CREATOR)).toHaveLength(1);
    expect(await assertAllowed([ok()], CREATOR)).toHaveLength(1);
  });

  it.each([
    ["another caller", tweak((m) => (m.value.caller = OTHER))],
    ["another realm", tweak((m) => (m.value.pkg_path = chain.realms.market))],
    ["an unknown function", tweak((m) => (m.value.func = "Unseal"))],
    ["coins attached", tweak((m) => (m.value.send = "1ugnot"))],
    ["no deposit cap", tweak((m) => (m.value.max_deposit = ""))],
    ["a deposit cap above the table", tweak((m) => (m.value.max_deposit = "999999999ugnot"))],
    ["a bad store id", tweak((m) => (m.value.args = ["07"]))],
    ["an extra field", tweak((m) => Object.assign(m.value, { memo: "x" }))],
  ])("refuses %s", async (_, m) => {
    await expect(assertAllowed([m], CREATOR)).rejects.toThrow(MsgValidationError);
  });

  it("refuses more than 4 messages, a Create to another engine, payee splits and a send above the fee cap", async () => {
    await expect(assertAllowed([ok(), ok(), ok(), ok(), ok()], CREATOR)).rejects.toThrow(/too many/);
    const c = createMsg(CREATOR, { name: "X", symbol: "X", description: "", storeId: "7", maxSupply: 1, royaltyBps: 0, expectedCid: "2", createFeeUgnot: 1n });
    await expect(assertAllowed([{ ...c, value: { ...c.value, args: c.value.args.map((a, i) => (i === 3 ? "gno.land/r/evil/engine" : a)) } }], CREATOR)).rejects.toThrow(MsgValidationError);
    await expect(assertAllowed([{ ...c, value: { ...c.value, args: c.value.args.map((a, i) => (i === 7 ? `${OTHER}:10000` : a)) } }], CREATOR)).rejects.toThrow(MsgValidationError);
    await expect(assertAllowed([{ ...c, value: { ...c.value, send: "1000000001ugnot" } }], CREATOR)).rejects.toThrow(MsgValidationError);
    await expect(assertAllowed([{ ...c, value: { ...c.value, send: "" } }], CREATOR)).rejects.toThrow(/must send 1\.\.1000000000 ugnot/);
    expect(await assertAllowed([c], CREATOR)).toHaveLength(1);
    expect(() => createMsg(CREATOR, { name: "X", symbol: "X", description: "", storeId: "7", maxSupply: 1, royaltyBps: 0, expectedCid: "2", createFeeUgnot: 0n })).toThrow(MsgValidationError);
  });

  it("allows a generative Create only with non-store params, and the upload engine only with store params", async () => {
    const engine = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia3/engines/genesis";
    const g = engineCreateMsg(CREATOR, { name: "G", symbol: "G", description: "", engineID: engine, params: "", maxSupply: 50, royaltyBps: 0, expectedCid: "3", createFeeUgnot: 1n });
    expect(await assertAllowed([g], CREATOR)).toHaveLength(1);
    const withJson = { ...g, value: { ...g.value, args: g.value.args.map((a, i) => (i === 4 ? '{"density":3}' : a)) } };
    expect(await assertAllowed([withJson], CREATOR)).toHaveLength(1);
    await expect(assertAllowed([{ ...g, value: { ...g.value, args: g.value.args.map((a, i) => (i === 4 ? "store:7" : a)) } }], CREATOR)).rejects.toThrow(/store:<id>/);
    const u = createMsg(CREATOR, { name: "X", symbol: "X", description: "", storeId: "7", maxSupply: 1, royaltyBps: 0, expectedCid: "2", createFeeUgnot: 1n });
    await expect(assertAllowed([{ ...u, value: { ...u.value, args: u.value.args.map((a, i) => (i === 4 ? "" : a)) } }], CREATOR)).rejects.toThrow(MsgValidationError);
    await expect(assertAllowed([{ ...g, value: { ...g.value, args: g.value.args.map((a, i) => (i === 3 ? "gno.land/p/x/engine" : a)) } }], CREATOR)).rejects.toThrow(MsgValidationError);
    await expect(assertAllowed([{ ...g, value: { ...g.value, args: g.value.args.map((a, i) => (i === 4 ? "a\u202eb" : a)) } }], CREATOR)).rejects.toThrow(MsgValidationError);
    const prepared = await prepareCreatorTx({ caller: CREATOR, key: "gen", messages: [g] }, { offline: true });
    expect(prepared.summary.lines[0]!.title).toMatch(/50 tokens from engine r\/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06\/sinopia3\/engines\/genesis \(no params\)/);
  });

  it("refuses an oversized chunk and a malformed record", () => {
    expect(() => appendBytesMsg(CREATOR, "7", 0, 0, new Uint8Array(LIMITS.maxChunk + 1))).toThrow(MsgValidationError);
    expect(() => addArtworksMsg(CREATOR, "7", [chainLine({ title: "a|b" })])).toThrow(MsgValidationError);
    expect(() => addArtworksMsg(CREATOR, "7", [chainLine({ size: LIMITS.maxRasterBytes + 1 })])).toThrow(MsgValidationError);
    expect(() => addArtworksMsg(CREATOR, "7", [chainLine({ kind: "ipfs", cid: rawCidFromSha256(SHA_B) })])).toThrow(MsgValidationError); // raw CID ≠ sha256
  });

  it("every spec has a deposit cap ≥ its estimate", () => {
    const samples: Record<string, string[]> = {
      NewStore: ["L", "A|B", "C"], AddArtworks: ["1", lineOf(chainLine())], AppendBytes: ["1", "0", "0", bytesToBase64(new Uint8Array(1000))],
      Truncate: ["1", "0"], Seal: ["1"], Create: ["N", "S", "", uploadEngineId(), "store:1", "1", "0", "", "", "1"],
      CreateSoulbound: ["N", "S", "", uploadEngineId(), "store:1", "1", "0", "", "", "1"], Bind: ["1"], Unbind: ["1"],
      AddPhase: ["1", "public", "", "10", "20", "1", "1", "0", "0", "0"], Launch: ["1", "c".repeat(64), "1017", "true", ""], Reserve: ["1", "2"],
      RevealCreatorSecret: ["1", "a".repeat(64)], Finalize: ["1"], Settle: ["1"],
    };
    for (const s of CREATOR_SPECS) {
      const a = samples[s.func]!;
      expect(s.args.every((c, i) => c(a[i]!)), s.func).toBe(true);
      expect(s.depositCap(a) >= s.depositEstimate(a), s.func).toBe(true);
    }
  });
});

describe("summary shown in the review panel", () => {
  it("names the step in words and never prints a whole chunk", async () => {
    const p = await prepareCreatorTx(
      { caller: CREATOR, key: "k", messages: [appendBytesMsg(CREATOR, "7", 0, 0, new Uint8Array(200_000)), sealMsg(CREATOR, "7")] },
      { offline: true },
    );
    expect(p.summary.lines[0]!.title).toMatch(/Store 200,000 bytes of artwork #1/);
    expect(p.summary.lines[0]!.args[3]).toBe(`<200,000 bytes, sha256 ${await sha256Hex(new Uint8Array(200_000))}>`);
    expect(p.summary.lines[0]!.args.join("").length).toBeLessThan(200);
    expect(p.plan.messages[0]!.value.args[3]!.length).toBeGreaterThan(200_000); // the signed message is whole
    expect(p.summary.lines[1]!.title).toMatch(/SEAL store #7 — irreversible/);
    expect(Object.isFrozen(p.plan.messages[0]!.value.args)).toBe(true);
  });

  it("decodes an AddArtworks batch for the review panel (upload review I4): records, kinds, slots, file bytes, tiers, batch hash", async () => {
    const m = addArtworksMsg(CREATOR, "7", [
      chainLine({ values: [] }),
      chainLine({ sha256: SHA_B, kind: "ipfs", cid: rawCidFromSha256(SHA_B), title: "Two", tier: "Rare", editions: 3, size: 5000, values: [] }),
    ]);
    const p = await prepareCreatorTx({ caller: CREATOR, key: "k", messages: [m] }, { offline: true });
    const shown = p.summary.lines[0]!.args[1]!;
    expect(shown).toMatch(/^<2 records \(1 on-chain, 1 IPFS\) · 4 slots · files 6,000 B · tiers “Rare” 3, batch \d+ B, sha256 [0-9a-f]{64}>$/);
    expect(shown).toContain(await sha256Hex(m.value.args[1]!));
  });

  it("hides most of the secret in the reveal line", async () => {
    const p = await prepareCreatorTx({ caller: CREATOR, key: "k", messages: [revealCreatorSecretMsg(CREATOR, "3", "ab".repeat(32))] }, { offline: true });
    expect(p.summary.lines[0]!.args[1]).toBe("ababab…abab");
  });
});

describe("text rules mirror assets/v1", () => {
  it("trait types and tiers", () => {
    expect(checkName("Background", 20, "t", { reserved: true })).toBeNull();
    expect(checkName("Edition", 20, "t", { reserved: true })).toMatch(/reserved/);
    expect(checkName("a:b", 20, "t")).toMatch(/":"/);
    expect(checkName(" a", 20, "t")).toMatch(/spaces/);
    expect(checkName("x".repeat(21), 20, "t")).toMatch(/too long/);
    expect(checkStoreSpec({ label: "S", traitTypes: ["Mood", "mood"], tiers: [] })).toMatch(/unique/);
    expect(checkStoreSpec({ label: "S", traitTypes: [], tiers: ["Common", "Rare"] })).toBeNull();
  });

  it("values allow ':' but not '|', control or bidi characters", () => {
    expect(checkValue("Time: dusk")).toBeNull();
    expect(checkValue("a|b")).toMatch(/\|/);
    expect(checkValue("evil‮")).toMatch(/forbidden/);
    expect(checkValue("x".repeat(41))).toMatch(/too long/);
  });

  it("no < > & \" \\ in any stored text (assets/v1 assertPlain, WP-Z)", () => {
    for (const bad of ["a<b", "a>b", "Salt & Pepper", 'say "hi"', "C:\\x"]) {
      expect(checkValue(bad)).toBe(`trait value: may not contain any of ${PLAIN_FORBIDDEN}`);
      expect(checkName(bad.replace(":", ""), 20, "Tier")).toMatch(/^Tier: may not contain any of/);
      expect(checkStoreSpec({ label: bad, traitTypes: [], tiers: [] })).toMatch(/^Name: may not contain any of/);
    }
    expect(PLAIN_FORBIDDEN).toBe('<>&"\\');
    expect(checkValue("Ünïcödé €")).toBeNull();
  });

  it("the allowlist refuses a NewStore label with '&'", async () => {
    expect(() => newStoreMsg(CREATOR, "Rock & Roll", [], [])).toThrow(MsgValidationError);
    expect(await assertCreatorAllowed([newStoreMsg(CREATOR, "Rock and Roll", [], [])], CREATOR)).toHaveLength(1);
  });

  it("records", () => {
    expect(checkLine(chainLine())).toBeNull();
    expect(checkLine(chainLine({ mime: "svg", size: LIMITS.maxSvgBytes + 1 }))).toMatch(/16,384/);
    expect(checkLine(chainLine({ kind: "ipfs", cid: rawCidFromSha256(SHA_A) }))).toBeNull();
    expect(checkLine(chainLine({ kind: "ipfs", cid: "" }))).toMatch(/CIDv1/);
    expect(checkLine(chainLine({ tier: "Mythic" }), { traitTypes: [], tiers: ["Rare"] })).toMatch(/not in the store/);
    expect(checkLine(chainLine({ title: "First <b>" }))).toMatch(/^title: may not contain any of/);
    expect(checkLine(chainLine({ title: "Café — dawn" }))).toBeNull();
    expect(parseLine(lineOf(chainLine({ values: ["x", ""] })))).toEqual(chainLine({ values: ["x", ""] }));
  });

  it("whole-set checks: duplicates, slots, 4 MiB on chain", () => {
    const spec = { label: "S", traitTypes: [], tiers: [] };
    expect(checkArtworkSet([chainLine(), chainLine()], spec)).toMatch(/same file/);
    expect(checkArtworkSet([chainLine({ editions: 10_000 }), chainLine({ sha256: SHA_B })], spec)).toMatch(/at most 10,000/);
    const big = Array.from({ length: 17 }, (_, i) => chainLine({ size: LIMITS.maxRasterBytes, sha256: i.toString(16).padStart(64, "0") }));
    expect(checkArtworkSet(big, spec)).toMatch(/4 MiB/);
  });
});

describe("CIDs", () => {
  it("raw CID of a file is its sha256", () => {
    expect(rawCidFromSha256(EMPTY_SHA)).toBe("bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku");
    expect(tryParseCid(rawCidFromSha256(EMPTY_SHA))).toMatchObject({ codec: 0x55, digestHex: EMPTY_SHA });
    expect(tryParseCid(rawCidFromSha256(EMPTY_SHA))!.bytes).toHaveLength(36);
  });

  it("normalizes pasted CIDs", () => {
    expect(normalizeCid(` ipfs://${rawCidFromSha256(EMPTY_SHA)} `)).toMatchObject({ codec: 0x55 });
    const v0 = normalizeCid("QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG");
    expect("cid" in v0 && v0.codec === 0x70 && v0.cid.startsWith("bafybei")).toBe(true);
    expect(normalizeCid("BAFKREI")).toMatchObject({ error: expect.stringMatching(/lower-case/) });
    expect(normalizeCid("https://evil.example/x.png")).toMatchObject({ error: expect.any(String) });
  });
});

describe("upload batching", () => {
  it("chunks from `have`, lowest artwork first", () => {
    const ops = appendOps([
      { idx: 1, size: 10, have: 0, svg: true },
      { idx: 0, size: LIMITS.maxChunk + 105, have: 100, svg: false },
    ]);
    expect(ops).toEqual([
      { idx: 0, offset: 100, length: LIMITS.maxChunk, svg: false },
      { idx: 0, offset: 100 + LIMITS.maxChunk, length: 5, svg: false },
      { idx: 1, offset: 0, length: 10, svg: true },
    ]);
  });

  it("packs under the message, byte and gas budgets", () => {
    const small = packOps(Array.from({ length: 9 }, () => 1), () => ({ bytes: 1, gas: 1 }));
    expect(small.map((t) => t.length)).toEqual([4, 4, 1]);
    const big = packOps([1, 2, 3], () => ({ bytes: 200 * 1024, gas: 1 }));
    expect(big.map((t) => t.length)).toEqual([2, 1]);
    const gas = packOps([1, 2, 3], () => ({ bytes: 1, gas: PACK.txGasBudget / 2 + 1 }));
    expect(gas.map((t) => t.length)).toEqual([1, 1, 1]);
    // no traits: 100-line batches at ≈ 0.51B each, three per tx under the 2B estimate budget
    expect(batchTxs(Array.from({ length: 450 }, (_, i) => chainLine({ sha256: i.toString(16).padStart(64, "0"), size: 10 }))).map((t) => t.length)).toEqual([3, 2]);
  });

  it("prices AddArtworks by content and never builds a tx near the 3B block gas (upload review L1)", () => {
    // the reviewer's worst shape at the new caps: 8 values of 32 B per line, 248 distinct values
    const v = (k: number, i: number) => `${"<".repeat(26)}v${k}_${String(i % 31).padStart(3, "0")}`;
    const lines = Array.from({ length: 300 }, (_, i) =>
      chainLine({ kind: "ipfs", sha256: i.toString(16).padStart(64, "0"), cid: rawCidFromSha256(i.toString(16).padStart(64, "0")), title: "<".repeat(64), values: Array.from({ length: 8 }, (_, k) => v(k, i + k)) }),
    );
    const one = addArtworksGas(lines.slice(0, 100).map(lineOf).join("\n"));
    expect(one).toBeGreaterThan(960_000_000); // ≥ measured 0.96B (zz_worst_gas_test TestWorst21) + margin
    expect(one).toBeLessThan(1_200_000_000);
    const txs = batchTxs(lines);
    for (const tx of txs) {
      const est = tx.reduce((s, b) => s + addArtworksGas(b.map(lineOf).join("\n")), 0);
      expect(est).toBeLessThanOrEqual(PACK.txGasBudget);
      for (const b of tx) expect(addArtworksGas(b.map(lineOf).join("\n"))).toBeLessThanOrEqual(PACK.batchGasBudget);
    }
    expect(txs.flat().flat()).toHaveLength(300);
  });

  it("resumes from chain state and refuses a different set", () => {
    const local = [chainLine(), chainLine({ sha256: SHA_B, kind: "ipfs", cid: rawCidFromSha256(SHA_B) })];
    const view = (l: ArtworkLine, i: number, have: number): ArtworkView => ({ index: i, kind: l.kind, mime: l.mime, size: l.size, have, editions: l.editions, sha256: l.sha256, cid: l.cid, title: l.title, tier: l.tier, complete: have >= l.size });
    expect(progressOf(local, [])).toMatchObject({ declared: 0, bytesStored: 0, bytesTotal: 1000, done: false, txsLeft: 2 });
    expect(progressOf(local, [view(local[0]!, 0, 400), view(local[1]!, 1, 1000)])).toMatchObject({ declared: 2, bytesStored: 400, txsLeft: 1, done: false });
    expect(progressOf(local, [view(local[0]!, 0, 1000), view(local[1]!, 1, 1000)]).done).toBe(true);
    expect(() => reconcile(local, [view(chainLine({ sha256: SHA_B }), 0, 0)])).toThrow(UploadMismatchError);
    try {
      reconcile([local[0]!], [view(local[0]!, 0, 0), view(local[1]!, 1, 0)]);
    } catch (e) {
      expect((e as UploadMismatchError).keep).toBe(1);
    }
  });
});

describe("phases", () => {
  const p = { kind: "public" as const, set: "", startHeight: 250, endHeight: 350, startPrice: 1n, floorPrice: 1n, stepBlocks: 0, stepAmount: 0n, walletCap: 0 };
  it("mirrors types.Phase.Validate and the core launch window", () => {
    expect(checkPhases([p], 100)).toBeNull();
    expect(checkPhases([p], 180)).toMatch(/at least 100 blocks/);
    expect(checkPhases([{ ...p, startPrice: 2n }], 100)).toMatch(/Dutch/);
    expect(checkPhases([{ ...p, startPrice: 2n, stepBlocks: 10, stepAmount: 1n }], 100)).toBeNull();
    expect(checkPhases([p, { ...p, startHeight: 350, endHeight: 450 }], 100)).toMatch(/must start after/);
    expect(checkPhases([{ ...p, kind: "allow", set: "" }], 100)).toMatch(/allowlist|set/);
    expect(checkPhases([{ ...p, kind: "allow", set: "users,merkle:" + "a".repeat(64) }], 100)).toBeNull();
    expect(checkPhases([{ ...p, endHeight: 250 + 732_001 }], 100)).toMatch(/30 days/);
  });
});

describe("cost model (§11)", () => {
  it("matches the design's example: 100 IPFS artworks ≈ 5–6 GNOT with the 1 GNOT create fee", () => {
    const lines = Array.from({ length: 100 }, (_, i) => chainLine({ kind: "ipfs", sha256: i.toString(16).padStart(64, "0"), cid: rawCidFromSha256(i.toString(16).padStart(64, "0")), size: 50_000 }));
    const e = estimateCosts({ label: "Set", traitTypes: [], tiers: [] }, lines, { createFeeUgnot: 1_000_000n, phases: 1 });
    const gnot = Number(e.totalUgnot) / 1e6;
    expect(gnot).toBeGreaterThan(4);
    expect(gnot).toBeLessThan(8);
    expect(e.onchainBytes).toBe(0);
  });

  it("prices on-chain bytes at ≈ 1.065 × size × storage price and counts the signatures", () => {
    const e = estimateCosts({ label: "Set", traitTypes: [], tiers: [] }, [chainLine({ size: 40_000 })], { createFeeUgnot: 1_000_000n, phases: 1 });
    const bytes = e.lines.find((l) => l.label.startsWith("Store"))!;
    expect(Number(bytes.depositUgnot)).toBe((42_600 + 2 * 2_100) * 100); // 1.065 × size + one key per 32 KiB segment
    expect(e.txs).toBe(7); // NewStore, AddArtworks, AppendBytes, Seal, Create+Bind, Launch, Reveal
  });
});

describe("mint.Launch shape per core (sinopia4 adds mode)", async () => {
  const { launchArgChecks } = await import("./uploadRules");
  const { launchMsg } = await import("./uploadTx");
  const commit = "a".repeat(64);
  it("sinopia3: 5 args; sinopia4: 6, the last (mode) only '' (reveal mode)", () => {
    const v3 = launchArgChecks(3);
    const v4 = launchArgChecks(4);
    expect(v3).toHaveLength(5);
    expect(v4).toHaveLength(6);
    const args = ["7", commit, "1017", "false", ""];
    expect(v3.every((c, i) => c(args[i]!))).toBe(true);
    expect(v4.slice(0, 5).every((c, i) => c(args[i]!))).toBe(true);
    expect(v4[5]!("")).toBe(true);
    expect(v4[5]!("open")).toBe(false);
  });
  it("the wizard's Launch message matches the profile's core", () => {
    const m = launchMsg("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06", "7", commit, 1017, false);
    expect(m.value.args).toHaveLength(chain.coreApi >= 4 ? 6 : 5);
  });
});
