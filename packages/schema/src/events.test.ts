import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { eventFilePath, hasPrimarySource, parseEventYaml, serializeEvent } from "./index.ts";
import { formatProblem, loadEvents, type FileProblem } from "./node.ts";

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "test-fixtures");
const load = (name: string) => loadEvents(path.join(fixtures, name));

function problemsOf(problems: FileProblem[], fileEnding: string): FileProblem[] {
  return problems.filter((problem) => problem.file.endsWith(fileEnding));
}

describe("loadEvents on valid events", () => {
  it("returns them oldest first with no problems", async () => {
    const { events, problems } = await load("valid");
    expect(problems).toEqual([]);
    expect(events.map(({ event }) => event.id)).toEqual([
      "1950-turing-test",
      "1956-dartmouth-workshop",
    ]);
    expect(events[0]?.file).toBe("events/1950/1950-turing-test.yaml");
  });
});

describe("an event without a source", () => {
  it("is rejected with the file and the field named", async () => {
    const { events, problems } = await load("no-source");
    expect(events).toEqual([]);
    expect(problemsOf(problems, "1950-missing-sources.yaml")).toEqual([
      {
        file: "events/1950/1950-missing-sources.yaml",
        field: "sources",
        message: "must list at least one source",
      },
    ]);
    expect(problemsOf(problems, "1950-empty-sources.yaml")).toEqual([
      {
        file: "events/1950/1950-empty-sources.yaml",
        field: "sources",
        message: "must list at least one source",
      },
    ]);
  });
});

describe("an event with a wrong date", () => {
  it.each([
    ["1843-impossible.yaml", "must be a real calendar date"],
    ["1843-unquoted.yaml", 'must be a quoted string: "YYYY", "YYYY-MM" or "YYYY-MM-DD"'],
    ["2999-future.yaml", "must not be in the future"],
    ["1650-too-early.yaml", "must not be earlier than 1700"],
    ["1950-words.yaml", 'must look like "YYYY", "YYYY-MM" or "YYYY-MM-DD"'],
  ])("%s is rejected on the field date", async (fileEnding, message) => {
    const { events, problems } = await load("bad-date");
    expect(events).toEqual([]);
    const found = problemsOf(problems, fileEnding);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ field: "date", message });
    expect(found[0]?.file).toMatch(/^events\/\d{4}\//);
  });
});

describe("two events with the same id", () => {
  it("are both rejected, each naming the other file", async () => {
    const { events, problems } = await load("duplicate-id");
    expect(events).toEqual([]);
    expect(problemsOf(problems, "1950-turing-test.yaml")).toEqual([
      {
        file: "events/1950/1950-turing-test.yaml",
        field: "id",
        message: '"1950-turing-test" is already used by events/1950/1950-imitation-game.yaml',
      },
    ]);
    const other = problemsOf(problems, "1950-imitation-game.yaml");
    expect(other.map((problem) => problem.field)).toEqual(["id", "id"]);
    expect(other.map((problem) => problem.message)).toEqual([
      'must match the file path: an event with id "1950-turing-test" belongs in events/1950/1950-turing-test.yaml',
      '"1950-turing-test" is already used by events/1950/1950-turing-test.yaml',
    ]);
  });
});

describe("other broken events", () => {
  it.each([
    ["1951/1950-wrong-folder.yaml", "id", /belongs in events\/1950\/1950-wrong-folder\.yaml/],
    ["1950-unknown-related.yaml", "related.0", /no event with id "1900-nothing-here" exists/],
    ["1950-html-summary.yaml", "summary", /plain text without HTML tags/],
    ["1950-script-url.yaml", "sources.0.url", /must be an http\(s\) URL/],
    ["1950-unknown-domain.yaml", "domains.0", /Invalid option/],
    ["1950-unknown-domain.yaml", "(event)", /Unrecognized key: "mood"/],
    ["1950-year-mismatch.yaml", "id", /must start with the year of the date/],
    ["1950-broken-yaml.yaml", "(yaml)", /^Missing closing "quote at line 3, column 1:$/],
    ["1950-wrong-extension.yml", "(file)", /must end with \.yaml/],
  ])("%s is rejected on %s", async (fileEnding, field, message) => {
    const { events, problems } = await load("misc");
    expect(events).toEqual([]);
    const found = problemsOf(problems, fileEnding).filter((problem) => problem.field === field);
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toMatch(message);
  });
});

describe("hidden files in events/", () => {
  it("rejects a hidden event file and ignores other dotfiles", async () => {
    const { events, problems } = await load("hidden");
    expect(events).toEqual([]);
    expect(problems).toEqual([
      {
        file: "events/1950/.1950-hidden.yaml",
        field: "(file)",
        message: "event files must not be hidden",
      },
    ]);
  });
});

describe("an event with six sources", () => {
  it("is told about the limit, not about a missing source", async () => {
    const { parseEvent } = await import("./index.ts");
    const source = { url: "https://example.org/a", title: "A" };
    const result = parseEvent({
      id: "1950-many-sources",
      date: "1950",
      title: "An event with too many sources",
      summary: "Six sources are one more than an event may carry, and the message must say so.",
      domains: ["foundations"],
      sources: Array.from({ length: 6 }, () => source),
      proposed_by: { kind: "human" },
    });
    expect(result).toEqual({
      ok: false,
      problems: [{ field: "sources", message: "must list at most 5 sources" }],
    });
  });
});

describe("formatProblem", () => {
  it("puts the file and the field in front of the message", () => {
    expect(
      formatProblem({ file: "events/1950/1950-x.yaml", field: "sources", message: "is empty" }),
    ).toBe("events/1950/1950-x.yaml: sources: is empty");
  });
});

describe("serializeEvent", () => {
  it("writes a file that parses back to the same event", async () => {
    const { events } = await load("valid");
    for (const { event } of events) {
      const text = serializeEvent(event);
      expect(parseEventYaml(text)).toEqual({ ok: true, event });
    }
  });

  it("keeps the date quoted and the keys in canonical order", async () => {
    const { events } = await load("valid");
    const text = serializeEvent(events[1]?.event ?? expect.fail("fixture is missing"));
    expect(text).toContain('date: "1956"');
    const first = events[0]?.event ?? expect.fail("fixture is missing");
    expect(serializeEvent({ ...first, date: "1950-10-01" })).toContain('date: "1950-10-01"');
    expect([...text.matchAll(/^([a-z_]+):/gm)].map((match) => match[1])).toEqual([
      "id",
      "date",
      "title",
      "summary",
      "domains",
      "sources",
      "related",
      "proposed_by",
    ]);
  });
});

describe("eventFilePath", () => {
  it("places an event in the folder of its year", () => {
    expect(eventFilePath("1843-lovelace-notes")).toBe("events/1843/1843-lovelace-notes.yaml");
  });
});

describe("the reason of a link", () => {
  const event = (extra: string): string =>
    [
      "id: 1956-dartmouth-workshop",
      'date: "1956"',
      "title: The Dartmouth workshop names the field",
      "summary: Ten researchers spend a summer at Dartmouth College and give the field its name.",
      "domains:",
      "  - foundations",
      "sources:",
      "  - url: https://example.org/dartmouth",
      "    title: A proposal",
      extra,
      "proposed_by:",
      "  kind: human",
      "",
    ].join("\n");

  it("is kept beside the link it explains and written back in the order of the links", () => {
    const parsed = parseEventYaml(
      event(
        [
          "related:",
          "  - 1950-turing-test",
          "  - 1943-neuron-model",
          "related_why:",
          "  1943-neuron-model: The proposal lists neuron nets among its topics.",
          "  1950-turing-test: The workshop takes up the question Turing asked.",
        ].join("\n"),
      ),
    );
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems));
    expect(parsed.event.related_why).toEqual({
      "1943-neuron-model": "The proposal lists neuron nets among its topics.",
      "1950-turing-test": "The workshop takes up the question Turing asked.",
    });
    const text = serializeEvent(parsed.event);
    expect(text.indexOf("  1950-turing-test: The workshop")).toBeGreaterThan(0);
    expect(text.indexOf("  1950-turing-test: The workshop")).toBeLessThan(
      text.indexOf("  1943-neuron-model: The proposal"),
    );
    expect(text.indexOf("related_why:")).toBeLessThan(text.indexOf("proposed_by:"));
    expect(serializeEvent(parsed.event)).toBe(text);
  });

  it("is left out of a file that gives none", () => {
    const parsed = parseEventYaml(event("related:\n  - 1950-turing-test"));
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems));
    expect(parsed.event.related_why).toBeUndefined();
    expect(serializeEvent(parsed.event)).not.toContain("related_why");
  });

  it("is rejected for an event that is not among the links, and when it is not one plain line", () => {
    const stray = parseEventYaml(
      event("related:\n  - 1950-turing-test\nrelated_why:\n  1943-neuron-model: Not linked."),
    );
    expect(stray).toEqual({
      ok: false,
      problems: [
        {
          field: "related_why",
          message: "must only explain links to events listed in related",
        },
      ],
    });
    const long = parseEventYaml(
      event(`related:\n  - 1950-turing-test\nrelated_why:\n  1950-turing-test: ${"a".repeat(161)}`),
    );
    expect(long.ok).toBe(false);
    if (!long.ok) expect(long.problems[0]?.field).toBe("related_why.1950-turing-test");
  });
});

describe("a primary source", () => {
  const event = (source: string): string =>
    [
      "id: 1956-dartmouth-workshop",
      'date: "1956"',
      "title: The Dartmouth workshop names the field",
      "summary: Ten researchers spend a summer at Dartmouth College and give the field its name.",
      "domains:",
      "  - foundations",
      "sources:",
      "  - url: https://example.org/dartmouth",
      "    title: A proposal",
      source,
      "proposed_by:",
      "  kind: human",
      "",
    ].join("\n");

  it("is marked with primary: true, and nothing else is taken for the mark", () => {
    const marked = parseEventYaml(event("    primary: true"));
    if (!marked.ok) throw new Error(JSON.stringify(marked.problems));
    expect(hasPrimarySource(marked.event)).toBe(true);
    const unmarked = parseEventYaml(event(""));
    if (!unmarked.ok) throw new Error(JSON.stringify(unmarked.problems));
    expect(hasPrimarySource(unmarked.event)).toBe(false);
    const refused = parseEventYaml(event("    primary: false"));
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.problems[0]?.field).toBe("sources.0.primary");
  });

  it("is written back last in its source, and only a source that has it", () => {
    const marked = parseEventYaml(event("    primary: true"));
    if (!marked.ok) throw new Error(JSON.stringify(marked.problems));
    expect(serializeEvent(marked.event)).toContain("    title: A proposal\n    primary: true\n");
    const unmarked = parseEventYaml(event(""));
    if (!unmarked.ok) throw new Error(JSON.stringify(unmarked.problems));
    expect(serializeEvent(unmarked.event)).not.toContain("primary");
  });
});

describe("the technologies of an event", () => {
  const event = (extra: string): string =>
    [
      "id: 1956-logic-theorist",
      'date: "1956"',
      "title: The Logic Theorist proves theorems",
      "summary: A program proves theorems from Principia Mathematica with rules of thumb.",
      "domains:",
      "  - foundations",
      extra,
      "sources:",
      "  - url: https://example.org/logic-theorist",
      "    title: The paper",
      "proposed_by:",
      "  kind: human",
      "",
    ].join("\n");

  it("are optional: an event that belongs to none is valid, and its file does not mention them", () => {
    const parsed = parseEventYaml(event(""));
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems));
    expect(parsed.event.technologies).toBeUndefined();
    expect(serializeEvent(parsed.event)).not.toContain("technologies");
  });

  it("are read back and written after the domains", () => {
    const parsed = parseEventYaml(
      event("technologies:\n  - logic-and-reasoning\n  - search-and-planning\n"),
    );
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems));
    expect(parsed.event.technologies).toEqual(["logic-and-reasoning", "search-and-planning"]);
    const text = serializeEvent(parsed.event);
    expect(text.indexOf("domains:")).toBeLessThan(text.indexOf("technologies:"));
    expect(text.indexOf("technologies:")).toBeLessThan(text.indexOf("sources:"));
  });

  it("are rejected when one is not a technology, when there are four, or when one repeats", () => {
    const unknown = parseEventYaml(event("technologies:\n  - flying-cars\n"));
    expect(unknown.ok).toBe(false);
    if (!unknown.ok)
      expect(unknown.problems.map((problem) => problem.field)).toEqual(["technologies.0"]);

    const four = parseEventYaml(
      event(
        "technologies:\n  - logic-and-reasoning\n  - search-and-planning\n  - language\n  - robots\n",
      ),
    );
    expect(four.ok).toBe(false);
    if (!four.ok) expect(four.problems.map((problem) => problem.field)).toEqual(["technologies"]);

    const repeated = parseEventYaml(event("technologies:\n  - robots\n  - robots\n"));
    expect(repeated).toEqual({
      ok: false,
      problems: [{ field: "technologies", message: "must not repeat a technology" }],
    });
  });

  it("must name at least one technology when the key is there", () => {
    const empty = parseEventYaml(event("technologies: []\n"));
    expect(empty).toEqual({
      ok: false,
      problems: [
        { field: "technologies", message: "must name at least one technology, or be left out" },
      ],
    });
  });
});
