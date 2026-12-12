import type { TimelineEvent } from "@ai-era/schema";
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
import {
  describeProvenance,
  fetchMergedPullRequests,
  parseAddLog,
  type MergedPullRequest,
} from "../src/lib/provenance.ts";
import { atomFeed, groupByDay, recentlyAdded } from "../src/lib/recent.ts";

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
      pullRequest: 7,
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
  const pullRequests = new Map<number, MergedPullRequest>([
    [7, { number: 7, author: "some-agent-runner", mergedBy: "Baukaalm" }],
  ]);
  const commits = parseAddLog(log);

  it("names the agent, the pull request and the person who merged it", () => {
    expect(
      describeProvenance(
        { kind: "agent", agent: "Claude" },
        commits.get("events/1966/1966-eliza.yaml"),
        pullRequests,
      ),
    ).toEqual({
      proposer: "the AI agent Claude",
      route: "Pull request #7 by @some-agent-runner, reviewed and merged by @Baukaalm.",
      pullRequest: 7,
      commit: "aaa1111",
    });
  });

  it("falls back to the commit author for an event committed directly", () => {
    expect(
      describeProvenance(
        { kind: "human" },
        commits.get("events/1950/1950-turing-test.yaml"),
        pullRequests,
      ),
    ).toEqual({
      proposer: "a person",
      route: "Added to the timeline by Bauyrzhan in commit bbb2222.",
      commit: "bbb2222",
    });
  });

  it("still names the pull request when GitHub could not be asked who merged it", () => {
    const provenance = describeProvenance(
      { kind: "human" },
      commits.get("events/1966/1966-eliza.yaml"),
      new Map(),
    );
    expect(provenance.route).toBe("Pull request #7 by Someone, merged after review.");
    expect(provenance.pullRequest).toBe(7);
  });

  it("says only who proposed the event when there is no history", () => {
    expect(describeProvenance({ kind: "human" }, undefined, pullRequests)).toEqual({
      proposer: "a person",
    });
  });
});

describe("fetchMergedPullRequests", () => {
  it("does not call GitHub without a token", async () => {
    let called = false;
    const fakeFetch = (() => {
      called = true;
      return Promise.resolve(new Response("{}"));
    }) as typeof fetch;
    expect(await fetchMergedPullRequests("Baukaalm/ai-era", undefined, fakeFetch)).toEqual(
      new Map(),
    );
    expect(called).toBe(false);
  });

  it("reads every page of merged pull requests", async () => {
    const pages = [
      {
        pageInfo: { hasNextPage: true, endCursor: "c1" },
        nodes: [{ number: 1, author: { login: "ann" }, mergedBy: { login: "Baukaalm" } }],
      },
      {
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [
          { number: 2, author: { login: "bot" }, mergedBy: { login: "Baukaalm" } },
          { number: 3, author: null, mergedBy: { login: "Baukaalm" } },
        ],
      },
    ];
    const cursors: unknown[] = [];
    const fakeFetch = ((_url: string, init: RequestInit) => {
      const { variables } = JSON.parse(String(init.body)) as { variables: { after: unknown } };
      cursors.push(variables.after);
      const page = pages[cursors.length - 1];
      return Promise.resolve(
        new Response(JSON.stringify({ data: { repository: { pullRequests: page } } })),
      );
    }) as typeof fetch;
    const merged = await fetchMergedPullRequests("Baukaalm/ai-era", "token", fakeFetch);
    expect(cursors).toEqual([null, "c1"]);
    expect([...merged.values()]).toEqual([
      { number: 1, author: "ann", mergedBy: "Baukaalm" },
      { number: 2, author: "bot", mergedBy: "Baukaalm" },
    ]);
  });

  it("returns nothing, and does not throw, when GitHub is unreachable", async () => {
    const fakeFetch = (() => Promise.reject(new Error("offline"))) as typeof fetch;
    expect(await fetchMergedPullRequests("Baukaalm/ai-era", "token", fakeFetch)).toEqual(new Map());
  });
});
