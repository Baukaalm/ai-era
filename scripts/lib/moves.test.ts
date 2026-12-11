import { describe, expect, it } from "vitest";

import { findMovedEvents } from "./moves.ts";

describe("findMovedEvents", () => {
  it("reports deleted and renamed event files and nothing else", () => {
    const output = [
      "A\tevents/2024/2024-new-event.yaml",
      "M\tevents/1950/1950-turing-test.yaml",
      "D\tevents/1956/1956-dartmouth-workshop.yaml",
      "R087\tevents/1843/1843-lovelace.yaml\tevents/1843/1843-lovelace-notes.yaml",
      "D\tdocs/old.md",
      "R100\tREADME.md\tREADME.txt",
      "",
    ].join("\n");
    expect(findMovedEvents(output)).toEqual([
      { kind: "deleted", file: "events/1956/1956-dartmouth-workshop.yaml" },
      {
        kind: "renamed",
        file: "events/1843/1843-lovelace.yaml",
        to: "events/1843/1843-lovelace-notes.yaml",
      },
    ]);
  });

  it("is quiet when a change only adds and edits", () => {
    expect(findMovedEvents("A\tevents/2024/2024-a.yaml\nM\tevents/1950/1950-b.yaml\n")).toEqual([]);
  });
});
