import type { FeedEvent } from "@ai-era/schema";
import { describe, expect, it } from "vitest";

import { searchEvents } from "./search.ts";

function event(
  id: string,
  date: string,
  title: string,
  domains: string[],
  summary = "",
): FeedEvent {
  return {
    id,
    date,
    title,
    summary,
    domains,
    sources: [{ url: `https://example.org/${id}`, title: `Source of ${id}` }],
    related: [],
    proposed_by: { kind: "human" },
    url: `https://example.org/events/${id}/`,
  };
}

const events = [
  event("1950-turing-test", "1950-10", "Turing proposes the imitation game", ["foundations"]),
  event("1966-eliza", "1966-01", "ELIZA holds a conversation", ["language"], "A chatbot."),
  event("2017-transformer", "2017-06-12", "The transformer", ["language", "learning"]),
  event("2018-bert", "2018-10-11", "BERT", ["language"], "Built on the transformer."),
  event("2021-rene", "2021", "René's café robot", ["robotics"]),
];
const ids = (found: { events: FeedEvent[] }) => found.events.map((item) => item.id);

describe("searchEvents", () => {
  it("returns everything oldest first when nothing is asked", () => {
    expect(ids(searchEvents(events))).toEqual([
      "1950-turing-test",
      "1966-eliza",
      "2017-transformer",
      "2018-bert",
      "2021-rene",
    ]);
  });

  it("puts a match in the title before a match in the summary", () => {
    expect(ids(searchEvents(events, { query: "transformer" }))).toEqual([
      "2017-transformer",
      "2018-bert",
    ]);
  });

  it("requires every word and ignores case, punctuation and accents", () => {
    expect(ids(searchEvents(events, { query: "IMITATION, turing!" }))).toEqual([
      "1950-turing-test",
    ]);
    expect(ids(searchEvents(events, { query: "turing transformer" }))).toEqual([]);
    expect(ids(searchEvents(events, { query: "rene cafe" }))).toEqual(["2021-rene"]);
  });

  it("finds an event by the title of its source", () => {
    expect(ids(searchEvents(events, { query: "source of 1966-eliza" }))).toEqual(["1966-eliza"]);
  });

  it("narrows by domain and by years, both ends included", () => {
    expect(ids(searchEvents(events, { domain: "language" }))).toEqual([
      "1966-eliza",
      "2017-transformer",
      "2018-bert",
    ]);
    expect(
      ids(searchEvents(events, { domain: "language", year_from: 2017, year_to: 2017 })),
    ).toEqual(["2017-transformer"]);
    expect(ids(searchEvents(events, { year_to: 1966 }))).toEqual([
      "1950-turing-test",
      "1966-eliza",
    ]);
  });

  it("cuts the list at the limit and still reports how many matched", () => {
    const found = searchEvents(events, { limit: 2 });
    expect(found.total).toBe(5);
    expect(found.events).toHaveLength(2);
  });

  it("never returns more than 50 events", () => {
    const many = Array.from({ length: 80 }, (_, index) =>
      event(`2000-e${String(index)}`, "2000", `Event ${String(index)}`, ["learning"]),
    );
    expect(searchEvents(many, { limit: 500 }).events).toHaveLength(50);
  });
});
