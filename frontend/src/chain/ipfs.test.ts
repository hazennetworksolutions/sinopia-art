import { beforeEach, describe, expect, it } from "vitest";
import type { IpfsGateway } from "@/config/chain";
import { cidFromDigest, CODEC_DAG_PB, rawCidOf } from "./cid";
import { fetchVerified, gatewayUrl, resetGatewayHealth, verifyDataUri, type MediaSpec } from "./ipfs";
import { encodePng } from "./mock/png";

const GW: IpfsGateway[] = [
  { url: "https://a.example", style: "path", trustless: false },
  { url: "https://b.example", style: "subdomain", trustless: false },
  { url: "https://c.example", style: "path", trustless: true },
];

const PNG = encodePng(8, 8, (x, y) => [x * 30, y * 30, 99]);

async function spec(bytes: Uint8Array, mime: MediaSpec["mime"] = "image/png"): Promise<MediaSpec> {
  const { cid, sha256 } = await rawCidOf(bytes);
  return { cid, sha256, size: bytes.length, mime };
}

type Route = (url: string, init?: RequestInit) => Promise<Response>;

function router(routes: Record<string, Route>) {
  const calls: { url: string; accept?: string; credentials?: string; referrerPolicy?: string }[] = [];
  const fetch = (url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    calls.push({ url, accept: headers.get("accept") ?? undefined, credentials: init?.credentials, referrerPolicy: init?.referrerPolicy });
    const host = new URL(url).host;
    const key = Object.keys(routes).find((k) => host === k || host.endsWith(`.${k}`));
    return key ? routes[key]!(url, init) : Promise.reject(new TypeError("Failed to fetch"));
  };
  return { fetch, calls };
}

const ok = (b: Uint8Array) => () => Promise.resolve(new Response(b as BodyInit, { status: 200 }));
const hang: Route = (_u, init) =>
  new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason ?? new Error("aborted"))));

beforeEach(() => resetGatewayHealth());

describe("gateway URLs", () => {
  it("builds path, subdomain and raw URLs and skips trustless gateways for UnixFS", () => {
    const cid = "bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku";
    expect(gatewayUrl(GW[0]!, cid, true)).toBe(`https://a.example/ipfs/${cid}?format=raw`);
    expect(gatewayUrl(GW[1]!, cid, false)).toBe(`https://${cid}.ipfs.b.example/`);
    expect(gatewayUrl(GW[2]!, cid, false)).toBeNull();
  });
});

describe("fetchVerified (design §12.3)", () => {
  it("verifies raw bytes from the first gateway, with raw Accept, no credentials, no referrer", async () => {
    const s = await spec(PNG);
    const r = router({ "a.example": ok(PNG) });
    const res = await fetchVerified(s, { gateways: GW, fetch: r.fetch });
    expect(res.status).toBe("verified");
    if (res.status !== "verified") return;
    expect(res.source).toBe("a.example");
    expect(res.media).toMatchObject({ mime: "image/png", width: 8, height: 8, svgDataUri: null });
    expect(res.media.bytes?.length).toBe(PNG.length);
    expect(r.calls[0]).toMatchObject({ accept: "application/vnd.ipld.raw", credentials: "omit", referrerPolicy: "no-referrer" });
  });

  it("falls back after wrong bytes and marks that gateway bad", async () => {
    const s = await spec(PNG);
    const evil = PNG.slice();
    evil[40] = evil[40]! ^ 1;
    const r = router({ "a.example": ok(evil), "b.example": ok(PNG) });
    const first = await fetchVerified(s, { gateways: GW, fetch: r.fetch });
    expect(first).toMatchObject({ status: "verified", source: "b.example" });
    // the bad gateway is now tried last
    r.calls.length = 0;
    await fetchVerified(s, { gateways: GW, fetch: r.fetch });
    expect(new URL(r.calls[0]!.url).host).toMatch(/b\.example$/);
  });

  it("reports a mismatch when every reachable gateway lies", async () => {
    const s = await spec(PNG);
    const evil = encodePng(8, 8, () => [0, 0, 0]);
    const r = router({ "a.example": ok(evil), "b.example": ok(evil), "c.example": ok(evil) });
    expect(await fetchVerified(s, { gateways: GW, fetch: r.fetch })).toMatchObject({ status: "mismatch" });
  });

  it("aborts oversize streams at the on-chain size", async () => {
    const s = await spec(PNG);
    const big = new Uint8Array(PNG.length + 10);
    big.set(PNG);
    const r = router({ "a.example": ok(big), "b.example": ok(PNG) });
    expect(await fetchVerified(s, { gateways: GW, fetch: r.fetch })).toMatchObject({ status: "verified", source: "b.example" });
  });

  it("times out a gateway that never answers and tries the next", async () => {
    const s = await spec(PNG);
    const r = router({ "a.example": hang, "b.example": ok(PNG) });
    const res = await fetchVerified(s, { gateways: GW, fetch: r.fetch, timing: { firstByteMs: 30, totalMs: 80 } });
    expect(res).toMatchObject({ status: "verified", source: "b.example" });
  });

  it("is unavailable when nothing answers", async () => {
    const s = await spec(PNG);
    const r = router({ "a.example": hang });
    const res = await fetchVerified(s, { gateways: GW, fetch: r.fetch, timing: { firstByteMs: 20, totalMs: 40 } });
    expect(res.status).toBe("unavailable");
  });

  it("refuses bytes whose header disagrees with the on-chain mime", async () => {
    const s = await spec(PNG, "image/webp");
    const r = router({ "a.example": ok(PNG) });
    expect(await fetchVerified(s, { gateways: GW, fetch: r.fetch })).toMatchObject({ status: "invalid" });
  });

  it("sanitizes IPFS SVG into a data: URI, never raw bytes", async () => {
    const svg = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#c33"/></svg>`);
    const s = await spec(svg, "image/svg+xml");
    const r = router({ "a.example": ok(svg) });
    const res = await fetchVerified(s, { gateways: GW, fetch: r.fetch });
    expect(res.status).toBe("verified");
    if (res.status === "verified") {
      expect(res.media.bytes).toBeNull();
      expect(res.media.svgDataUri).toMatch(/^data:image\/svg\+xml;base64,/);
    }
  });

  it("checks UnixFS bytes against the separate sha256 and skips trustless gateways", async () => {
    const { sha256 } = await rawCidOf(PNG);
    const cid = cidFromDigest(CODEC_DAG_PB, "11".repeat(32));
    const r = router({ "a.example": () => Promise.reject(new TypeError("down")), "b.example": ok(PNG), "c.example": ok(PNG) });
    const res = await fetchVerified({ cid, sha256, size: PNG.length, mime: "image/png" }, { gateways: GW, fetch: r.fetch });
    expect(res).toMatchObject({ status: "verified", source: "b.example" });
    expect(r.calls.every((c) => !c.url.includes("c.example") && !c.url.includes("format=raw"))).toBe(true);
  });

  it("refuses a raw CID that does not match the on-chain sha256 before any request", async () => {
    const s = await spec(PNG);
    const r = router({ "a.example": ok(PNG) });
    const res = await fetchVerified({ ...s, sha256: "00".repeat(32) }, { gateways: GW, fetch: r.fetch });
    expect(res.status).toBe("invalid");
    expect(r.calls).toHaveLength(0);
  });
});

describe("SVG rules by storage (D5)", () => {
  const styled = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" style="fill:red"/></svg>`);

  it("IPFS SVG only has to survive the display sanitizer", async () => {
    const s = await spec(styled, "image/svg+xml");
    const r = router({ "a.example": ok(styled) });
    expect(await fetchVerified(s, { gateways: GW, fetch: r.fetch })).toMatchObject({ status: "verified" });
  });

  it("on-chain SVG is held to AssertSVG", async () => {
    const s = await spec(styled, "image/svg+xml");
    const uri = `data:image/svg+xml;base64,${btoa(String.fromCharCode(...styled))}`;
    expect(await verifyDataUri(uri, s)).toMatchObject({ status: "invalid" });
  });
});

describe("verifyDataUri (on-chain artworks)", () => {
  it("verifies size, hash and header of a TokenImage data URI", async () => {
    const s = await spec(PNG);
    const uri = `data:image/png;base64,${btoa(String.fromCharCode(...PNG))}`;
    expect(await verifyDataUri(uri, s)).toMatchObject({ status: "verified", source: "chain" });
    expect(await verifyDataUri(uri, { ...s, sha256: "00".repeat(32) })).toMatchObject({ status: "mismatch" });
    expect(await verifyDataUri(uri.replace("image/png", "image/webp"), s)).toMatchObject({ status: "invalid" });
  });
});
