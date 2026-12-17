// The years of the timeline that stand on their own: the page of a year and its Markdown twin are
// written from here. Pure functions over the events, like structured.ts.
import type { TimelineEvent } from "@ai-era/schema";

/**
 * From this many events on, a year has a page of its own. With fewer the page would say what the
 * page of each event says, under another address.
 */
export const YEAR_PAGE_MIN_EVENTS = 4;

export interface YearPage {
  /** The year, "2026". */
  year: string;
  /** Its events, oldest first. */
  events: TimelineEvent[];
}

/** Every year with at least YEAR_PAGE_MIN_EVENTS events, oldest first. */
export function yearPages(timeline: readonly { event: TimelineEvent }[]): YearPage[] {
  const pages: YearPage[] = [];
  for (const { event } of timeline) {
    const year = event.date.slice(0, 4);
    const last = pages.at(-1);
    // the timeline is in date order, so the events of a year come one after another
    if (last?.year === year) last.events.push(event);
    else pages.push({ year, events: [event] });
  }
  return pages.filter((page) => page.events.length >= YEAR_PAGE_MIN_EVENTS);
}

/** The title of a year's page: "2026 in the history of artificial intelligence". */
export function yearTitle(year: string): string {
  return `${year} in the history of artificial intelligence`;
}
