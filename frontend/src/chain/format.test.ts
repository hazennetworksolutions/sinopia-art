import { describe, expect, it } from "vitest";
import { formatGnot, parseGnot } from "./format";

describe("GNOT formatting", () => {
  it("formats ugnot without float rounding", () => {
    expect(formatGnot(1_500_000)).toBe("1.5 GNOT");
    expect(formatGnot(1_234_567_000_001n)).toBe("1,234,567.000001 GNOT");
    expect(formatGnot(30_000_000, { unit: false })).toBe("30");
  });
  it("parses user input strictly", () => {
    expect(parseGnot("12.5")).toBe(12_500_000);
    expect(parseGnot("0,000001")).toBe(1);
    expect(parseGnot("1e3")).toBeNull();
    expect(parseGnot("-1")).toBeNull();
    expect(parseGnot("1.0000001")).toBeNull();
  });
});
