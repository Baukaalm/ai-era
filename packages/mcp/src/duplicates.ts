// Before a new event becomes a pull request: which events already on the timeline might be the
// same one? The agent decides; this only makes sure it has looked.
import type { FeedEvent, TimelineEvent } from "@ai-era/schema";

export const CANDIDATE_LIMIT = 15;

export interface Candidate {
  /** Why the event is shown: it cites the same source, or it is close in time and field. */
  reason: "same_source" | "nearby";
  id: string;
  date: string;
  title: string;
  url: string;
}

/** Two addresses of the same page compare equal: scheme, `www.`, a final slash and a fragment do not count. */
export function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const path = parsed.pathname.replace(/\/+$/, "");
    return `${host}${path}${parsed.search}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

const yearOf = (date: string): number => Number(date.slice(0, 4));

/**
 * Events that share a source with the proposal, then events within a year of it in one of its
 * domains, nearest first.
 */
export function findCandidates(
  proposal: Pick<TimelineEvent, "id" | "date" | "domains" | "sources">,
  timeline: readonly FeedEvent[],
): Candidate[] {
  const sources = new Set(proposal.sources.map((source) => normalizeUrl(source.url)));
  const year = yearOf(proposal.date);
  const sameSource: Candidate[] = [];
  const nearby: Candidate[] = [];
  for (const event of timeline) {
    if (event.id === proposal.id) continue;
    const brief = { id: event.id, date: event.date, title: event.title, url: event.url };
    if (event.sources.some((source) => sources.has(normalizeUrl(source.url)))) {
      sameSource.push({ reason: "same_source", ...brief });
    } else if (
      Math.abs(yearOf(event.date) - year) <= 1 &&
      event.domains.some((domain) => (proposal.domains as readonly string[]).includes(domain))
    ) {
      nearby.push({ reason: "nearby", ...brief });
    }
  }
  const distance = (candidate: Candidate): number =>
    Math.abs(Date.parse(candidate.date) - Date.parse(proposal.date));
  nearby.sort((a, b) => distance(a) - distance(b));
  return [...sameSource, ...nearby].slice(0, CANDIDATE_LIMIT);
}
