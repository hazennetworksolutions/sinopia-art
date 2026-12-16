import { describe, expect, it } from "vitest";
import { randomSeed, verdict } from "./TryView";

describe("try without a wallet", () => {
  it("draws 32-byte seeds as 64 lowercase hex", () => {
    const s = randomSeed((a) => a.fill(0xab));
    expect(s).toBe("ab".repeat(32));
    expect(randomSeed()).toMatch(/^[0-9a-f]{64}$/);
  });
  it("says identical only when both hashes are in and equal", () => {
    expect(verdict(null, "x")).toBe("pending");
    expect(verdict("x", null)).toBe("pending");
    expect(verdict("a", "a")).toBe("identical");
    expect(verdict("a", "b")).toBe("different");
  });
});
