import { describe, expect, it } from "vitest";
import { buildSingleBlockCar, createMockPinner, createPinataPinner, createSignedUrlPinner, looksLikeJwt, PINATA_UPLOAD_ORIGIN, PinningError } from "./pinning";
import { rawCidFromSha256, tryParseCid } from "./uploadTx";

// Shape-valid fake (three base64url parts); not a real credential.
const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0LW9ubHkifQ.c2lnbmF0dXJlLXRlc3Qtb25seQ";
const EMPTY_SHA = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

type Call = { url: string; init: RequestInit };

function fakeFetch(status: number, body: string, calls: Call[] = []): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(body, { status });
  }) as unknown as typeof fetch;
}

describe("CAR with one raw block", () => {
  it("is a CARv1 whose header names the root and whose block is CID + bytes", () => {
    const cid = rawCidFromSha256(EMPTY_SHA);
    const cidBytes = tryParseCid(cid)!.bytes;
    const data = new Uint8Array([1, 2, 3]);
    const car = buildSingleBlockCar(cidBytes, data);
    const headerLen = car[0]!;
    const header = car.subarray(1, 1 + headerLen);
    expect(header[0]).toBe(0xa2); // map(2)
    expect(new TextDecoder().decode(header.subarray(2, 7))).toBe("roots");
    expect(Array.from(header.subarray(7, 12))).toEqual([0x81, 0xd8, 0x2a, 0x58, 37]); // [tag 42 bytes(37)]
    expect(Array.from(header.subarray(13, 49))).toEqual(Array.from(cidBytes)); // after the 0x00 multibase prefix
    expect(new TextDecoder().decode(header.subarray(50, 57))).toBe("version");
    expect(header[57]).toBe(1);
    const block = car.subarray(1 + headerLen);
    expect(block[0]).toBe(36 + 3);
    expect(Array.from(block.subarray(1, 37))).toEqual(Array.from(cidBytes));
    expect(Array.from(block.subarray(37))).toEqual([1, 2, 3]);
  });
});

describe("Pinata pinner (artist's own JWT)", () => {
  it("refuses something that is not a JWT", () => {
    expect(looksLikeJwt(JWT)).toBe(true);
    expect(looksLikeJwt("hello")).toBe(false);
    expect(() => createPinataPinner("not a key")).toThrow(PinningError);
  });

  it("posts the CAR to the fixed Pinata origin with the key only in the Authorization header", async () => {
    const root = rawCidFromSha256(EMPTY_SHA);
    const calls: Call[] = [];
    const p = createPinataPinner(JWT, { fetchImpl: fakeFetch(200, JSON.stringify({ data: { id: "x", cid: root } }), calls) });
    const r = await p.pin({ kind: "car", name: "a.png", root, car: new Uint8Array([1]) });
    expect(r).toEqual({ cid: root, provider: "pinata" });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url.startsWith(`${PINATA_UPLOAD_ORIGIN}/`)).toBe(true);
    expect(calls[0]!.url).not.toContain(JWT);
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${JWT}`);
    expect(calls[0]!.init.credentials).toBe("omit");
    const form = calls[0]!.init.body as FormData;
    expect(form.get("car")).toBe("true");
    expect(form.get("network")).toBe("public");
  });

  it("never accepts a CID other than the root it was given", async () => {
    const p = createPinataPinner(JWT, { fetchImpl: fakeFetch(200, JSON.stringify({ data: { cid: "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi" } })) });
    await expect(p.pin({ kind: "car", name: "a", root: rawCidFromSha256(EMPTY_SHA), car: new Uint8Array([1]) })).rejects.toMatchObject({ code: "mismatch" });
  });

  it("maps 401 to unauthorized and never echoes the key, even when the server does", async () => {
    const p401 = createPinataPinner(JWT, { fetchImpl: fakeFetch(401, `bad token ${JWT}`) });
    const e1 = await p401.pin({ kind: "file", name: "a", mime: "image/png", bytes: new Uint8Array([1]) }).catch((e: unknown) => e as PinningError);
    expect(e1).toMatchObject({ code: "unauthorized" });
    const p500 = createPinataPinner(JWT, { fetchImpl: fakeFetch(500, `boom Bearer ${JWT} ${JWT}`) });
    const e2 = await p500.pin({ kind: "file", name: "a", mime: "image/png", bytes: new Uint8Array([1]) }).catch((e: unknown) => e as PinningError);
    expect(e2).toMatchObject({ code: "rejected" });
    expect((e2 as Error).message).not.toContain(JWT);
    expect((e2 as Error).message).not.toContain(JWT.split(".")[0]!);
  });

  it("forgets the key on dispose", async () => {
    const calls: Call[] = [];
    const p = createPinataPinner(JWT, { fetchImpl: fakeFetch(200, "{}", calls) });
    p.dispose();
    expect(p.available).toBe(false);
    await expect(p.pin({ kind: "file", name: "a", mime: "image/png", bytes: new Uint8Array([1]) })).rejects.toMatchObject({ code: "unavailable" });
    expect(calls).toHaveLength(0);
  });

  it("reports network failures without details from the request", async () => {
    const p = createPinataPinner(JWT, { fetchImpl: (async () => Promise.reject(new TypeError(`failed ${JWT}`))) as unknown as typeof fetch });
    const e = (await p.pin({ kind: "file", name: "a", mime: "image/png", bytes: new Uint8Array([1]) }).catch((x: unknown) => x)) as Error;
    expect(e).toMatchObject({ code: "network" });
    expect(e.message).not.toContain(JWT);
  });
});

describe("other providers", () => {
  it("platform signed-URL provider is a stub until the service exists", async () => {
    const p = createSignedUrlPinner();
    expect(p.available).toBe(false);
    await expect(p.pin({ kind: "file", name: "a", mime: "image/png", bytes: new Uint8Array([1]) })).rejects.toMatchObject({ code: "unavailable" });
  });

  it("mock pinner keeps the root", async () => {
    const root = rawCidFromSha256(EMPTY_SHA);
    expect(await createMockPinner(0).pin({ kind: "car", name: "a", root, car: new Uint8Array() })).toEqual({ cid: root, provider: "mock" });
  });
});
