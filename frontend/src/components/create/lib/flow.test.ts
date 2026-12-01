import { beforeEach, describe, expect, it } from "vitest";
import { TxFailedError, PreflightError } from "@/chain/errors";
import type { Fees } from "@/chain/schemas";
import {
  planCreateBind,
  planCreateGenerative,
  planFinalize,
  planLaunch,
  planNewStore,
  planNextUpload,
  planRevealCreatorSecret,
  planSeal,
  planSettle,
  planTruncate,
  prepareCreatorTx,
  UploadMismatchError,
  type LocalArtwork,
  type StoreSpec,
} from "@/chain/uploadTx";
import { linesOf, type Draft } from "./draft";
import { inspectBytes } from "./files";
import { png, svg } from "./fixtures.test-util";
import { mockCreatorChain, mockCreatorReads as reads } from "./mockChain";
import { phasesFrom, DEFAULT_PHASE, parseGnotInput } from "./phases";
import { creatorCommit, newSecret, parseSecret, secretFileText } from "./revealKey";

const CREATOR = "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06";
const OTHER = "g1nelq24z8gwzmusc82fhacxpe9s785s68l8l2ap";
let height = 1_000;
const FEES: Fees = { createFee: 1_000_000, primaryBps: 250, secondaryBps: 250, treasury: OTHER, engineCapBps: 500, engineFeeCapBps: 500 };

/** Plans, checks with the creator allowlist (as the review does), then applies like a confirmed block. */
async function run(plan: { caller: string; key: string; messages: Parameters<typeof prepareCreatorTx>[0]["messages"] }) {
  const p = await prepareCreatorTx(plan, { offline: true });
  return mockCreatorChain.apply(p.plan.messages, plan.caller);
}

async function draftOf(files: { name: string; bytes: Uint8Array; storage?: "chain" | "ipfs"; editions?: number; tier?: string }[], spec: StoreSpec): Promise<Draft> {
  const artworks = [];
  for (const f of files) {
    const r = await inspectBytes(f.name, "", f.bytes, { strip: false });
    if (!r.ok) throw new Error(r.error);
    artworks.push({ file: r.file, storage: f.storage ?? ("chain" as const), ipfsCid: r.file.rawCid, title: f.name, tier: f.tier ?? "", editions: f.editions ?? 1, values: spec.traitTypes.map(() => "x") });
  }
  return { storageMode: "mixed", label: spec.label, traitTypes: spec.traitTypes, tiers: spec.tiers, artworks };
}

const localOf = (d: Draft): LocalArtwork[] => linesOf(d).map((line, i) => ({ line, bytes: d.artworks[i]!.file.bytes }));

beforeEach(() => {
  mockCreatorChain.__reset();
  height = 1_000;
  mockCreatorChain.__setClock({ height: async () => height, fees: async () => FEES });
});

describe("the whole creator flow against the mock chain (what build:mock walks)", () => {
  it("store → batched, resumable upload → seal → create + bind → launch → reveal → final → settle", async () => {
    const spec = { label: "Harbour", traitTypes: ["Mood"], tiers: ["Common", "Rare"] };
    const d = await draftOf(
      [
        { name: "big.png", bytes: png(100, 100, { pad: 250_000 }), tier: "Common", editions: 2 },
        { name: "big2.png", bytes: png(100, 101, { pad: 250_000 }) },
        { name: "icon.svg", bytes: svg(), tier: "Rare" },
        { name: "remote.png", bytes: png(8, 8), storage: "ipfs" },
      ],
      spec,
    );
    const local = localOf(d);

    const ev = await run(await planNewStore(CREATOR, spec));
    const storeId = ev.find((e) => e.type === "StoreCreated")!.attrs.find((a) => a.key === "store")!.value;
    expect(storeId).toBe("1");

    // Upload until done; count transactions. Nothing in the browser is trusted: every step re-reads the store.
    const steps: string[] = [];
    for (;;) {
      const n = await planNextUpload(CREATOR, reads, storeId, local, spec);
      if (n.kind === "done") break;
      steps.push(`${n.step}:${n.plan.messages.map((m) => m.value.func).join("+")}`);
      await run(n.plan);
      if (steps.length > 10) throw new Error("no progress");
    }
    // Two ≈250 KB images do not fit one 480 KiB tx together; the small SVG rides along with the second.
    expect(steps).toEqual(["declare:AddArtworks", "bytes:AppendBytes", "bytes:AppendBytes+AppendBytes"]);

    const store = (await reads.store(storeId))!;
    expect(store).toMatchObject({ artworks: 4, slots: 5, onchainN: 3, ipfsN: 1, sealed: false });

    // Seal is gated on the IPFS check.
    await expect(planSeal(CREATOR, reads, storeId, linesOf(d), () => false)).rejects.toThrow(/verified through two gateways/);
    await run(await planSeal(CREATOR, reads, storeId, linesOf(d), () => true));
    expect((await reads.store(storeId))!.sealed).toBe(true);
    expect((await planNextUpload(CREATOR, reads, storeId, local, spec)).kind).toBe("done");

    const cb = await planCreateBind(CREATOR, reads, storeId, { name: "Harbour", symbol: "HRB", description: "", royaltyBps: 500 });
    expect(cb.expectedCid).toBe("101");
    expect(cb.messages[0]!.value.send).toBe("1000000ugnot");
    await run(cb);
    expect(await reads.status("101")).toMatchObject({ ready: true, badge: "mixed" });

    const secret = newSecret();
    const commit = await creatorCommit("101", secret);
    expect(await reads.commitOnChain("101", "probe")).toBe(await creatorCommit("101", "probe"));
    const { phases } = phasesFrom([DEFAULT_PHASE], height);
    const launch = await planLaunch(CREATOR, reads, { cid: "101", phases, revealWindow: 1_017, creatorCommit: commit });
    expect(launch.messages.map((m) => m.value.func)).toEqual(["AddPhase", "Launch"]);
    expect(launch.messages[1]!.value.args).toEqual(["101", commit, "1017", "true", ""]);
    await run(launch);
    expect((await reads.collection("101"))!.state).toBe("scheduled");

    await expect(planRevealCreatorSecret(CREATOR, reads, "101", secret)).rejects.toThrow(/after the sale has closed/);
    mockCreatorChain.endSale("101");
    await expect(planRevealCreatorSecret(CREATOR, reads, "101", newSecret())).rejects.toThrow(/does not match/);
    const file = secretFileText("101", secret, commit, "Harbour");
    await run(await planRevealCreatorSecret(CREATOR, reads, "101", parseSecret(file)!));
    await run(await planFinalize(CREATOR, reads, "101"));
    expect((await reads.collection("101"))!.state).toBe("final");
    await run(await planSettle(CREATOR, reads, "101"));
    await expect(planSettle(CREATOR, reads, "101")).rejects.toThrow(/already settled/);
  });

  it("generative: create (no store, no bind) → launch → reveal → final", async () => {
    const engine = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia3/engines/kilim";
    const spec = { name: "Looms", symbol: "LOOM", description: "", royaltyBps: 500 };
    await expect(planCreateGenerative(CREATOR, reads, { engineID: engine, params: "", maxSupply: 0 }, spec)).rejects.toThrow(/Supply is 1/);
    await expect(planCreateGenerative(CREATOR, reads, { engineID: engine, params: "store:1", maxSupply: 10 }, spec)).rejects.toThrow(/params/);
    const cp = await planCreateGenerative(CREATOR, reads, { engineID: engine, params: '{"palette":"madder"}', maxSupply: 10 }, spec);
    expect(cp.messages.map((m) => m.value.func)).toEqual(["Create"]);
    expect(cp.messages[0]!.value.args.slice(3, 6)).toEqual([engine, '{"palette":"madder"}', "10"]);
    await run(cp);
    const cid = cp.expectedCid;
    expect((await reads.collection(cid))!).toMatchObject({ engineID: engine, maxSupply: 10, state: "draft" });

    const secret = newSecret();
    const commit = await creatorCommit(cid, secret);
    const { phases } = phasesFrom([DEFAULT_PHASE], height);
    // The upload launch refuses a generative collection; the generative one goes through without a bound store.
    await expect(planLaunch(CREATOR, reads, { cid, phases, revealWindow: 1_017, creatorCommit: commit })).rejects.toThrow(/upload engine/);
    const launch = await planLaunch(CREATOR, reads, { cid, phases, revealWindow: 1_017, creatorCommit: commit, kind: "generative" });
    expect(launch.key).toBe(`gen:launch:${cid}`);
    await run(launch);
    expect((await reads.collection(cid))!.state).toBe("scheduled");
    mockCreatorChain.endSale(cid);
    await run(await planRevealCreatorSecret(CREATOR, reads, cid, secret));
    await run(await planFinalize(CREATOR, reads, cid));
    expect((await reads.collection(cid))!.state).toBe("final");
  });

  it("resumes after a partial upload and refuses a different local set (truncate offered)", async () => {
    const spec = { label: "S", traitTypes: [], tiers: [] };
    const d = await draftOf([{ name: "a.png", bytes: png(2, 2) }, { name: "b.png", bytes: png(3, 3) }], spec);
    const storeId = (await run(await planNewStore(CREATOR, spec)))[0]!.attrs[0]!.value;
    await run((await planNextUpload(CREATOR, reads, storeId, localOf(d), spec) as { plan: Parameters<typeof run>[0] }).plan);

    // A new session with the same files continues where the chain is.
    const next = await planNextUpload(CREATOR, reads, storeId, localOf(d), spec);
    expect(next.kind === "tx" && next.step).toBe("bytes");

    // Reordered files: refused with a truncate point, nothing signed.
    const swapped = { ...d, artworks: [d.artworks[1]!, d.artworks[0]!] };
    const err = await planNextUpload(CREATOR, reads, storeId, localOf(swapped), spec).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UploadMismatchError);
    expect((err as UploadMismatchError).keep).toBe(0);
    await run(await planTruncate(CREATOR, reads, storeId, 0));
    expect((await reads.store(storeId))!.artworks).toBe(0);
  });

  it("refuses another wallet's store and different trait columns", async () => {
    const spec = { label: "S", traitTypes: ["Mood"], tiers: [] };
    const d = await draftOf([{ name: "a.png", bytes: png(2, 2) }], spec);
    const storeId = (await run(await planNewStore(CREATOR, spec)))[0]!.attrs[0]!.value;
    await expect(planNextUpload(OTHER, reads, storeId, localOf(d), spec)).rejects.toThrow(/belongs to/);
    await expect(planNextUpload(CREATOR, reads, storeId, localOf({ ...d, traitTypes: ["Light"] }), { ...spec, traitTypes: ["Light"] })).rejects.toThrow(PreflightError);
  });

  it("the mock realm refuses what the real one refuses (atomically)", async () => {
    const spec = { label: "S", traitTypes: [], tiers: [] };
    const storeId = (await run(await planNewStore(CREATOR, spec)))[0]!.attrs[0]!.value;
    const d = await draftOf([{ name: "a.png", bytes: png(2, 2) }], spec);
    await run((await planNextUpload(CREATOR, reads, storeId, localOf(d), spec) as { plan: Parameters<typeof run>[0] }).plan);
    // Wrong bytes for the declared sha256: the whole tx reverts.
    const bad = (await planNextUpload(CREATOR, reads, storeId, [{ ...localOf(d)[0]!, bytes: png(2, 2).map((b, i) => (i === 40 ? b ^ 1 : b)) }], spec)) as { plan: Parameters<typeof run>[0] };
    await expect(run(bad.plan)).rejects.toBeInstanceOf(TxFailedError);
    expect((await reads.artworks(storeId, 0, 50))[0]!.have).toBe(0);
  });
});

describe("launch helpers", () => {
  it("anchors phases at the current height, back to back", () => {
    const { phases, error } = phasesFrom([DEFAULT_PHASE, { ...DEFAULT_PHASE, gap: 1, duration: 10, dutch: true, startPrice: "2", floorPrice: "0.5", stepBlocks: 5, stepAmount: "0.25" }], 500);
    expect(error).toBeNull();
    expect(phases[0]).toMatchObject({ startHeight: 650, endHeight: 650 + 24_400 - 1, startPrice: 1_000_000n, floorPrice: 1_000_000n, stepBlocks: 0 });
    expect(phases[1]).toMatchObject({ startHeight: phases[0]!.endHeight + 1, endHeight: phases[0]!.endHeight + 10, startPrice: 2_000_000n, floorPrice: 500_000n, stepAmount: 250_000n });
    expect(parseGnotInput("1.0000001")).toBeNull();
    expect(parseGnotInput("0.000001")).toBe(1n);
  });

  it("secret: 32 random bytes as hex, parsed back from its file", async () => {
    const s = newSecret();
    expect(s).toMatch(/^[0-9a-f]{64}$/);
    expect(newSecret()).not.toBe(s);
    expect(parseSecret(secretFileText("5", s, await creatorCommit("5", s), "X"))).toBe(s);
    expect(parseSecret("nothing here")).toBeNull();
  });
});
