// The round anniversaries of the twelve months after the day of the build: the page
// /anniversaries/ and its Markdown twin are written from here. Pure functions over the events,
// like structured.ts.
import type { TimelineEvent } from "@ai-era/schema";

/** A round anniversary comes every five years. */
export function isRound(years: number): boolean {
  return years > 0 && years % 5 === 0;
}

export interface Anniversary {
  event: TimelineEvent;
  /** The years the event has then: 10. */
  years: number;
  /** The anniversary, to the precision of the event's date: "2027-06-12", "2027-06" or "2027". */
  date: string;
}

export interface Anniversaries {
  /** The first of the twelve months, "2026-12-18": the day of the build. */
  from: string;
  /** The last of them: "2027-12-17". */
  till: string;
  /** By date; the events of one date oldest first. */
  anniversaries: Anniversary[];
}

const DAY = 86_400_000;
const yearOf = (time: number): number => new Date(time).getUTCFullYear();
const dayOf = (time: number): string => new Date(time).toISOString().slice(0, 10);

/**
 * The round anniversaries of the twelve months from `now`, by date. An event is dated by the day,
 * the month or the year its sources state, and so is its anniversary: one to a day counts when its
 * day falls in the time, one to a month while any day of that month does, one to a year when that
 * year begins in it: the year under way is nearly over.
 */
export function anniversaries(
  timeline: readonly { event: TimelineEvent }[],
  now: Date,
): Anniversaries {
  const from = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const end = Date.UTC(now.getUTCFullYear() + 1, now.getUTCMonth(), now.getUTCDate());
  const found: Anniversary[] = [];
  for (const { event } of timeline) {
    const [year = "", month, date] = event.date.split("-");
    for (let at = yearOf(from); at <= yearOf(end - 1); at++) {
      const years = at - Number(year);
      if (!isRound(years)) continue;
      let time: number;
      if (date === undefined) {
        time = Date.UTC(at, month === undefined ? 0 : Number(month) - 1, 1);
        // the month counts while any day of it is in the time, so from the day it ends
        const over = month === undefined ? time : Date.UTC(at, Number(month), 1);
        if (over <= from || time >= end) continue;
      } else {
        time = Date.UTC(at, Number(month) - 1, Number(date));
        // 29 February has an anniversary only in a year that has that day
        const kept = new Date(time).getUTCMonth() === Number(month) - 1;
        if (!kept || time < from || time >= end) continue;
      }
      found.push({ event, years, date: `${String(at)}${event.date.slice(4)}` });
    }
  }
  const byDate = (a: Anniversary, b: Anniversary): number =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : a.event.date.localeCompare(b.event.date);
  return {
    from: dayOf(from),
    till: dayOf(end - DAY),
    anniversaries: found.sort(byDate),
  };
}
