// The contract of events.json: the site writes it, the MCP server and any other program read it.
import * as z from "zod";

import type { TimelineEvent } from "./event.ts";

/** Bump when a field is removed or changes meaning; adding a field keeps the version. */
export const FEED_SCHEMA_VERSION = 1;
export const FEED_LICENSE = "CC BY 4.0";

export type PublishedEvent = TimelineEvent & {
  /** Address of the event page on the site. */
  url: string;
};

export interface EventsFile {
  schema_version: number;
  generated_at: string;
  license: string;
  count: number;
  events: PublishedEvent[];
}

/** `siteBase` is the address of the timeline's front page, with or without the final slash. */
export function buildEventsFile(
  events: readonly TimelineEvent[],
  siteBase: string,
  generatedAt: Date = new Date(),
): EventsFile {
  const base = siteBase.endsWith("/") ? siteBase : `${siteBase}/`;
  return {
    schema_version: FEED_SCHEMA_VERSION,
    generated_at: generatedAt.toISOString(),
    license: FEED_LICENSE,
    count: events.length,
    events: events.map((event) => ({ ...event, url: `${base}events/${event.id}/` })),
  };
}

// Readers stay loose on purpose: a file written by a newer site may carry fields an older
// reader has never heard of, and that must not stop it from reading the ones it knows.
const feedEventSchema = z.looseObject({
  id: z.string(),
  date: z.string(),
  title: z.string(),
  summary: z.string(),
  domains: z.array(z.string()),
  technologies: z.array(z.string()).optional(),
  sources: z.array(
    z.looseObject({
      url: z.string(),
      title: z.string(),
      archive_url: z.string().optional(),
      primary: z.literal(true).optional(),
    }),
  ),
  related: z.array(z.string()).default([]),
  related_why: z.record(z.string(), z.string()).optional(),
  proposed_by: z.looseObject({ kind: z.string(), agent: z.string().optional() }),
  url: z.string(),
});

const eventsFileSchema = z.looseObject({
  schema_version: z.number(),
  generated_at: z.string(),
  events: z.array(feedEventSchema),
});

export type FeedEvent = z.infer<typeof feedEventSchema>;

export type ParsedEventsFile =
  { ok: true; generatedAt: string; events: FeedEvent[] } | { ok: false; message: string };

/** Reads the parsed JSON of an events.json and says in one sentence why it cannot be used. */
export function parseEventsFile(input: unknown): ParsedEventsFile {
  const result = eventsFileSchema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where =
      issue === undefined || issue.path.length === 0 ? "" : ` at ${issue.path.join(".")}`;
    return { ok: false, message: `it is not an AI Era events file${where}` };
  }
  if (result.data.schema_version !== FEED_SCHEMA_VERSION) {
    return {
      ok: false,
      message: `it has schema_version ${String(result.data.schema_version)}, this reader understands ${String(FEED_SCHEMA_VERSION)}: update the reader`,
    };
  }
  return { ok: true, generatedAt: result.data.generated_at, events: result.data.events };
}
