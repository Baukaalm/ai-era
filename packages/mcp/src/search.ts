import type { FeedEvent } from "@ai-era/schema";

export const SEARCH_LIMIT_DEFAULT = 20;
export const SEARCH_LIMIT_MAX = 50;

export interface SearchQuery {
  /** Words that must all appear in the event: title, summary, id or source titles. */
  query?: string | undefined;
  domain?: string | undefined;
  year_from?: number | undefined;
  year_to?: number | undefined;
  limit?: number | undefined;
}

export interface SearchResult {
  /** How many events match, before the limit. */
  total: number;
  events: FeedEvent[];
}

function fold(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

function words(text: string): string[] {
  return fold(text).match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** 0 when a word is missing; otherwise higher when the words sit in the title. */
function score(event: FeedEvent, terms: readonly string[]): number {
  const title = fold(`${event.title} ${event.id}`);
  const rest = fold(`${event.summary} ${event.sources.map((source) => source.title).join(" ")}`);
  let total = 0;
  for (const term of terms) {
    if (title.includes(term)) total += 3;
    else if (rest.includes(term)) total += 1;
    else return 0;
  }
  return total;
}

/** Filters by domain and years, then by words. With words the best match comes first, otherwise the oldest. */
export function searchEvents(events: readonly FeedEvent[], query: SearchQuery = {}): SearchResult {
  const terms = words(query.query ?? "");
  const limit = Math.min(Math.max(query.limit ?? SEARCH_LIMIT_DEFAULT, 1), SEARCH_LIMIT_MAX);
  const matches: { event: FeedEvent; score: number }[] = [];
  for (const event of events) {
    const year = Number(event.date.slice(0, 4));
    if (query.domain !== undefined && !event.domains.includes(query.domain)) continue;
    if (query.year_from !== undefined && year < query.year_from) continue;
    if (query.year_to !== undefined && year > query.year_to) continue;
    const points = terms.length === 0 ? 1 : score(event, terms);
    if (points > 0) matches.push({ event, score: points });
  }
  matches.sort(
    (a, b) =>
      b.score - a.score ||
      a.event.date.localeCompare(b.event.date) ||
      a.event.id.localeCompare(b.event.id),
  );
  return { total: matches.length, events: matches.slice(0, limit).map((match) => match.event) };
}
