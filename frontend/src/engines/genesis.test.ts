import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/chain/provenance";
import { genesisSvg, genesisTraitString } from "./genesis";

/**
 * Golden vectors from a Go transcription of the prototype gen1 engine
 * (ufmt → fmt, otherwise unchanged): seed | TraitString | len(SVG) | sha256(SVG).
 */
const GOLDEN: [string, string, number, string][] = [
  ["gen1:1", "Palette=Emerald;Shape=Rift;Ground=Scatter;Frame=None;Finish=Glow;Aura=None;Elements=8;Symmetry=6;Rarity=Legendary", 7975, "0d6548f771818f5c5fcf42480a4aadb205da6d69ccc95fe2e9abb9d5e3a24efd"],
  ["gen1:2", "Palette=Ember;Shape=Lattice;Ground=Grid;Frame=Thin;Finish=Glow;Aura=None;Elements=7;Symmetry=5;Rarity=Uncommon", 5440, "5dd68a492f759e93cc5370e971ea485b89c26b200443bdd80c5157bfeed8ac62"],
  ["3:7", "Palette=Emerald;Shape=Lattice;Ground=Rings;Frame=None;Finish=Glow;Aura=None;Elements=12;Symmetry=8;Rarity=Uncommon", 11195, "32a5c0956aa748193ac30bd3aac920840e8dcaa4a2be2adb51451dc25f623fa4"],
  ["", "Palette=Emerald;Shape=Lattice;Ground=Halo;Frame=None;Finish=Matte;Aura=None;Elements=7;Symmetry=4;Rarity=Common", 3385, "590a044d9d92991737e3cb10dfcf8a4d0781e8c087e5a3162a32e8e5b5cf7eff"],
  ["abc|1:42", "Palette=Abyss;Shape=Lattice;Ground=Flat;Frame=None;Finish=Gloss;Aura=None;Elements=14;Symmetry=5;Rarity=Uncommon", 7822, "669866160f7fa8f62701dd871d5b9169943f178c9ddecac056e41080e4cbfbe3"],
  ["çü", "Palette=Ember;Shape=Bloom;Ground=Flat;Frame=Ornate;Finish=Matte;Aura=None;Elements=9;Symmetry=5;Rarity=Uncommon", 3788, "4e4f8c4e292b48b683c46de624fe7a5688d14b6e25d627728e8075989ed2e967"],
  ["9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08", "Palette=Abyss;Shape=Orbit;Ground=Grid;Frame=None;Finish=Gloss;Aura=None;Elements=13;Symmetry=5;Rarity=Uncommon", 7760, "b1fb21b75a435fb76ad3ebeed67a39e87025d6e613f5eb37fa76ec556cb48218"],
];

describe("genesis TypeScript port", () => {
  it.each(GOLDEN)("matches the Gno engine byte for byte: %j", async (seed, traits, len, hash) => {
    expect(genesisTraitString(seed)).toBe(traits);
    const svg = genesisSvg(seed);
    expect(new TextEncoder().encode(svg).length).toBe(len);
    expect(await sha256Hex(svg)).toBe(hash);
  });
});
