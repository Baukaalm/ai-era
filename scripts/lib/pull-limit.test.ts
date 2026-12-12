import { describe, expect, it } from "vitest";

import { closingComment, pullsOverLimit, type OpenPull } from "./pull-limit.ts";

const pull = (number: number, author: string, extra: Partial<OpenPull> = {}): OpenPull => ({
  number,
  author,
  association: "CONTRIBUTOR",
  isBot: false,
  createdAt: `2026-12-${String(number).padStart(2, "0")}T00:00:00Z`,
  ...extra,
});

describe("the limit of open pull requests per contributor", () => {
  it("leaves three open pull requests of one author alone", () => {
    expect(pullsOverLimit([pull(1, "ada"), pull(2, "ada"), pull(3, "ada")])).toEqual([]);
  });

  it("closes the fourth and keeps the three oldest", () => {
    const pulls = [pull(4, "ada"), pull(2, "ada"), pull(1, "ada"), pull(3, "ada"), pull(5, "bob")];
    expect(pullsOverLimit(pulls).map(({ number }) => number)).toEqual([4]);
  });

  it("goes by the time a pull request was opened, not by its number", () => {
    const reopened = pull(1, "ada", { createdAt: "2026-12-30T00:00:00Z" });
    const pulls = [reopened, pull(2, "ada"), pull(3, "ada"), pull(4, "ada")];
    expect(pullsOverLimit(pulls).map(({ number }) => number)).toEqual([1]);
  });

  it("counts every author separately", () => {
    const pulls = [1, 2, 3, 4, 5].flatMap((n) => [pull(n, "ada"), pull(n + 10, "bob")]);
    expect(pullsOverLimit(pulls).map(({ number }) => number)).toEqual([4, 5, 14, 15]);
  });

  it("does not hold maintainers and bots to the limit", () => {
    const owner = [1, 2, 3, 4].map((n) => pull(n, "owner", { association: "OWNER" }));
    const bot = [5, 6, 7, 8].map((n) => pull(n, "dependabot[bot]", { isBot: true }));
    expect(pullsOverLimit([...owner, ...bot])).toEqual([]);
    // with nobody trusted the same pull requests are counted
    expect(pullsOverLimit(owner, { trusted: [] }).map(({ number }) => number)).toEqual([4]);
  });

  it("tells the author why and what to do", () => {
    expect(closingComment()).toContain("at most 3 per contributor");
    expect(closingComment()).toContain("Reopen it");
  });
});
