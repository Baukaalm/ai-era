// The events of the timeline grouped by technology, for the map and the page of each technology.
// Pure functions over the events, like structured.ts, so a test can read a page's data without
// building it.
import { TECHNOLOGIES, type TimelineEvent } from "@ai-era/schema";

export interface TechnologyRow<Item> {
  technology: (typeof TECHNOLOGIES)[number];
  /** The events of the technology, oldest first. */
  events: Item[];
  /** The date of the first event; undefined for a technology without events. */
  first?: string;
}

/**
 * Every technology with its events, oldest first. The rows follow the date of their first event,
 * so the map reads as a staircase of what appeared when; a technology without events comes last,
 * in the order of the list.
 */
export function technologyRows<Item>(
  items: readonly Item[],
  eventOf: (item: Item) => TimelineEvent,
): TechnologyRow<Item>[] {
  const rows: TechnologyRow<Item>[] = [];
  for (const technology of TECHNOLOGIES) {
    const events = items.filter((item) => eventOf(item).technologies?.includes(technology.id));
    const first = events[0];
    rows.push({
      technology,
      events,
      ...(first === undefined ? {} : { first: eventOf(first).date }),
    });
  }
  const after = (a: TechnologyRow<Item>, b: TechnologyRow<Item>): number => {
    if (a.first === undefined || b.first === undefined) {
      if (a.first === b.first) return 0;
      return a.first === undefined ? 1 : -1;
    }
    return a.first < b.first ? -1 : a.first > b.first ? 1 : 0;
  };
  return rows.sort(after);
}

/** The years of the first and the last event, "1943 to 2026"; undefined without events. */
export function yearsOf(events: readonly TimelineEvent[], joiner = " to "): string | undefined {
  const first = events[0];
  const last = events.at(-1);
  if (first === undefined || last === undefined) return undefined;
  const from = first.date.slice(0, 4);
  const to = last.date.slice(0, 4);
  return from === to ? from : `${from}${joiner}${to}`;
}
