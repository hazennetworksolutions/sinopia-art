import { afterEach, describe, expect, it } from "vitest";
import { chain } from "@/config/chain";
import { blockMs, msPerBlock, resetMeasuredBlockMs, setMeasuredBlockMs } from "./blockTime";

afterEach(() => resetMeasuredBlockMs());

describe("block time", () => {
  it("measures ms per block between two headers", () => {
    expect(msPerBlock(2_301_077, Date.parse("2026-12-15T09:39:01.617Z"), 2_311_077, Date.parse("2026-12-15T20:31:50.915Z"))).toBe(3917);
  });
  it("refuses unusable pairs", () => {
    expect(msPerBlock(10, 0, 10, 1000)).toBeNull();
    expect(msPerBlock(0, 0, 100, 10)).toBeNull();
    expect(msPerBlock(0, NaN, 100, 400_000)).toBeNull();
  });
  it("falls back to the profile's average until measured", () => {
    expect(blockMs()).toBe(chain.avgBlockMs);
    setMeasuredBlockMs(3917);
    expect(blockMs()).toBe(3917);
    setMeasuredBlockMs(5);
    expect(blockMs()).toBe(3917);
  });
});
