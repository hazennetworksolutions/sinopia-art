import { describe, expect, it } from "vitest";
import { creatorUntil, isUrgent, revealDuty } from "./revealDuty";

const base = { state: "closed" as const, minted: 2, endHeight: 1000, revealDeadline: 3034, beaconSource: "committed", mode: undefined };
const silent = { creatorCommit: "ab".repeat(32), creatorRevealed: false, beaconRevealed: false };

describe("revealDuty", () => {
  it("leaves the creator's turn until the beacon grace window", () => {
    expect(creatorUntil(base)).toBe(3034 - 254 - 1);
    expect(creatorUntil({ ...base, beaconSource: "gno.land/r/x/drand" })).toBe(3034);
  });
  it("announces the duty during the sale", () => {
    expect(revealDuty({ ...base, state: "minting" }, silent, 900)).toEqual({ kind: "upcoming", saleEnd: 1000, until: 2779, deadline: 3034 });
    expect(isUrgent(revealDuty({ ...base, state: "minting" }, silent, 900))).toBe(false);
  });
  it("asks for the reveal after the sale, then warns, then expires", () => {
    expect(revealDuty(base, silent, 1001)).toEqual({ kind: "reveal", until: 2779, deadline: 3034 });
    expect(revealDuty(base, silent, 2779)?.kind).toBe("reveal");
    expect(revealDuty(base, silent, 2780)?.kind).toBe("late");
    expect(revealDuty(base, silent, 3035)?.kind).toBe("expired");
    expect(isUrgent(revealDuty(base, silent, 1001))).toBe(true);
  });
  it("offers Finalize once the creator has revealed", () => {
    const mine = { ...silent, creatorRevealed: true };
    expect(revealDuty(base, mine, 1100)).toEqual({ kind: "finalize", ready: false, deadline: 3034 });
    expect(isUrgent(revealDuty(base, mine, 1100))).toBe(false);
    expect(revealDuty(base, { ...mine, beaconRevealed: true }, 1100)).toEqual({ kind: "finalize", ready: true, deadline: 3034 });
    expect(revealDuty(base, mine, 3035)).toEqual({ kind: "finalize", ready: true, deadline: 3034 });
  });
  it("asks nothing when there is nothing to reveal", () => {
    expect(revealDuty({ ...base, minted: 0 }, silent, 1001)).toBeNull();
    expect(revealDuty({ ...base, state: "final" }, silent, 1001)).toBeNull();
    expect(revealDuty({ ...base, state: "draft", revealDeadline: 0 }, silent, 1)).toBeNull();
    expect(revealDuty({ ...base, mode: "open" }, silent, 1001)).toBeNull();
    expect(revealDuty(base, { ...silent, creatorCommit: "" }, 1001)).toBeNull();
    expect(revealDuty(base, undefined, 1001)).toBeNull();
  });
});
