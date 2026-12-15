// The timeline must stay wide: the brief (criterion 1) sets a floor for its size and spread.
// A pull request that removes events below the floor fails here.
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { DOMAINS, eventYear, TECHNOLOGIES } from "../packages/schema/src/index.ts";
import { loadEvents } from "../packages/schema/src/node.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { events: loaded, problems } = await loadEvents(root);
const events = loaded.map(({ event }) => event);
const years = events.map(eventYear);

describe("coverage of the timeline (brief, criterion 1)", () => {
  it("loads every event file without problems", () => {
    expect(problems).toEqual([]);
  });

  it("holds at least 150 events", () => {
    expect(events.length).toBeGreaterThanOrEqual(150);
  });

  it("has at least 15 events before 1900", () => {
    expect(years.filter((year) => year < 1900).length).toBeGreaterThanOrEqual(15);
  });

  it("has an event in every decade from the 1940s to the newest event", () => {
    // not "to the current decade": the first days of a new decade must not fail every build
    const lastDecade = Math.floor(Math.max(...years) / 10) * 10;
    expect(lastDecade).toBeGreaterThanOrEqual(2020);
    const empty: number[] = [];
    for (let decade = 1940; decade <= lastDecade; decade += 10) {
      if (!years.some((year) => year >= decade && year < decade + 10)) empty.push(decade);
    }
    expect(empty).toEqual([]);
  });

  it("has at least 5 events in every domain", () => {
    const thin = DOMAINS.map((domain) => ({
      domain: domain.id,
      events: events.filter((event) => event.domains.includes(domain.id)).length,
    })).filter((entry) => entry.events < 5);
    expect(thin).toEqual([]);
  });

  it("has at least 2 events in every technology: a lane of the map is a line, and a line needs two points", () => {
    const thin = TECHNOLOGIES.map((technology) => ({
      technology: technology.id,
      events: events.filter((event) => event.technologies?.includes(technology.id)).length,
    })).filter((entry) => entry.events < 2);
    expect(thin).toEqual([]);
  });
});
