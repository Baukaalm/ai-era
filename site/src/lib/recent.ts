// What joined the timeline lately. The page /recent/, its Markdown twin and the feed /feed.xml are
// all written from here, out of the commits that added the event files.
import { DOMAINS, FEED_LICENSE, type TimelineEvent } from "@ai-era/schema";

import { formatDate } from "./format.ts";
import type { Addresses } from "./markdown.ts";
import type { AddingCommit } from "./provenance.ts";

/** How many events the page and the feed carry. */
export const RECENT_LIMIT = 30;

export interface Addition {
  event: TimelineEvent;
  /** When the event's file was committed, as git wrote it: "2026-12-13T01:35:39+05:00". */
  added: string;
}

/**
 * The last events to join the timeline, newest first. Events of one commit keep the order of the
 * timeline; an event whose history is unknown is left out.
 */
export function recentlyAdded(
  timeline: readonly { event: TimelineEvent; file: string }[],
  commits: ReadonlyMap<string, AddingCommit>,
  limit = RECENT_LIMIT,
): Addition[] {
  return timeline
    .map(({ event, file }) => ({ event, added: commits.get(file)?.date ?? "" }))
    .filter(({ added }) => !Number.isNaN(Date.parse(added)))
    .sort((a, b) => Date.parse(b.added) - Date.parse(a.added))
    .slice(0, limit);
}

/** The day of an addition where it was committed: "2026-12-13". */
export function dayOf(added: string): string {
  return added.slice(0, 10);
}

export interface Day {
  day: string;
  additions: Addition[];
}

/** Additions that are already newest first, gathered by the day they landed. */
export function groupByDay(additions: readonly Addition[]): Day[] {
  const days: Day[] = [];
  for (const addition of additions) {
    const day = dayOf(addition.added);
    let last = days.at(-1);
    if (last?.day !== day) {
      last = { day, additions: [] };
      days.push(last);
    }
    last.additions.push(addition);
  }
  return days;
}

function escapeXml(text: string): string {
  const entities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
  };
  return text.replace(/[&<>"]/g, (character) => entities[character] ?? character);
}

/**
 * /feed.xml in Atom: one entry per added event, dated by the day it joined the timeline. The year
 * of the event itself opens the entry's title. `builtAt` dates a feed that has no entries.
 */
export function atomFeed(
  additions: readonly Addition[],
  { site }: Addresses,
  builtAt: string,
): string {
  const entries = additions.flatMap(({ event, added }) => {
    const page = `${site}events/${event.id}/`;
    const stamp = new Date(added).toISOString();
    return [
      "<entry>",
      `<id>${escapeXml(page)}</id>`,
      `<title>${escapeXml(`${formatDate(event.date)}: ${event.title}`)}</title>`,
      `<link href="${escapeXml(page)}"/>`,
      `<published>${stamp}</published>`,
      `<updated>${stamp}</updated>`,
      `<summary>${escapeXml(event.summary)}</summary>`,
      ...event.domains.map((id) => {
        const label = DOMAINS.find((domain) => domain.id === id)?.label ?? id;
        return `<category term="${escapeXml(id)}" label="${escapeXml(label)}"/>`;
      }),
      "</entry>",
    ];
  });
  const newest = additions[0]?.added ?? builtAt;
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    "<title>AI Era: new events</title>",
    "<subtitle>Events as they join the open timeline of artificial intelligence since 1700.</subtitle>",
    `<id>${escapeXml(site)}</id>`,
    `<link href="${escapeXml(`${site}recent/`)}"/>`,
    `<link rel="self" type="application/atom+xml" href="${escapeXml(`${site}feed.xml`)}"/>`,
    `<updated>${new Date(newest).toISOString()}</updated>`,
    "<author><name>AI Era contributors</name></author>",
    `<rights>Data under ${escapeXml(FEED_LICENSE)}.</rights>`,
    ...entries,
    "</feed>",
    "",
  ].join("\n");
}
