import { describe, expect, it } from "vitest";
import type { Card } from "./schemas";
import { ownedCards } from "./owned";

const ME = "g1nelq24z8gwzmusc82fhacxpe9s785s68l8l2ap";
const OTHER = "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06";
const card = (tid: number, owner: string): Card => ({ tid: String(tid), owner, ownerName: "", traits: [], listing: null });

function reader(owners: string[]) {
  const calls: number[] = [];
  const read = async (_cid: string, offset: number, limit: number) => {
    calls.push(offset);
    return owners.slice(offset, offset + limit).map((o, i) => card(offset + i + 1, o));
  };
  return { calls, read };
}

describe("ownedCards", () => {
  it("pages until the balance is found", async () => {
    const owners = Array.from({ length: 120 }, (_, i) => (i === 3 || i === 60 ? ME : OTHER));
    const r = reader(owners);
    const got = await ownedCards({ id: "1", engineID: "genesis", minted: 120 }, ME, 2, r.read);
    expect(got.map((c) => c.tid)).toEqual(["4", "61"]);
    expect(r.calls).toEqual([0, 50]); // stops before the third page
  });
  it("stops at the minted range when the balance is stale", async () => {
    const r = reader([ME, OTHER, OTHER]);
    const got = await ownedCards({ id: "1", engineID: "genesis", minted: 3 }, ME, 5, r.read);
    expect(got.map((c) => c.tid)).toEqual(["1"]);
    expect(r.calls).toEqual([0]);
  });
  it("asks nothing for a zero balance", async () => {
    const r = reader([ME]);
    expect(await ownedCards({ id: "1", engineID: "genesis", minted: 1 }, ME, 0, r.read)).toEqual([]);
    expect(r.calls).toEqual([]);
  });
});
