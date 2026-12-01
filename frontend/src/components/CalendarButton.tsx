"use client";

import { useEffect, useRef, useState } from "react";
import { buildIcs, type IcsEvent } from "@/chain/ics";

/** When the browser reminder fires: the event's alarms (minutes before start / before end), future ones only. */
export function reminderTimes(e: IcsEvent, now = Date.now()): number[] {
  const at = [
    ...(e.alarmsBefore ?? [0]).map((m) => e.start.getTime() - m * 60_000),
    ...(e.alarmsBeforeEnd ?? []).map((m) => e.end.getTime() - m * 60_000),
  ];
  return [...new Set(at)].filter((t) => t > now).sort((a, b) => a - b);
}

/** setTimeout's ceiling (~24.8 days); later reminders are not scheduled. */
const MAX_DELAY = 2_147_000_000;

/**
 * Two ways to be reminded: a calendar file (.ics: Apple, Google, Outlook,
 * Android and most other calendars open it) or a browser notification while
 * this tab stays open. Everything is built in the browser; nothing is sent anywhere.
 */
export function CalendarButton({ event, fileName, label = "Remind me" }: { event: IcsEvent; fileName: string; label?: string }) {
  const [browser, setBrowser] = useState<"idle" | "set" | "denied" | "unsupported" | "none">("idle");
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const download = () => {
    const url = URL.createObjectURL(new Blob([buildIcs(event)], { type: "text/calendar" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };

  const remind = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return setBrowser("unsupported");
    const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (permission !== "granted") return setBrowser("denied");
    const times = reminderTimes(event).filter((t) => t - Date.now() < MAX_DELAY);
    if (times.length === 0) return setBrowser("none");
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = times.map((t) =>
      window.setTimeout(() => {
        const n = new Notification(event.title, { body: event.description, tag: `${event.uid}-${t}` });
        n.onclick = () => {
          window.focus();
          window.location.href = event.url;
        };
      }, t - Date.now()),
    );
    setBrowser("set");
  };

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-ghost btn-sm" onClick={download} title="Apple, Google, Outlook, Android and most calendar apps open this file">
          Calendar file (.ics)
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void remind()} disabled={browser === "set"}>
          {browser === "set" ? "Browser reminder set" : "Browser reminder"}
        </button>
      </div>
      {browser === "set" && <p className="text-xs text-muted">This tab will notify you; keep it open (closing it cancels the reminder).</p>}
      {browser === "denied" && <p className="text-xs text-muted">Notifications are blocked for this site; allow them in the browser, or use a calendar.</p>}
      {browser === "unsupported" && <p className="text-xs text-muted">This browser has no notifications; use a calendar instead.</p>}
      {browser === "none" && <p className="text-xs text-muted">Nothing left to remind you of: the time has already come.</p>}
    </div>
  );
}
