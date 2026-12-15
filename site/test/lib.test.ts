import { TECHNOLOGIES, type TechnologyId, type TimelineEvent } from "@ai-era/schema";
import { describe, expect, it } from "vitest";

import {
  centuryLabel,
  decadeOf,
  decimalYear,
  formatDate,
  groupByDecade,
  hostOf,
  positionOnScale,
} from "../src/lib/format.ts";
import { describeProvenance, parseAddLog } from "../src/lib/provenance.ts";
import { atomFeed, groupByDay, recentlyAdded } from "../src/lib/recent.ts";
import { MAP_ERAS, isRecent, mapScale, positionOnMap } from "../src/lib/scale.ts";
import { technologyRows, yearsOf } from "../src/lib/technologies.ts";

describe("formatDate", () => {
  it("follows the precision of the date", () => {
    expect(formatDate("1843")).toBe("1843");
    expect(formatDate("1950-10")).toBe("October 1950");
    expect(formatDate("1986-10-09")).toBe("9 October 1986");
  });
});

describe("grouping", () => {
  it("names decades and centuries", () => {
    expect(decadeOf("1843")).toBe(1840);
    expect(decadeOf("2000-01-01")).toBe(2000);
    expect([1700, 1843, 1900, 2024].map(centuryLabel)).toEqual([
      "18th century",
      "19th century",
      "20th century",
      "21st century",
    ]);
  });

  it("splits a sorted list into centuries and decades", () => {
    const grouped = groupByDecade(["1843", "1848", "1854", "1950-10", "2012-09-30"], (d) => d);
    expect(grouped.map((group) => [group.century, group.decades.map((d) => d.decade)])).toEqual([
      ["19th century", [1840, 1850]],
      ["20th century", [1950]],
      ["21st century", [2010]],
    ]);
    expect(grouped[0]?.decades[0]?.items).toEqual(["1843", "1848"]);
  });
});

describe("the scale of the time strip", () => {
  it("turns a date of any precision into a fraction of a year", () => {
    expect(decimalYear("1950")).toBe(1950);
    expect(decimalYear("1950-07")).toBe(1950.5);
    expect(decimalYear("1950-07-01")).toBe(1950.5);
  });

  it("places a date between two years as a percentage and keeps it on the strip", () => {
    expect(positionOnScale("1700", 1700, 2100)).toBe(0);
    expect(positionOnScale("1900", 1700, 2100)).toBe(50);
    expect(positionOnScale("2100", 1700, 2100)).toBe(100);
    expect(positionOnScale("2200", 1700, 2100)).toBe(100);
    expect(positionOnScale("1650", 1700, 2100)).toBe(0);
  });
});

describe("the scale of the map of technologies", () => {
  const scale = mapScale(2027);

  it("breaks 1700 to the last year into three eras that fill the width", () => {
    expect(scale.eras).toEqual([
      { from: 1700, to: 1940, left: 0, width: 13 },
      { from: 1940, to: 2010, left: 13, width: 34 },
      { from: 2010, to: 2027, left: 47, width: 53 },
    ]);
    expect(scale.eras.at(-1)?.left).toBe(100 - (scale.eras.at(-1)?.width ?? 0));
    expect(MAP_ERAS.reduce((sum, era) => sum + era.share, 0)).toBeCloseTo(1);
    // every era but the first begins where the one before ends
    expect(
      scale.eras.slice(1).filter((era, index) => {
        const before = scale.eras[index];
        return before === undefined || era.left !== before.left + before.width;
      }),
    ).toEqual([]);
  });

  it("draws each era to its own scale and keeps the order of the years", () => {
    expect(positionOnMap("1700", scale)).toBe(0);
    expect(positionOnMap("1939", scale)).toBeLessThan(13);
    expect(positionOnMap("1940", scale)).toBe(13);
    expect(positionOnMap("2010", scale)).toBe(47);
    expect(positionOnMap("2027", scale)).toBe(100);
    expect(positionOnMap("2028", scale)).toBe(100);
    // the last seventeen years take more than half of the width, where the strip gives them one part in twenty
    expect(positionOnMap("2012-09-30", scale)).toBeGreaterThan(47 + 53 * 0.15);
    const years = [
      "1739",
      "1804",
      "1943",
      "1958-12-30",
      "1986-10-09",
      "2012-09-30",
      "2022-11-30",
      "2026-09-03",
    ];
    const places = years.map((date) => positionOnMap(date, scale));
    expect(places).toEqual([...places].sort((a, b) => a - b));
    // a year is wider in a short era than in a long one
    const year = (date: string): number =>
      positionOnMap(date, scale) - positionOnMap(`${date.slice(0, 3)}0`, scale);
    expect(year("2016")).toBeGreaterThan(year("1976"));
    expect(year("1976")).toBeGreaterThan(year("1816"));
  });

  it("calls an event of the last two years recent", () => {
    const today = new Date("2026-12-15T00:00:00Z");
    expect(isRecent("2026-09-03", today)).toBe(true);
    expect(isRecent("2025-02-24", today)).toBe(true);
    expect(isRecent("2024-12-20", today)).toBe(true);
    expect(isRecent("2024-08-20", today)).toBe(false);
    expect(isRecent("2024", today)).toBe(false);
    expect(isRecent("2012-09-30", today)).toBe(false);
  });
});

describe("hostOf", () => {
  it("shows the site a source lives on", () => {
    expect(hostOf("https://www.nature.com/articles/323533a0")).toBe("nature.com");
    expect(hostOf("https://arxiv.org/abs/1706.03762")).toBe("arxiv.org");
  });
});

const log = [
  "\u0000ccc3333333\tGitHub User\t2026-12-12T10:00:00Z\tAdd the transformer paper (#12)",
  "",
  "events/2017/2017-transformer.yaml",
  "\u0000bbb2222222\tBauyrzhan\t2026-12-01T09:00:00+05:00\tfeat: first 30 events",
  "",
  "events/1950/1950-turing-test.yaml",
  "events/2017/2017-transformer.yaml",
  "\u0000aaa1111111\tSomeone\t2026-12-05T23:30:00+05:00\tAdd an event (#7)",
  "",
  "events/1966/1966-eliza.yaml",
  "",
].join("\n");

describe("parseAddLog", () => {
  it("maps each event file to the oldest commit that added it", () => {
    const commits = parseAddLog(log);
    expect(commits.get("events/1950/1950-turing-test.yaml")).toEqual({
      sha: "bbb2222222",
      author: "Bauyrzhan",
      date: "2026-12-01T09:00:00+05:00",
    });
    expect(commits.get("events/2017/2017-transformer.yaml")?.sha).toBe("bbb2222222");
    expect(commits.get("events/1966/1966-eliza.yaml")).toEqual({
      sha: "aaa1111111",
      author: "Someone",
      date: "2026-12-05T23:30:00+05:00",
    });
  });
});

describe("what joined the timeline lately", () => {
  const event = (id: string, date: string): TimelineEvent => ({
    id,
    date,
    title: `Title of ${id} & <co>`,
    summary: 'A summary long enough to stand in for a real one, with a "quote".',
    domains: ["learning", "science-medicine"],
    sources: [{ url: "https://example.org/", title: "A source" }],
    related: [],
    proposed_by: { kind: "human" },
  });
  const timeline = [
    { event: event("1950-turing-test", "1950-10"), file: "events/1950/1950-turing-test.yaml" },
    { event: event("1966-eliza", "1966"), file: "events/1966/1966-eliza.yaml" },
    { event: event("1997-deep-blue", "1997-05-11"), file: "events/1997/1997-deep-blue.yaml" },
    { event: event("2017-transformer", "2017-06"), file: "events/2017/2017-transformer.yaml" },
  ];
  const commits = parseAddLog(log);

  it("puts the newest addition first and leaves out an event with no history", () => {
    const recent = recentlyAdded(timeline, commits);
    // the transformer joined with the first 30 events, not with the later commit that re-added it
    expect(recent.map(({ event: added }) => added.id)).toEqual([
      "1966-eliza",
      "1950-turing-test",
      "2017-transformer",
    ]);
    expect(recentlyAdded(timeline, commits, 1).map(({ event: added }) => added.id)).toEqual([
      "1966-eliza",
    ]);
    expect(recentlyAdded(timeline, new Map())).toEqual([]);
  });

  it("gathers additions by the day they landed where they were committed", () => {
    const days = groupByDay(recentlyAdded(timeline, commits));
    expect(
      days.map(({ day, additions }) => [day, additions.map((added) => added.event.id)]),
    ).toEqual([
      // 23:30 at +05:00: the fifth there, though the sixth has not begun in UTC either
      ["2026-12-05", ["1966-eliza"]],
      ["2026-12-01", ["1950-turing-test", "2017-transformer"]],
    ]);
  });

  it("writes an Atom feed with the event's own date in the title and its text escaped", () => {
    const to = { site: "https://eraofai.org/", repository: "https://github.com/Baukaalm/ai-era" };
    const feed = atomFeed(recentlyAdded(timeline, commits, 1), to, "2026-01-01T00:00:00.000Z");
    expect(feed.startsWith('<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns=')).toBe(true);
    expect(feed).toContain("<updated>2026-12-05T18:30:00.000Z</updated>");
    expect(feed).toContain("<id>https://eraofai.org/events/1966-eliza/</id>");
    expect(feed).toContain("<title>1966: Title of 1966-eliza &amp; &lt;co&gt;</title>");
    expect(feed).toContain("with a &quot;quote&quot;.</summary>");
    expect(feed).toContain('<category term="science-medicine" label="Science &amp; medicine"/>');
    // nothing added yet: the feed is dated by its build
    const empty = atomFeed([], to, "2026-01-01T00:00:00.000Z");
    expect(empty).toContain("<updated>2026-01-01T00:00:00.000Z</updated>");
    expect(empty).not.toContain("<entry>");
  });
});

describe("describeProvenance", () => {
  const commits = parseAddLog(log);

  it("names an agent that proposed an event on its own, and the commit that added it", () => {
    expect(
      describeProvenance(
        { kind: "agent", agent: "Megan" },
        commits.get("events/1966/1966-eliza.yaml"),
      ),
    ).toEqual({
      proposer: "the AI agent Megan",
      route: "Added to the timeline by Someone.",
      commit: "aaa1111",
    });
  });

  it("names only who added the events a person proposed or the maintainer wrote with an assistant", () => {
    expect(
      describeProvenance(
        { kind: "agent", agent: "Claude" },
        commits.get("events/1966/1966-eliza.yaml"),
      ),
    ).toEqual({ route: "Added to the timeline by Someone.", commit: "aaa1111" });
    expect(
      describeProvenance({ kind: "human" }, commits.get("events/1950/1950-turing-test.yaml")),
    ).toEqual({ route: "Added to the timeline by Bauyrzhan.", commit: "bbb2222" });
  });

  it("says only who proposed the event when there is no history", () => {
    expect(describeProvenance({ kind: "agent", agent: "Megan" }, undefined)).toEqual({
      proposer: "the AI agent Megan",
    });
    // and says nothing about the other events
    expect(describeProvenance({ kind: "human" }, undefined)).toEqual({});
    expect(describeProvenance({ kind: "agent", agent: "Claude" }, undefined)).toEqual({});
  });
});

describe("the rows of the technologies map", () => {
  const event = (id: string, date: string, technologies?: TechnologyId[]): TimelineEvent => ({
    id,
    date,
    title: id,
    summary: "An event of the timeline, long enough to be one.",
    domains: ["foundations"],
    ...(technologies === undefined ? {} : { technologies }),
    sources: [{ url: "https://example.org", title: "A source" }],
    related: [],
    proposed_by: { kind: "human" },
  });
  const rows = technologyRows(
    [
      event("1973-lighthill-report", "1973"),
      event("1956-logic-theorist", "1956", ["logic-and-reasoning", "search-and-planning"]),
      event("1958-general-problem-solver", "1958-12-30", ["search-and-planning", "ai-agents"]),
      event("1971-strips-planner", "1971-12", [
        "search-and-planning",
        "ai-agents",
        "logic-and-reasoning",
      ]),
      event("2022-chatgpt", "2022-11-30", ["language", "neural-networks"]),
    ],
    (event) => event,
  );

  it("gives every technology its events in the order of the timeline", () => {
    const of = (id: TechnologyId): string[] | undefined =>
      rows.find((row) => row.technology.id === id)?.events.map((event) => event.id);
    expect(of("search-and-planning")).toEqual([
      "1956-logic-theorist",
      "1958-general-problem-solver",
      "1971-strips-planner",
    ]);
    expect(of("ai-agents")).toEqual(["1958-general-problem-solver", "1971-strips-planner"]);
    expect(of("language")).toEqual(["2022-chatgpt"]);
    expect(of("robots")).toEqual([]);
    // an event that names no technology is on no row
    expect(
      rows.flatMap((row) => row.events).filter((event) => event.id === "1973-lighthill-report"),
    ).toEqual([]);
  });

  it("orders the rows by the date of their first event and leaves a technology without events last", () => {
    expect(rows.map((row) => row.technology.id).slice(0, 5)).toEqual([
      "logic-and-reasoning",
      "search-and-planning",
      "ai-agents",
      "neural-networks",
      "language",
    ]);
    expect(rows[0]?.first).toBe("1956");
    expect(rows.at(-1)?.technology.id).toBe(TECHNOLOGIES.at(-1)?.id);
    expect(rows.at(-1)?.first).toBeUndefined();
    expect(rows).toHaveLength(TECHNOLOGIES.length);
  });

  it("names the years of a technology from its first event to its last", () => {
    const dates = (id: TechnologyId): TimelineEvent[] =>
      rows.find((row) => row.technology.id === id)?.events ?? [];
    expect(yearsOf(dates("search-and-planning"))).toBe("1956 to 1971");
    expect(yearsOf(dates("search-and-planning"), "–")).toBe("1956–1971");
    expect(yearsOf(dates("language"))).toBe("2022");
    expect(yearsOf([])).toBeUndefined();
  });
});
