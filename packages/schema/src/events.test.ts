import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { eventFilePath, parseEventYaml, serializeEvent } from "./index.ts";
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
