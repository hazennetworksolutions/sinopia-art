import { describe, expect, it } from "vitest";
import { showWall, wallColumns, WALL_MAX } from "./MintWall";
import { previewSeedInput } from "./EnginePreview";
import type { Collection } from "@/chain/schemas";

const c = (o: Partial<Collection>) => ({ mode: "reveal", maxSupply: 64, state: "minting", minted: 12, ...o }) as Collection;

describe("mint wall", () => {
  it("lays the edition out near square", () => {
    expect(wallColumns(64)).toBe(8);
    expect(wallColumns(100)).toBe(10);
    expect(wallColumns(256)).toBe(16);
    expect(wallColumns(7)).toBe(4);
  });
  it("shows for a reveal drop of a readable size until Final", () => {
    expect(showWall(c({}))).toBe(true);
    expect(showWall(c({ state: "final" }))).toBe(false);
    expect(showWall(c({ mode: "open" }))).toBe(false);
    expect(showWall(c({ maxSupply: WALL_MAX + 1 }))).toBe(false);
  });
  it("uses fixed preview seed inputs per collection", () => {
    expect(previewSeedInput("1", 0)).toBe("sinopia|mint-preview|v1|1|0");
  });
});
