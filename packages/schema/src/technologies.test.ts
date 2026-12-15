import { describe, expect, it } from "vitest";

import { TECHNOLOGIES, TECHNOLOGY_IDS, isTechnologyId } from "./index.ts";

describe("technologies", () => {
  it("uses unique kebab-case ids", () => {
    expect(new Set(TECHNOLOGY_IDS).size).toBe(TECHNOLOGY_IDS.length);
    for (const id of TECHNOLOGY_IDS) {
      expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/);
    }
  });

  it("gives every technology a label and a one-sentence description", () => {
    for (const technology of TECHNOLOGIES) {
      expect(technology.label).not.toBe("");
      expect(technology.description).toMatch(/\.$/);
    }
  });

  it("recognises a technology id and rejects anything else", () => {
    expect(isTechnologyId("neural-networks")).toBe(true);
    expect(isTechnologyId("Neural networks")).toBe(false);
    expect(isTechnologyId("")).toBe(false);
  });
});
