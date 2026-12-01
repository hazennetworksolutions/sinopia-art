import { afterEach, describe, expect, it, vi } from "vitest";
import { createTaskQueue, Lru } from "@/chain/artQueue";
import { RealmError, TransportError } from "@/chain/errors";
import { sha256Hex } from "@/chain/provenance";
import { svgToDataUri } from "@/chain/sanitize";
import type { Collection, Engine, Provenance } from "@/chain/schemas";
import { chain } from "@/config/chain";
import {
  bundledFingerprint,
  engineTrust,
  localSampleSvg,
  localTokenSvg,
  placeholderSvg,
  reconcileArt,
  reportArtMismatch,
} from "./localArt";
import { GENESIS_ENGINE_ID } from "./studio";

/**
 * Golden values read from Onyx (onyx-1) on 2026-11-01 with vm/qeval:
 * core.Engines → genesis fingerprint; core.Provenance("2") → salt;
 * core.TokenSeed("2","1"); sha256 of the SVG bytes inside core.TokenURI("2","1"),
 * core.RenderWith(genesis, "", "sample") and core.TokenURI("3","1") (unrevealed).
 */
const ONYX = {
  fingerprint: "a9eb40c4aef4fa3d80adcccc28db007ce93f0728a5b07c3805a42777fef4e8c9",
  salt2: "d6d0d3d82abff94ce48bd3ca9ad4f0ee5fde7fa8a48efd8397856756502e8156",
  seed2_1: "178ce18577fd7c6d7ae5fde5eed00dd551494526bdc60176d4b44a07fd12f7ca",
  token2_1: { len: 4707, sha: "610bc58c5ccb917df0dfc753be2c37841cef7137b11dabb967454aaebd383ade" },
  sample: { len: 4341, sha: "c290cd68308f5e284b47db0bd0997072ea1cd2f15f75fcc4eb8bd8e695653b1b" },
  placeholder3: { len: 359, sha: "cd38a049c7adf124d79499b99cf010f3a02f3deb04a561d4adbb0323b5ac252d" },
};

const OTHER_ENGINE = `${chain.namespace}/engines/someone-else`;

function collection(over: Partial<Collection> = {}): Collection {
  return {
    id: "2",
    name: "Onyx E2E",
    symbol: "OE2E",
    description: "",
    creator: "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06",
    engineID: GENESIS_ENGINE_ID,
    params: "",
    maxSupply: 10,
    minted: 4,
    royaltyBps: 500,
    state: "final",
    startHeight: 1,
    endHeight: 2,
    revealDeadline: 3,
    badge: "2/2",
    minter: chain.realms.mint,
    engineAuthor: "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06",
    engineFeeBps: 0,
    beaconSource: "committed",
    mode: "reveal",
    traitTypes: [],
    salt: ONYX.salt2,
    ...over,
  };
}

function engineRecord(over: Partial<Engine> = {}, manifest: Partial<Engine["manifest"]> = {}): Engine {
  return {
    id: GENESIS_ENGINE_ID,
    pkgPath: GENESIS_ENGINE_ID,
    manifest: {
      name: "Genesis",
      version: "1.0.0",
      description: "",
      license: "CC-BY-NC-4.0",
      author: "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06",
      paramsSchema: '{"const":""}',
      traitTypes: [],
      living: false,
      maxSVGBytes: 32768,
      feeBps: 0,
      kind: "svg",
      maxMediaBytes: 0,
      ...manifest,
    },
    status: "unverified",
    claimed: true,
    fingerprint: ONYX.fingerprint,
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

function provenance(over: Partial<Provenance> = {}): Provenance {
  return {
    chainId: chain.chainId,
    cid: "2",
    creatorCommit: "",
    beaconCommit: null,
    creatorSecret: null,
    beaconSecret: null,
    entropy: "",
    salt: ONYX.salt2,
    badge: "2/2",
    beaconSource: "committed",
    round: 0,
    reserves: [],
    mode: "reveal",
    ...over,
  };
}

const bytes = (s: string) => new TextEncoder().encode(s).length;

describe("bundled engine identity", () => {
  it("the bundled genesis fingerprint equals the one core stored on Onyx", async () => {
    expect(await bundledFingerprint(GENESIS_ENGINE_ID)).toBe(ONYX.fingerprint);
  });

  it("trusts genesis only by registry id + fingerprint, never by name", async () => {
    const fp = await bundledFingerprint(GENESIS_ENGINE_ID);
    expect(engineTrust(GENESIS_ENGINE_ID, "", engineRecord(), false, fp)).toBe("trusted");
    // loading
    expect(engineTrust(GENESIS_ENGINE_ID, "", undefined, false, fp)).toBe("unknown");
    expect(engineTrust(GENESIS_ENGINE_ID, "", engineRecord(), false, undefined)).toBe("unknown");
    // a third-party engine that calls itself "Genesis" with the same fingerprint string
    expect(engineTrust(OTHER_ENGINE, "", engineRecord({ id: OTHER_ENGINE }), false, fp)).toBe("untrusted");
    // the registry says something else is behind the genesis path
    expect(engineTrust(GENESIS_ENGINE_ID, "", engineRecord({ fingerprint: "0".repeat(64) }), false, fp)).toBe("untrusted");
    expect(engineTrust(GENESIS_ENGINE_ID, "", engineRecord({ id: OTHER_ENGINE }), false, fp)).toBe("untrusted");
    // living engines depend on block height; params are not part of the port
    expect(engineTrust(GENESIS_ENGINE_ID, "", engineRecord({}, { living: true }), false, fp)).toBe("untrusted");
    expect(engineTrust(GENESIS_ENGINE_ID, "x", engineRecord(), false, fp)).toBe("untrusted");
    // a failed registry read falls back to the chain path
    expect(engineTrust(GENESIS_ENGINE_ID, "", undefined, true, fp)).toBe("untrusted");
  });
});

describe("local token art", () => {
  it("renders a revealed token byte for byte like core.TokenURI on Onyx", async () => {
    const svg = await localTokenSvg(collection(), "1", provenance(), 32768);
    expect(svg).not.toBeNull();
    expect(bytes(svg!)).toBe(ONYX.token2_1.len);
    expect(await sha256Hex(svg!)).toBe(ONYX.token2_1.sha);
  });

  it("renders the engine sample like core.RenderWith on Onyx", async () => {
    const svg = localSampleSvg(GENESIS_ENGINE_ID, "", "sample", 32768);
    expect(bytes(svg!)).toBe(ONYX.sample.len);
    expect(await sha256Hex(svg!)).toBe(ONYX.sample.sha);
  });

  it("shows core's placeholder before Final, without any seed", async () => {
    const c = collection({ id: "3", name: "Sinopia QA", state: "minting", minted: 5, badge: "pending" });
    const svg = await localTokenSvg(c, "1", undefined, 32768);
    expect(bytes(svg!)).toBe(ONYX.placeholder3.len);
    expect(await sha256Hex(svg!)).toBe(ONYX.placeholder3.sha);
    // engine art is never drawn for an unrevealed token, even with a salt at hand
    expect(await localTokenSvg(c, "1", provenance({ cid: "3" }), 32768)).toBe(svg);
  });

  it("escapes the collection name like safe.XMLEscape", () => {
    expect(placeholderSvg(`a<b>&"c'`, "Unrevealed")).toContain(">a&lt;b&gt;&amp;&quot;c&apos;</text>");
  });

  it("declines when it can not know the chain's answer", async () => {
    const c = collection();
    expect(await localTokenSvg(c, "5", provenance(), 32768)).toBeNull(); // beyond minted
    expect(await localTokenSvg(c, "01", provenance(), 32768)).toBeNull(); // not a canonical tid
    expect(await localTokenSvg(c, "1", undefined, 32768)).toBeNull(); // salt not loaded
    expect(await localTokenSvg(c, "1", provenance({ salt: null }), 32768)).toBeNull();
    expect(await localTokenSvg(c, "1", provenance({ cid: "9" }), 32768)).toBeNull();
    expect(await localTokenSvg(c, "1", provenance({ chainId: "gnoland-1" }), 32768)).toBeNull();
    expect(await localTokenSvg(collection({ engineID: OTHER_ENGINE }), "1", provenance(), 32768)).toBeNull();
    expect(await localTokenSvg(c, "1", provenance(), 1000)).toBeNull(); // core would reject it as too large
    expect(localSampleSvg(OTHER_ENGINE, "", "sample", 32768)).toBeNull();
  });
});

describe("reconcileArt: the chain always wins", () => {
  const local = svgToDataUri("<svg>local</svg>");
  const other = svgToDataUri("<svg>chain</svg>");

  it("match: identical bytes keep the local render and mark it verified", () => {
    expect(reconcileArt(local, svgToDataUri("<svg>local</svg>"), null)).toEqual({ uri: local, check: "match", error: null });
  });

  it("mismatch: the chain's render replaces the local one", () => {
    expect(reconcileArt(local, other, null)).toEqual({ uri: other, check: "mismatch", error: null });
    // a single differing byte is a mismatch
    expect(reconcileArt(svgToDataUri("<svg>a</svg>"), svgToDataUri("<svg>b</svg>"), null).check).toBe("mismatch");
  });

  it("pending: the local render shows while the chain is asked", () => {
    expect(reconcileArt(local, undefined, null)).toEqual({ uri: local, check: "local", error: null });
  });

  it("unknown engine: no local render, plain chain read with a skeleton until it arrives", () => {
    expect(reconcileArt(null, undefined, null)).toEqual({ uri: undefined, check: "chain", error: null });
    expect(reconcileArt(null, other, null)).toEqual({ uri: other, check: "chain", error: null });
  });

  it("errors: a chain answer wins, an unreachable chain leaves the local render unverified", () => {
    const realm = new RealmError("panic", "invalid token id");
    expect(reconcileArt(local, undefined, realm)).toEqual({ uri: undefined, check: "chain", error: realm });
    expect(reconcileArt(local, undefined, new TransportError("down"))).toEqual({ uri: local, check: "unverified", error: null });
    const down = new TransportError("down");
    expect(reconcileArt(null, undefined, down)).toEqual({ uri: undefined, check: "chain", error: down });
  });

  it("end to end: unrevealed placeholder vs the chain's placeholder is a match", async () => {
    const c = collection({ id: "3", name: "Sinopia QA", state: "minting", minted: 5 });
    const mine = svgToDataUri((await localTokenSvg(c, "2", undefined, 32768))!);
    const chainPlaceholder = svgToDataUri(placeholderSvg("Sinopia QA", "Unrevealed"));
    expect(reconcileArt(mine, chainPlaceholder, null).check).toBe("match");
    // after the reveal the chain no longer returns the placeholder: chain wins
    expect(reconcileArt(mine, other, null)).toEqual({ uri: other, check: "mismatch", error: null });
  });
});

describe("mismatch log", () => {
  afterEach(() => vi.restoreAllMocks());
  it("warns once per artwork", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(reportArtMismatch("token 7/1", "a", "b")).toBe(true);
    expect(reportArtMismatch("token 7/1", "a", "b")).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("token 7/1");
  });
});

describe("verification queue", () => {
  it("runs at most `concurrency` jobs, lowest priority number first", async () => {
    const q = createTaskQueue(1);
    const order: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const first = q.run(async () => {
      order.push("first");
      await gate;
    });
    const later = q.run(async () => void order.push("offscreen"), 2);
    const visible = q.run(async () => void order.push("visible"), 1);
    expect(q.active).toBe(1);
    expect(q.waiting).toBe(2);
    release();
    await Promise.all([first, later, visible]);
    expect(order).toEqual(["first", "visible", "offscreen"]);
  });

  it("drops a job aborted while waiting and passes task errors through", async () => {
    const q = createTaskQueue(1);
    let release!: () => void;
    const blocker = q.run(() => new Promise<void>((r) => (release = r)));
    const ac = new AbortController();
    const ran = vi.fn(async () => "x");
    const aborted = q.run(ran, 1, ac.signal);
    ac.abort(new Error("unmounted"));
    await expect(aborted).rejects.toThrow("unmounted");
    release();
    await blocker;
    expect(ran).not.toHaveBeenCalled();
    await expect(q.run(async () => Promise.reject(new TransportError("down")))).rejects.toThrow("down");
    expect(q.active).toBe(0);
  });
});

describe("Lru", () => {
  it("evicts the least recently used entry", () => {
    const l = new Lru<string, number>(2);
    l.set("a", 1);
    l.set("b", 2);
    l.get("a");
    l.set("c", 3);
    expect(l.get("b")).toBeUndefined();
    expect(l.get("a")).toBe(1);
    expect(l.size).toBe(2);
  });
});
