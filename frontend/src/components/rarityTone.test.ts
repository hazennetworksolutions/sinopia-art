import { describe, expect, it } from "vitest";
import { rarityTone } from "./TierChip";

describe("rarity colours", () => {
  it("gives each of the five engine tiers its own tone", () => {
    const tones = ["Common", "Uncommon", "Rare", "Legendary", "Mythic"].map(rarityTone);
    expect(tones.every((t) => typeof t === "string")).toBe(true);
    expect(new Set(tones).size).toBe(5);
    expect(rarityTone("Rare")).toBe("text-danger");
  });
  it("leaves other names and inherited keys alone", () => {
    expect(rarityTone(undefined)).toBeNull();
    expect(rarityTone("Epic")).toBeNull();
    expect(rarityTone("toString")).toBeNull();
  });
});
