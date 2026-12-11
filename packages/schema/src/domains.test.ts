import { describe, expect, it } from "vitest";

import { DOMAINS, DOMAIN_IDS, isDomainId } from "./index.ts";

describe("domains", () => {
  it("lists the ten domains of the brief", () => {
    expect(DOMAIN_IDS).toEqual([
      "foundations",
      "hardware",
      "learning",
      "language",
      "vision",
      "robotics",
      "science-medicine",
      "arts-media",
      "economy-work",
      "policy-safety",
    ]);
  });

  it("uses unique kebab-case ids", () => {
    expect(new Set(DOMAIN_IDS).size).toBe(DOMAIN_IDS.length);
    for (const id of DOMAIN_IDS) {
      expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/);
    }
  });

  it("gives every domain a label and a one-sentence description", () => {
    for (const domain of DOMAINS) {
      expect(domain.label).not.toBe("");
      expect(domain.description).toMatch(/\.$/);
    }
  });

  it("recognises a domain id and rejects anything else", () => {
    expect(isDomainId("vision")).toBe(true);
    expect(isDomainId("Vision")).toBe(false);
    expect(isDomainId("")).toBe(false);
  });
});
