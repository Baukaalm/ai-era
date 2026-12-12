// Where the server gets the timeline: one read of events.json per session, kept in memory.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { parseEventsFile, type FeedEvent } from "@ai-era/schema";

/** The published timeline. `AI_ERA_EVENTS_URL` points the server at another copy. */
export const DEFAULT_EVENTS_URL = "https://baukaalm.github.io/ai-era/events.json";

const LOAD_TIMEOUT_MS = 15_000;

export interface Timeline {
  /** Where the events were read from. */
  source: string;
  /** When the site built the file. */
  generatedAt: string;
  events: FeedEvent[];
}

/** The timeline could not be read. The message is written for the agent that asked. */
export class TimelineUnavailableError extends Error {
  override name = "TimelineUnavailableError";
}

export interface EventStore {
  readonly source: string;
  load(): Promise<Timeline>;
}

export interface EventStoreOptions {
  /** An http(s) address, a `file:` URL or a path on disk. */
  source?: string | undefined;
  fetch?: typeof globalThis.fetch;
}

function reason(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === "TimeoutError") return "the request timed out";
    const cause = error.cause instanceof Error ? `: ${error.cause.message}` : "";
    return `${error.message}${cause}`;
  }
  return String(error);
}

async function readSource(source: string, fetchImpl: typeof globalThis.fetch): Promise<unknown> {
  if (/^https?:\/\//i.test(source)) {
    const response = await fetchImpl(source, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`the server answered HTTP ${String(response.status)}`);
    return response.json();
  }
  const file = source.startsWith("file:") ? fileURLToPath(source) : source;
  return JSON.parse(await readFile(file, "utf8"));
}

export function createEventStore(options: EventStoreOptions = {}): EventStore {
  const source = options.source?.trim() || DEFAULT_EVENTS_URL;
  const fetchImpl = options.fetch ?? globalThis.fetch;
  let loaded: Promise<Timeline> | undefined;

  async function read(): Promise<Timeline> {
    let raw: unknown;
    try {
      raw = await readSource(source, fetchImpl);
    } catch (error) {
      throw new TimelineUnavailableError(
        `Could not read the timeline from ${source}: ${reason(error)}. Check the network and try again, or set AI_ERA_EVENTS_URL to a reachable copy of events.json.`,
      );
    }
    const parsed = parseEventsFile(raw);
    if (!parsed.ok) {
      throw new TimelineUnavailableError(`Could not use ${source}: ${parsed.message}.`);
    }
    return { source, generatedAt: parsed.generatedAt, events: parsed.events };
  }

  return {
    source,
    load() {
      // a failed read is forgotten, so the next call tries again
      loaded ??= read().catch((error: unknown) => {
        loaded = undefined;
        throw error;
      });
      return loaded;
    },
  };
}
