import { describe, expect, it } from "vitest";
import { realmAddress } from "./address";

// Read off a live chain with chain.PackageAddress(); same vectors as scripts/pkgaddr.py.
const DEPLOYER = "g1hx4z2kwrnzd9up3g0gd4hspc6v78e4r90jkke3";
const KNOWN: Record<string, string> = {
  [`gno.land/r/${DEPLOYER}/nft56`]: "g1mheknqssaehgw0h7c22x4q84ycyhnw54cwutrm",
  [`gno.land/r/${DEPLOYER}/nftmarket56`]: "g1yh7kt359uygdrrm826a3u3nzrrr0fqjklanymd",
  [`gno.land/r/${DEPLOYER}/nftoffers56`]: "g1esexc5cdurjy730ys7ya0maugspaaat0qfv2pn",
};

describe("realmAddress", () => {
  it.each(Object.entries(KNOWN))("%s", async (path, addr) => {
    expect(await realmAddress(path)).toBe(addr);
  });
});
