import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, cidFromDigest, cidV0ToV1, CODEC_DAG_PB, CODEC_RAW, isCidV1, parseCidV1, rawCidOf } from "./cid";

// Independently computed (Python hashlib + base64.b32encode) and well known.
const EMPTY_RAW = "bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku";
const HELLO_RAW = "bafkreifzjut3te2nhyekklss27nh3k72ysco7y32koao5eei66wof36n5e";
const HELLO_SHA = "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9";
const EMPTY_DIR_V0 = "QmUNLLsPACCz1vLxQVkXqqLX5R1X345qqfHbsf67hvA3Nn";
const EMPTY_DIR_V1 = "bafybeiczsscdsbs7ffqz55asqdf3smv6klcw3gofszvwlyarci47bgf354";

describe("CIDv1", () => {
  it("computes raw-leaf CIDs from file bytes", async () => {
    expect(await rawCidOf(new Uint8Array(0))).toMatchObject({ cid: EMPTY_RAW });
    expect(await rawCidOf(new TextEncoder().encode("hello world"))).toEqual({ cid: HELLO_RAW, sha256: HELLO_SHA });
  });

  it("parses raw and dag-pb CIDs and round-trips the digest", () => {
    expect(parseCidV1(HELLO_RAW)).toEqual({ codec: CODEC_RAW, digestHex: HELLO_SHA });
    const pb = parseCidV1(EMPTY_DIR_V1);
    expect(pb.codec).toBe(CODEC_DAG_PB);
    expect(cidFromDigest(pb.codec, pb.digestHex)).toBe(EMPTY_DIR_V1);
    expect(cidFromDigest(CODEC_RAW, HELLO_SHA)).toBe(HELLO_RAW);
  });

  it("converts CIDv0 to its v1 spelling", () => {
    expect(cidV0ToV1(EMPTY_DIR_V0)).toBe(EMPTY_DIR_V1);
    expect(() => cidV0ToV1("Qmshort")).toThrow();
  });

  it("refuses everything media.ParseCIDv1 refuses", () => {
    const bad = [
      "",
      EMPTY_DIR_V0, // v0
      HELLO_RAW.toUpperCase(), // upper case / other multibase
      `B${HELLO_RAW.slice(1)}`,
      `z${HELLO_RAW.slice(1)}`, // base58 multibase
      HELLO_RAW.slice(0, -1), // short
      `${HELLO_RAW}a`, // long
      HELLO_RAW.replace(/.$/, "f"), // non-zero padding bits
      `b${base32Encode(Uint8Array.of(0, 0x55, 0x12, 0x20, ...new Uint8Array(32)))}`, // version 0
      `b${base32Encode(Uint8Array.of(1, 0x71, 0x12, 0x20, ...new Uint8Array(32)))}`, // dag-cbor
      `b${base32Encode(Uint8Array.of(1, 0x55, 0x13, 0x40, ...new Uint8Array(32)))}`, // sha512 code
      `b${base32Encode(Uint8Array.of(1, 0x55, 0x1e, 0x20, ...new Uint8Array(32)))}`, // blake3
      "bafkrei!dwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku",
      "ipfs://" + HELLO_RAW,
    ];
    for (const s of bad) expect(isCidV1(s), s).toBe(false);
    expect(isCidV1(HELLO_RAW)).toBe(true);
  });

  it("base32 decode is the strict inverse of encode", () => {
    const b = Uint8Array.from({ length: 36 }, (_, i) => (i * 37) & 255);
    expect(base32Decode(base32Encode(b))).toEqual(b);
    expect(() => base32Decode("A")).toThrow();
  });
});
