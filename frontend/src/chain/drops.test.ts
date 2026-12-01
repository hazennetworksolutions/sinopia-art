import { describe, expect, it } from "vitest";
import { currentDrop, endedEmpty, isTestCollection, liveDrop, recentlyRevealed } from "./drops";

const c = (id: string, state: "draft" | "scheduled" | "minting" | "closed" | "revealing" | "final", minted = 1) => ({ id, state, minted });
const TEST = ["3", "15"];

describe("drops", () => {
  it("flags test collections by id", () => {
    expect(isTestCollection({ id: "3" }, TEST)).toBe(true);
    expect(isTestCollection({ id: "9" }, TEST)).toBe(false);
  });

  it("treats only ended sales with no mints as empty", () => {
    expect(endedEmpty(c("1", "closed", 0))).toBe(true);
    expect(endedEmpty(c("1", "revealing", 0))).toBe(true);
    expect(endedEmpty(c("1", "closed", 2))).toBe(false);
    expect(endedEmpty(c("1", "minting", 0))).toBe(false);
    expect(endedEmpty(c("1", "final", 0))).toBe(false);
  });

  it("live drop: minting before scheduled, never a test collection", () => {
    expect(liveDrop([c("15", "minting"), c("9", "scheduled"), c("10", "minting")], TEST)?.id).toBe("10");
    expect(liveDrop([c("15", "minting"), c("9", "scheduled")], TEST)?.id).toBe("9");
    expect(liveDrop([c("15", "minting"), c("9", "final")], TEST)).toBeUndefined();
    expect(liveDrop(undefined, TEST)).toBeUndefined();
  });

  it("current drop skips a stale test sale and empty ended sales (the Sinopia QA case)", () => {
    const list = [c("15", "closed", 0), c("3", "closed", 0), c("16", "final"), c("9", "final")];
    expect(currentDrop(list, TEST)).toBeUndefined();
    expect(currentDrop([c("20", "closed", 0)], [])).toBeUndefined();
  });

  it("current drop falls back to a real sale waiting for its reveal", () => {
    expect(currentDrop([c("9", "final"), c("12", "revealing"), c("11", "closed")], TEST)?.id).toBe("11");
    expect(currentDrop([c("9", "final"), c("12", "revealing")], TEST)?.id).toBe("12");
    expect(currentDrop([c("12", "closed"), c("13", "minting")], TEST)?.id).toBe("13");
  });
});

describe("recentlyRevealed", () => {
  it("lists Final collections with mints, newest first, skipping tests", () => {
    const all = [c("2", "final"), c("9", "final"), c("10", "final", 0), c("12", "minting"), c("15", "final"), c("11", "final"), c("4", "final")];
    expect(recentlyRevealed(all, TEST).map((x) => x.id)).toEqual(["11", "9", "4", "2"]);
    expect(recentlyRevealed(all, TEST, 2).map((x) => x.id)).toEqual(["11", "9"]);
    expect(recentlyRevealed(undefined, TEST)).toEqual([]);
  });
});
