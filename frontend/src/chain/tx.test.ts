import { describe, expect, it } from "vitest";
import { coins, mulDivCeil, parseCoins, toUgnot } from "./amounts";
import { parseGnot } from "./format";
import { assertAllowed, buyMsg, listMsgs, mintMsg } from "./msgs";
import { estimateGas, feeFor } from "./tx";

const A = "g1nelq24z8gwzmusc82fhacxpe9s785s68l8l2ap";

// Gas used measured on onyx-1, 2026-10-31 (docs/onyx-mvp-results.md).
describe("gas budget", () => {
  it("covers every measured transaction with headroom", async () => {
    const measured: [Promise<Awaited<ReturnType<typeof assertAllowed>>>, number][] = [
      [assertAllowed([mintMsg(A, "2", 1, 3_000_000, "")], A), 22_195_838],
      [assertAllowed([mintMsg(A, "2", 2, 3_000_000, "")], A), 20_960_490],
      [assertAllowed([buyMsg(A, { cid: "1", tid: "4", price: 10_000_000, deposit: 407_700 })], A), 24_112_383],
    ];
    for (const [p, used] of measured) expect(estimateGas(await p)).toBeGreaterThan(used * 1.3);
    const [approve, list] = await assertAllowed(await listMsgs(A, "2", "4", 10_000_000), A);
    expect(approve!.gas).toBeGreaterThan(10_259_922 * 1.3);
    expect(list!.gas).toBeGreaterThan(15_535_565 * 1.3);
  });

  it("scales Mint with the count and sums multi-message transactions", async () => {
    const one = estimateGas(await assertAllowed([mintMsg(A, "2", 1, 1, "")], A));
    expect(estimateGas(await assertAllowed([mintMsg(A, "2", 10, 1, "")], A))).toBe(one + 9 * 3_000_000);
    const both = await assertAllowed(await listMsgs(A, "2", "4", 1), A);
    expect(estimateGas(both)).toBe(both[0]!.gas + both[1]!.gas);
  });
});

describe("fee math", () => {
  it("prices the fee from the live gas price, rounding up, in integers", () => {
    expect(feeFor(34_000_000, { ugnot: 1, gas: 1000 })).toBe(34_000n);
    expect(feeFor(34_000_001, { ugnot: 1, gas: 1000 })).toBe(34_001n);
    expect(feeFor(1_000, { ugnot: 1, gas: 1000 })).toBe(1_000n); // MIN_FEE
    expect(feeFor(36_000_000, { ugnot: 3, gas: 1000 })).toBe(108_000n);
  });

  it("stays above Adena's own fee (gas used × 1.2 on its Fast tier)", () => {
    for (const used of [22_195_838, 24_112_383, 15_535_565]) {
      expect(Number(feeFor(Math.ceil(used * 1.5), { ugnot: 1, gas: 1000 }))).toBeGreaterThan(used * 1.2 * 0.001);
    }
  });

  it("refuses non-integer gas", () => {
    expect(() => feeFor(1.5, { ugnot: 1, gas: 1000 })).toThrow();
    expect(() => feeFor(0, { ugnot: 1, gas: 1000 })).toThrow();
  });
});

describe("ugnot integer helpers", () => {
  it("converts and formats coins", () => {
    expect(coins(0n)).toBe("");
    expect(coins(6_000_000n)).toBe("6000000ugnot");
    expect(parseCoins("6000000ugnot")).toBe(6_000_000n);
    expect(parseCoins("")).toBe(0n);
    expect(() => parseCoins("1gnot")).toThrow();
    expect(() => parseCoins("-1ugnot")).toThrow();
    expect(() => parseCoins("1.5ugnot")).toThrow();
    expect(mulDivCeil(10n, 3n, 2n)).toBe(15n);
    expect(mulDivCeil(11n, 3n, 2n)).toBe(17n);
  });

  it("rejects floats and unsafe numbers", () => {
    expect(() => toUgnot(0.1)).toThrow();
    expect(() => toUgnot(-1)).toThrow();
    expect(() => toUgnot(Number.MAX_SAFE_INTEGER + 1)).toThrow();
    expect(toUgnot("123")).toBe(123n);
  });

  it("parses typed GNOT without floats and caps it at MaxUnitPrice", () => {
    expect(parseGnot("0.1")).toBe(100_000);
    expect(parseGnot("1000000000")).toBe(1_000_000_000_000_000);
    expect(parseGnot("1000000000.000001")).toBeNull();
    expect(parseGnot("99999999999")).toBeNull();
  });
});
