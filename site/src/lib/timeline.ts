import {
  DOMAINS,
  TECHNOLOGIES,
  type DomainId,
  type TechnologyId,
  type TimelineEvent,
} from "@ai-era/schema";
import { getCollection } from "astro:content";

import { eventsRoot } from "../content.config.ts";
import type { Addresses } from "./markdown.ts";
import {
  describeProvenance,
  readAddLog,
  readChangeLog,
  type AddingCommit,
  type Provenance,
} from "./provenance.ts";
import { recentlyAdded, type Addition } from "./recent.ts";
import { technologyRows, type TechnologyRow } from "./technologies.ts";
import { yearPages, type YearPage } from "./year.ts";

/** The years with a page of their own, oldest first. */
export async function getYearPages(): Promise<YearPage[]> {
  return yearPages(await getTimeline());
}

/** The page of one year of the timeline. */
export function yearPageHref(year: string): string {
  return href(`year/${year}/`);
}

/** The round anniversaries of the twelve months after the day of the build. */
export function anniversariesHref(): string {
  return href("anniversaries/");
}

export const REPOSITORY = "Baukaalm/ai-era";
export const REPOSITORY_URL = `https://github.com/${REPOSITORY}`;

/** The site in one sentence: the front page, llms.txt and link previews all say this. */
export const SITE_DESCRIPTION =
  "An open timeline of how artificial intelligence developed since 1700 and what it changed, field by field. Every event cites its sources.";

export interface TimelineEntry {
  event: TimelineEvent;
  /** Path of the event file in the repository. */
  file: string;
}

/** A link inside the site: follows the base path, so the site survives a move under a prefix. */
export function href(path = ""): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\//, "")}`;
}

/** Absolute addresses for what is read away from the site: Markdown, llms.txt, the sitemap. */
export function addresses(site: URL | undefined): Addresses {
  return { site: new URL(import.meta.env.BASE_URL, site).href, repository: REPOSITORY_URL };
}

export function eventHref(id: string): string {
  return href(`events/${id}/`);
}

/**
 * The place of a year in the full timeline: the list on the front page gives the first event of
 * every year that year as its anchor (`Timeline.astro`).
 */
export function yearHref(date: string): string {
  return `${href()}#${date.slice(0, 4)}`;
}

export function domainHref(id: DomainId): string {
  return href(`domain/${id}/`);
}

export function domainLabel(id: DomainId): string {
  return DOMAINS.find((domain) => domain.id === id)?.label ?? id;
}

export function technologiesHref(): string {
  return href("technologies/");
}

export function technologyHref(id: TechnologyId): string {
  return href(`technologies/${id}/`);
}

export function technologyLabel(id: TechnologyId): string {
  return TECHNOLOGIES.find((technology) => technology.id === id)?.label ?? id;
}

/** The events of the timeline that belong to a technology, grouped for the map and its pages. */
export async function getTechnologyRows(): Promise<TechnologyRow<TimelineEntry>[]> {
  return technologyRows(await getTimeline(), ({ event }) => event);
}

let timeline: Promise<TimelineEntry[]> | undefined;

/** Every event, oldest first. */
export function getTimeline(): Promise<TimelineEntry[]> {
  timeline ??= getCollection("events").then((entries) =>
    entries
      .map(({ data }) => ({ event: data.event, file: data.file }))
      .sort(
        (a, b) => a.event.date.localeCompare(b.event.date) || a.event.id.localeCompare(b.event.id),
      ),
  );
  return timeline;
}

/**
 * The events to show beside one event: those it names in `related` and those that name it, oldest
 * first. A link written in one file reads both ways, so nobody has to repeat it in the other.
 */
export function relatedTo(
  timeline: readonly TimelineEntry[],
  event: TimelineEvent,
): TimelineEvent[] {
  return timeline
    .map((entry) => entry.event)
    .filter(
      (other) =>
        other.id !== event.id &&
        (event.related.includes(other.id) || other.related.includes(event.id)),
    );
}

/**
 * Why two related events are tied, if either file says so. Like the link itself, the reason is
 * written once, in the event that names the other, and read from both.
 */
export function whyRelated(event: TimelineEvent, other: TimelineEvent): string | undefined {
  return event.related_why?.[other.id] ?? other.related_why?.[event.id];
}

let addLog: Promise<Map<string, AddingCommit>> | undefined;

/** The commit that added each event file; read from git once for the whole build. */
function getAddLog(): Promise<Map<string, AddingCommit>> {
  addLog ??= readAddLog(eventsRoot());
  return addLog;
}

/** When an event's file joined the repository, as git wrote it; nothing in a build without history. */
export async function getAdded(file: string): Promise<string | undefined> {
  const date = (await getAddLog()).get(file)?.date;
  return date === undefined || Number.isNaN(Date.parse(date)) ? undefined : date;
}

let changeLog: Promise<Map<string, string>> | undefined;

/** The commit that changed each event file last; read from git once for the whole build. */
function getChangeLog(): Promise<Map<string, string>> {
  changeLog ??= readChangeLog(eventsRoot());
  return changeLog;
}

/** The day an event's file last changed, "2026-12-14"; nothing in a build without history. */
export async function getLastChanged(file: string): Promise<string | undefined> {
  const date = (await getChangeLog()).get(file)?.slice(0, 10);
  return date === undefined || Number.isNaN(Date.parse(date)) ? undefined : date;
}

/** The last events to join the timeline, newest first; none where the build has no git history. */
export async function getRecent(): Promise<Addition[]> {
  return recentlyAdded(await getTimeline(), await getAddLog());
}

export function recentHref(): string {
  return href("recent/");
}

/** The feed of added events, for a feed reader. */
export function feedHref(): string {
  return href("feed.xml");
}

let provenance: Promise<(entry: TimelineEntry) => Provenance> | undefined;

/** Who proposed an event on its own, and the commit that added it to the timeline. */
export function getProvenance(): Promise<(entry: TimelineEntry) => Provenance> {
  provenance ??= getAddLog().then(
    (commits) => (entry) => describeProvenance(entry.event.proposed_by, commits.get(entry.file)),
  );
  return provenance;
}

export function editUrl(file: string): string {
  return `${REPOSITORY_URL}/edit/main/${file}`;
}

/** Where a reader writes to the maintainer without a GitHub account. */
export const FEEDBACK_EMAIL = "baur3dn@gmail.com";

export const DISCUSSIONS_URL = `${REPOSITORY_URL}/discussions`;

/** A new discussion about one event, in the category kept for that; its form takes the address. */
export function discussUrl(event: TimelineEvent, page: string): string {
  const query = new URLSearchParams({
    category: "events",
    title: `[${event.id}] ${event.title}`,
    event: page,
  });
  return `${DISCUSSIONS_URL}/new?${query.toString()}`;
}

export function discussionsSearchUrl(id: string): string {
  return `${DISCUSSIONS_URL}?discussions_q=${encodeURIComponent(id)}`;
}

/** The "Missing events" form: four fields, no YAML; its first line points writers to a pull request. */
export const PROPOSE_URL = `${DISCUSSIONS_URL}/new?category=missing-events`;

/** The site's own page on proposing an event: every way to send one, with and without GitHub. */
export function proposeHref(): string {
  return href("propose/");
}
