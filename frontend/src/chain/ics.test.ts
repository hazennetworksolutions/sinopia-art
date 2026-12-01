import { describe, expect, it } from "vitest";
import { buildIcs, heightToDate, icsText, icsTime } from "./ics";

describe("ics", () => {
  it("formats UTC times and escapes text", () => {
    expect(icsTime(new Date(Date.UTC(2026, 10, 24, 15, 3, 9)))).toBe("20261124T150309Z");
    expect(icsText("a,b;c\\d\ne")).toBe("a\\,b\;c\\\\d\\ne");
  });
  it("builds one event with alarms, CRLF lines and folding", () => {
    const start = new Date(Date.UTC(2026, 10, 24, 16, 0, 0));
    const ics = buildIcs(
      {
        uid: "reveal-18@sinopia",
        title: "Reveal of “Genesis Collection 2” on Sinopia",
        start,
        end: new Date(start.getTime() + 3_600_000),
        description: "x".repeat(200),
        url: "https://testnet.sinopia.land/collection/?c=18",
        alarmsBefore: [0, 30],
        alarmsBeforeEnd: [20],
      },
      new Date(Date.UTC(2026, 10, 24, 12, 0, 0)),
    );
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("DTSTART:20261124T160000Z\r\n");
    expect(ics).toContain("DTEND:20261124T170000Z\r\n");
    expect(ics).toContain("TRIGGER:PT0M");
    expect(ics).toContain("TRIGGER:-PT30M");
    expect(ics).toContain("TRIGGER;RELATED=END:-PT20M");
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(3);
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    // Unfolding gives back the description.
    expect(ics.replace(/\r\n /g, "")).toContain(`DESCRIPTION:${"x".repeat(200)}\\nhttps://testnet.sinopia.land/collection/?c=18`);
  });
  it("gives an end after the start", () => {
    const start = new Date(Date.UTC(2026, 0, 1));
    expect(buildIcs({ uid: "u", title: "t", start, end: start, description: "", url: "https://x" })).toContain("DTEND:20260101T003000Z");
  });
  it("estimates a block's time", () => {
    expect(heightToDate(110, 100, 3_540, 0).getTime()).toBe(35_400);
    expect(heightToDate(90, 100, 3_540, 5).getTime()).toBe(5);
  });
});
