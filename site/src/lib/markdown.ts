// The Markdown twin of every page: what an AI agent reads instead of the HTML. Built from the same
// events as the pages, so the two cannot drift apart.
import { DOMAINS, FEED_LICENSE, type DomainId, type TimelineEvent } from "@ai-era/schema";

import { decadeOf, formatDate } from "./format.ts";
import type { Way } from "./propose.ts";
import { soleProposer } from "./provenance.ts";
import type { Day } from "./recent.ts";

/** Addresses the Markdown points at. `site` is the front page, ending in a slash. */
export interface Addresses {
  site: string;
  repository: string;
}

/** The Markdown twin of a page whose address ends in a slash. */
export function markdownUrl(pageUrl: string): string {
  return `${pageUrl}index.md`;
}

function eventUrl(site: string, id: string): string {
  return `${site}events/${id}/`;
}

function domainUrl(site: string, id: DomainId): string {
  return `${site}domain/${id}/`;
}

function labelOf(id: DomainId): string {
  return DOMAINS.find((domain) => domain.id === id)?.label ?? id;
}

/** Event text is plain text: keep it from being read as Markdown. */
export function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_[\]<>])/g, "\\$1");
}

function link(text: string, url: string): string {
  return `[${escapeMarkdown(text)}](${url})`;
}

function eventLine(event: TimelineEvent, site: string): string {
  const fields = event.domains.map(labelOf).join(", ");
  const page = markdownUrl(eventUrl(site, event.id));
  return `- ${formatDate(event.date)}: ${link(event.title, page)} (${fields})`;
}

function span(events: readonly TimelineEvent[]): string {
  const first = events[0];
  const last = events.at(-1);
  if (first === undefined || last === undefined) return "No events yet.";
  const count = events.length === 1 ? "1 event" : `${String(events.length)} events`;
  return `${count}, ${first.date.slice(0, 4)} to ${last.date.slice(0, 4)}.`;
}

function byDecade(events: readonly TimelineEvent[], site: string): string[] {
  const lines: string[] = [];
  let current: number | undefined;
  for (const event of events) {
    const decade = decadeOf(event.date);
    if (decade !== current) {
      lines.push("", `## ${String(decade)}s`, "");
      current = decade;
    }
    lines.push(eventLine(event, site));
  }
  return lines;
}

export interface ListPage {
  title: string;
  description: string;
  /** Address of the HTML page this Markdown stands for. */
  page: string;
  /** Events of the page, oldest first. */
  events: readonly TimelineEvent[];
  /** The domain of the page; omit on the whole timeline. */
  domain?: DomainId;
}

/** The whole timeline or one domain of it: one line per event. */
export function listMarkdown(list: ListPage, { site }: Addresses): string {
  const fields = DOMAINS.filter((domain) => domain.id !== list.domain)
    .map((domain) => link(domain.label, markdownUrl(domainUrl(site, domain.id))))
    .join(", ");
  return [
    `# ${escapeMarkdown(list.title)}`,
    "",
    `> ${list.description}`,
    "",
    `${span(list.events)} Every line links to the event in Markdown, with its paragraph and its sources.`,
    "",
    list.domain === undefined
      ? `By field: ${fields}.`
      : `${link("The whole timeline", markdownUrl(site))}. Other fields: ${fields}.`,
    ...byDecade(list.events, site),
    "",
    "---",
    "",
    `- This page in HTML: ${list.page}`,
    `- Every event as JSON: ${site}events.json`,
    `- Data under ${FEED_LICENSE}.`,
    "",
  ].join("\n");
}

export interface EventPage {
  event: TimelineEvent;
  /** Path of the event file in the repository. */
  file: string;
  /** The events this one names as related and those that name it, oldest first. */
  related: readonly TimelineEvent[];
  previous?: TimelineEvent | undefined;
  next?: TimelineEvent | undefined;
}

/** One event: its paragraph, sources and neighbours. */
export function eventMarkdown(
  { event, file, related, previous, next }: EventPage,
  { site, repository }: Addresses,
): string {
  const fields = event.domains
    .map((domain) => link(labelOf(domain), markdownUrl(domainUrl(site, domain))))
    .join(", ");
  const sources = event.sources.map((source, index) => {
    const archived = source.archive_url ? `, archived copy: ${source.archive_url}` : "";
    return `${String(index + 1)}. ${link(source.title, source.url)}${archived}`;
  });
  const neighbours = [
    previous && `- Before: ${eventLine(previous, site).slice(2)}`,
    next && `- After: ${eventLine(next, site).slice(2)}`,
  ].filter((line) => line !== undefined);
  const proposer = soleProposer(event.proposed_by);
  return [
    `# ${escapeMarkdown(event.title)}`,
    "",
    `- Date: ${formatDate(event.date)}`,
    `- Fields: ${fields}`,
    "",
    escapeMarkdown(event.summary),
    "",
    "## Sources",
    "",
    ...sources,
    ...(related.length > 0
      ? [
          "",
          "## Related events",
          "",
          ...related.map((other) => {
            const why = event.related_why?.[other.id] ?? other.related_why?.[event.id];
            return `${eventLine(other, site)}${why === undefined ? "" : `. Why: ${escapeMarkdown(why)}`}`;
          }),
        ]
      : []),
    ...(neighbours.length > 0 ? ["", "## On the timeline", "", ...neighbours] : []),
    "",
    "---",
    "",
    ...(proposer === undefined ? [] : [`- Proposed by ${proposer}.`]),
    `- This page in HTML: ${eventUrl(site, event.id)}`,
    `- Correct or extend it: ${repository}/edit/main/${file}`,
    `- ${link("The whole timeline", markdownUrl(site))}`,
    `- Data under ${FEED_LICENSE}.`,
    "",
  ].join("\n");
}

/** /recent/: the last events to join the timeline, under the day each was added. */
export function recentMarkdown(days: readonly Day[], { site }: Addresses): string {
  const count = days.reduce((sum, day) => sum + day.additions.length, 0);
  return [
    "# Recently added",
    "",
    count === 0
      ? "> The history of additions is not available in this build."
      : `> The last ${count === 1 ? "event" : `${String(count)} events`} to join the AI Era timeline, newest first, under the day each was added.`,
    ...days.flatMap(({ day, additions }) => [
      "",
      `## ${formatDate(day)}`,
      "",
      ...additions.map(({ event }) => eventLine(event, site)),
    ]),
    "",
    "---",
    "",
    `- This page in HTML: ${site}recent/`,
    `- The same as a feed: ${site}feed.xml`,
    `- ${link("The whole timeline", markdownUrl(site))}`,
    `- Data under ${FEED_LICENSE}.`,
    "",
  ].join("\n");
}

export interface ProposePage {
  needs: readonly string[];
  ways: readonly Way[];
  review: string;
}

/** /propose/: what an event needs and every way to send one. */
export function proposeMarkdown({ needs, ways, review }: ProposePage, { site }: Addresses): string {
  return [
    "# Propose an event",
    "",
    `> ${review}`,
    "",
    "## What an event needs",
    "",
    ...needs.map((need) => `- ${need}`),
    "",
    "## How to send it",
    "",
    ...ways.map((way) => `- ${way.name}: ${way.text} ${link(way.link.text, way.link.url)}`),
    "",
    "---",
    "",
    `- This page in HTML: ${site}propose/`,
    `- ${link("The whole timeline", markdownUrl(site))}: search it first, the event may already be there under another title`,
    "",
  ].join("\n");
}

/** /llms.txt: where an agent should start, in the llmstxt.org form. */
export function llmsText(
  events: readonly TimelineEvent[],
  description: string,
  { site, repository }: Addresses,
): string {
  const counts = new Map<DomainId, number>();
  for (const event of events) {
    for (const domain of event.domains) counts.set(domain, (counts.get(domain) ?? 0) + 1);
  }
  return [
    "# AI Era",
    "",
    `> ${description}`,
    "",
    `${span(events)} Each event has a date, a title, a paragraph, the fields it belongs to and its sources. People and AI agents propose events as pull requests; a person reviews each one before it is published. Data under ${FEED_LICENSE}.`,
    "",
    `Every page has a Markdown twin at the same address plus \`index.md\`: ${eventUrl(site, "<id>")}index.md for an event, ${site}domain/<field>/index.md for a field.`,
    "",
    "## Timeline",
    "",
    `- ${link("The whole timeline", markdownUrl(site))}: every event, one line each, oldest first`,
    `- ${link("events.json", `${site}events.json`)}: every event with its paragraph and sources in one file`,
    `- ${link("Recently added", markdownUrl(`${site}recent/`))}: the last events to join the timeline, newest first; the same as an Atom feed at ${site}feed.xml`,
    "",
    "## Fields",
    "",
    ...DOMAINS.map(
      (domain) =>
        `- ${link(domain.label, markdownUrl(domainUrl(site, domain.id)))}: ${domain.description} ${String(counts.get(domain.id) ?? 0)} events`,
    ),
    "",
    "## Contributing",
    "",
    `- ${link("Propose an event", markdownUrl(`${site}propose/`))}: what an event needs and every way to send one`,
    `- ${link("How to write an event file", `${repository}/blob/main/CONTRIBUTING.md`)}: the YAML of an event and how a pull request is reviewed`,
    `- ${link("ai-era-mcp", `${repository}/tree/main/packages/mcp`)}: an MCP server to search the timeline from an agent`,
    `- ${link("Repository", repository)}: one YAML file per event under events/`,
    "",
  ].join("\n");
}
