import { describe, expect, it } from "vitest";
import type { IcsEvent } from "@/chain/ics";
import { reminderTimes } from "./CalendarButton";

const ev: IcsEvent = {
  uid: "creator-reveal-14@sinopia",
  title: "Reveal your secret: “Genesis Collection 3” on Sinopia",
  start: new Date(Date.UTC(2026, 10, 28, 20, 0, 0)),
  end: new Date(Date.UTC(2026, 10, 28, 22, 0, 0)),
  description: "Reveal before block 1479987.",
  url: "https://testnet.sinopia.land/collection/?c=14#reveal",
  alarmsBefore: [0],
  alarmsBeforeEnd: [20],
};

describe("reminderTimes", () => {
  it("fires at the start and 20 min before the end, future ones only, in order", () => {
    const before = ev.start.getTime() - 1;
    expect(reminderTimes(ev, before)).toEqual([ev.start.getTime(), ev.end.getTime() - 20 * 60_000]);
    expect(reminderTimes(ev, ev.start.getTime() + 1)).toEqual([ev.end.getTime() - 20 * 60_000]);
    expect(reminderTimes(ev, ev.end.getTime())).toEqual([]);
  });

  it("defaults to a reminder at the start", () => {
    expect(reminderTimes({ ...ev, alarmsBefore: undefined, alarmsBeforeEnd: undefined }, 0)).toEqual([ev.start.getTime()]);
  });
});
