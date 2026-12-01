/**
 * A one-event iCalendar file (RFC 5545) for the reveal: built in the browser,
 * downloaded by the visitor, nothing sent anywhere. Times are UTC estimates
 * from block heights (block count × average block time).
 */
export interface IcsEvent {
  uid: string;
  title: string;
  start: Date;
  end: Date;
  description: string;
  url: string;
  /** Reminders, in minutes before the start (0 = at the start). */
  alarmsBefore?: number[];
  /** Reminders, in minutes before the end (the creator's last call). */
  alarmsBeforeEnd?: number[];
}

const alarm = (title: string, trigger: string) => ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsText(title)}`, trigger, "END:VALARM"];

const pad = (n: number) => String(n).padStart(2, "0");

/** 20261124T153000Z */
export function icsTime(d: Date): string {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/** TEXT value escaping: backslash, semicolon, comma, newline. */
export function icsText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lines longer than 75 octets continue on the next line after a space. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (out.length === 0 ? 75 : 74)) {
      out.push(cur);
      cur = "";
      len = 0;
    }
    cur += ch;
    len += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export function buildIcs(e: IcsEvent, now = new Date()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sinopia//Reveal reminder//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.uid}`,
    `DTSTAMP:${icsTime(now)}`,
    `DTSTART:${icsTime(e.start)}`,
    `DTEND:${icsTime(e.end > e.start ? e.end : new Date(e.start.getTime() + 30 * 60_000))}`,
    `SUMMARY:${icsText(e.title)}`,
    `DESCRIPTION:${icsText(`${e.description}\n${e.url}`)}`,
    `URL:${e.url}`,
    ...(e.alarmsBefore ?? []).flatMap((m) => alarm(e.title, `TRIGGER:${m === 0 ? "PT0M" : `-PT${m}M`}`)),
    ...(e.alarmsBeforeEnd ?? []).flatMap((m) => alarm(e.title, `TRIGGER;RELATED=END:-PT${m}M`)),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Estimated wall-clock time of block `target`, seen from block `head` at `now`. */
export function heightToDate(target: number, head: number, avgBlockMs: number, now = Date.now()): Date {
  return new Date(now + Math.max(0, target - head) * avgBlockMs);
}
