import { describe, expect, it } from "vitest";
import type { IpfsGateway } from "@/config/chain";
import { sha256Hex } from "@/chain/provenance";
import { CODEC_DAG_PB, rawCidFromSha256 } from "@/chain/uploadTx";
import { cidFromDigest } from "@/chain/cid";
import { verifyOnGateways } from "./gateway";

const gw = (url: string, extra: Partial<IpfsGateway> = {}): IpfsGateway => ({ url, style: "path", trustless: false, ...extra });
const G = [gw("https://a.example"), gw("https://b.example"), gw("https://c.example")];

function fetchFrom(map: Record<string, Uint8Array | number | "throw">, seen: string[] = []): typeof fetch {
  return (async (url: string) => {
    seen.push(url);
    const host = new URL(url).host;
    const v = map[host];
    if (v === "throw" || v === undefined) throw new TypeError("network");
    if (typeof v === "number") return new Response("", { status: v });
    return new Response(v as BodyInit, { status: 200 });
  }) as unknown as typeof fetch;
}

describe("two-gateway check before Seal", () => {
  it("needs two gateways that return exactly the bytes", async () => {
    const bytes = new TextEncoder().encode("hello artwork");
    const sha = await sha256Hex(bytes);
    const seen: string[] = [];
    const r = await verifyOnGateways({ cid: rawCidFromSha256(sha), sha256: sha, size: bytes.length }, G, { fetchImpl: fetchFrom({ "a.example": 503, "b.example": bytes, "c.example": bytes }, seen) });
    expect(r).toMatchObject({ ok: true, passed: ["b.example", "c.example"] });
    expect(seen[0]).toBe(`https://a.example/ipfs/${rawCidFromSha256(sha)}?format=raw`);
  });

  it("fails on wrong bytes, oversize answers and unreachable gateways", async () => {
    const bytes = new TextEncoder().encode("the real file");
    const sha = await sha256Hex(bytes);
    const t = { cid: cidFromDigest(CODEC_DAG_PB, "1".repeat(64)), sha256: sha, size: bytes.length };
    const r = await verifyOnGateways(t, G, {
      fetchImpl: fetchFrom({ "a.example": new TextEncoder().encode("the fake file"), "b.example": new TextEncoder().encode("the real file, and more"), "c.example": "throw" }),
    });
    expect(r.ok).toBe(false);
    expect(r.attempts.map((a) => a.reason)).toEqual(["different bytes (hash mismatch)", "more bytes than declared", "unreachable (network or content policy)"]);
  });

  it("skips trustless (raw-only) gateways for UnixFS CIDs", async () => {
    const r = await verifyOnGateways({ cid: cidFromDigest(CODEC_DAG_PB, "1".repeat(64)), sha256: "0".repeat(64), size: 1 }, [gw("https://t.example", { trustless: true })], { fetchImpl: fetchFrom({}) });
    expect(r.attempts[0]!.reason).toMatch(/raw blocks only/);
  });
});
