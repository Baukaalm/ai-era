import type { FeedEvent } from "@ai-era/schema";
import { describe, expect, it } from "vitest";

import { LINEAGE_SIDE_MAX, traceLineage, type Lineage, type LineageSide } from "./lineage.ts";

function event(id: string, date: string, related: string[] = []): FeedEvent {
  return {
    id,
    date,
    title: id,
    summary: "",
    domains: ["language"],
    sources: [{ url: `https://example.org/${id}`, title: `Source of ${id}` }],
    related,
    proposed_by: { kind: "human" },
    url: `https://example.org/events/${id}/`,
  };
}

// 1986-backprop ─ 1997-lstm ─┐
//                 2014-seq2seq ─ 2017-transformer ─ 2018-bert
//                                        └───────── 2018-gpt-1 ─ 2022-chatgpt
// 2012-alexnet ─ 2020-vit ─ (2017-transformer)
const events = [
  event("1986-backprop", "1986-10"),
  event("1997-lstm", "1997-11-15", ["1986-backprop"]),
  event("2012-alexnet", "2012-09-30"),
  // a link written in the older event reads the same as one written in the newer
  event("2014-seq2seq", "2014-09-10", ["1997-lstm", "2017-transformer"]),
  event("2017-transformer", "2017-06-12", ["1997-lstm"]),
  event("2018-bert", "2018-10-11", ["2017-transformer"]),
  event("2018-gpt-1", "2018-06-11", ["2017-transformer"]),
  event("2020-vit", "2020-10-22", ["2017-transformer", "2012-alexnet"]),
  event("2022-chatgpt", "2022-11-30", ["2018-gpt-1"]),
];

/** The lineage of an event that is known to be among `events`. */
function trace(id: string, depth?: number, among: FeedEvent[] = events): Lineage {
  const lineage = traceLineage(among, id, depth);
  if (lineage === undefined) throw new Error(`no event ${id}`);
  return lineage;
}

const shape = (side: LineageSide) =>
  side.steps.map((step) => `${step.event.id} ${String(step.distance)} via ${step.via}`);

describe("traceLineage", () => {
  it("splits the linked events into those before and those after, oldest first", () => {
    const lineage = trace("2017-transformer");
    expect(lineage.event.id).toBe("2017-transformer");
    expect(lineage.depth).toBe(1);
    expect(shape(lineage.before)).toEqual([
      "1997-lstm 1 via 2017-transformer",
      "2014-seq2seq 1 via 2017-transformer",
    ]);
    expect(shape(lineage.after)).toEqual([
      "2018-gpt-1 1 via 2017-transformer",
      "2018-bert 1 via 2017-transformer",
      "2020-vit 1 via 2017-transformer",
    ]);
    expect(lineage.before.total).toBe(2);
    expect(lineage.after.total).toBe(3);
  });

  it("follows the links further with depth, naming the event each one was reached through", () => {
    const lineage = trace("2017-transformer", 2);
    expect(shape(lineage.before)).toEqual([
      "1986-backprop 2 via 1997-lstm",
      "1997-lstm 1 via 2017-transformer",
      "2014-seq2seq 1 via 2017-transformer",
    ]);
    expect(shape(lineage.after)).toEqual([
      "2018-gpt-1 1 via 2017-transformer",
      "2018-bert 1 via 2017-transformer",
      "2020-vit 1 via 2017-transformer",
      "2022-chatgpt 2 via 2018-gpt-1",
    ]);
  });

  it("never turns round: a walk forward does not come back to an earlier event", () => {
    // 2020-vit also stands on 2012-alexnet, which is no part of what followed the transformer
    const ids = trace("2017-transformer", 3).after.steps.map((step) => step.event.id);
    expect(ids).not.toContain("2012-alexnet");
    // and from the other end the transformer is behind ChatGPT, three links away
    expect(shape(trace("2022-chatgpt", 3).before)).toEqual([
      "1997-lstm 3 via 2017-transformer",
      "2014-seq2seq 3 via 2017-transformer",
      "2017-transformer 2 via 2018-gpt-1",
      "2018-gpt-1 1 via 2022-chatgpt",
    ]);
  });

  it("keeps the depth between 1 and 3 and answers nothing for an unknown id", () => {
    expect(traceLineage(events, "2022-chatgpt", 0)?.depth).toBe(1);
    expect(traceLineage(events, "2022-chatgpt", 9)?.depth).toBe(3);
    expect(traceLineage(events, "1900-nothing")).toBeUndefined();
    const alone = traceLineage([event("1950-alone", "1950")], "1950-alone");
    expect(alone?.before).toEqual({ total: 0, steps: [] });
    expect(alone?.after).toEqual({ total: 0, steps: [] });
  });

  it("keeps the nearest events when a side is longer than the limit, and says how many there were", () => {
    const many = Array.from({ length: LINEAGE_SIDE_MAX + 5 }, (_, index) =>
      event(`${String(2000 + index)}-child`, String(2000 + index), ["1990-root"]),
    );
    const far = event("2090-grandchild", "2090", ["2000-child"]);
    const lineage = trace("1990-root", 2, [event("1990-root", "1990"), ...many, far]);
    expect(lineage.after.total).toBe(LINEAGE_SIDE_MAX + 6);
    expect(lineage.after.steps).toHaveLength(LINEAGE_SIDE_MAX);
    const ids = lineage.after.steps.map((step) => step.event.id);
    expect(ids[0]).toBe("2000-child");
    expect(ids).not.toContain("2090-grandchild");
    expect(lineage.after.steps.every((step) => step.distance === 1)).toBe(true);
  });
});
