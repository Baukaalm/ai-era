import type { FeedEvent } from "@ai-era/schema";

export const LINEAGE_DEPTH_DEFAULT = 1;
export const LINEAGE_DEPTH_MAX = 3;
/** How many events one side of a lineage carries at most: the nearest ones are kept. */
export const LINEAGE_SIDE_MAX = 25;

export interface LineageStep {
  event: FeedEvent;
  /** How many links lie between this event and the one asked about. */
  distance: number;
  /** The id of the event one step nearer, through which this one was reached. */
  via: string;
}

export interface LineageSide {
  /** How many events the walk reached, before the limit. */
  total: number;
  /** Oldest first. */
  steps: LineageStep[];
}

export interface Lineage {
  event: FeedEvent;
  depth: number;
  before: LineageSide;
  after: LineageSide;
}

/** The order of the timeline: by date, then by id. */
function inOrder(a: FeedEvent, b: FeedEvent): number {
  return a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
}

/**
 * Walks the links from `start` in one direction of time. A step from an event goes only to the
 * events linked to it that lie on the far side of it, so a walk back never turns forward: what
 * comes out is what stands behind the event, not everything that shares an ancestor with it.
 */
function walk(
  start: FeedEvent,
  linked: ReadonlyMap<string, readonly FeedEvent[]>,
  depth: number,
  direction: -1 | 1,
): LineageSide {
  const reached = new Map<string, LineageStep>();
  let front = [start];
  for (let distance = 1; distance <= depth && front.length > 0; distance += 1) {
    const next: FeedEvent[] = [];
    for (const from of front) {
      for (const other of linked.get(from.id) ?? []) {
        if (Math.sign(inOrder(other, from)) !== direction || reached.has(other.id)) continue;
        reached.set(other.id, { event: other, distance, via: from.id });
        next.push(other);
      }
    }
    front = next;
  }
  const nearest = [...reached.values()]
    // the nearest first, and of two equally near the one closer in time
    .sort((a, b) => a.distance - b.distance || direction * inOrder(a.event, b.event))
    .slice(0, LINEAGE_SIDE_MAX);
  return {
    total: reached.size,
    steps: nearest.sort((a, b) => inOrder(a.event, b.event)),
  };
}

/**
 * The events that stand behind an event and the ones that follow from it, by the links between
 * events. A link written in one event reads both ways. `undefined` when no event has the id.
 */
export function traceLineage(
  events: readonly FeedEvent[],
  id: string,
  depth: number = LINEAGE_DEPTH_DEFAULT,
): Lineage | undefined {
  const start = events.find((event) => event.id === id);
  if (start === undefined) return undefined;
  const steps = Math.min(Math.max(Math.trunc(depth), 1), LINEAGE_DEPTH_MAX);
  const byId = new Map(events.map((event) => [event.id, event]));
  const linked = new Map<string, FeedEvent[]>();
  const link = (from: FeedEvent, to: FeedEvent): void => {
    const list = linked.get(from.id) ?? [];
    if (!list.includes(to)) list.push(to);
    linked.set(from.id, list);
  };
  for (const event of events) {
    for (const otherId of event.related) {
      const other = byId.get(otherId);
      if (other === undefined || other === event) continue;
      link(event, other);
      link(other, event);
    }
  }
  return {
    event: start,
    depth: steps,
    before: walk(start, linked, steps, -1),
    after: walk(start, linked, steps, 1),
  };
}
