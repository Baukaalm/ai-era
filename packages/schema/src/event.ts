import * as z from "zod";

import { DOMAIN_IDS, type DomainId } from "./domains.ts";
import { TECHNOLOGY_IDS, type TechnologyId } from "./technologies.ts";

/** The timeline starts here: earlier dates are rejected. */
export const FIRST_YEAR = 1700;

/** `<year>-<kebab-case-slug>`: the file name, the URL and the key other events link to. */
export const EVENT_ID_PATTERN = /^\d{4}-[a-z0-9]+(?:-[a-z0-9]+)*$/;

const DATE_PATTERN = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;
const HTML_TAG_PATTERN = /<\/?[a-z][^>]*>/i;

export const TITLE_MAX = 120;
export const SUMMARY_MIN = 40;
export const SUMMARY_MAX = 600;
export const RELATED_WHY_MAX = 160;

function isRealDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = match[2] === undefined ? 1 : Number(match[2]);
  const day = match[3] === undefined ? 1 : Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function isNotInFuture(value: string): boolean {
  const today = new Date().toISOString().slice(0, value.length);
  return value <= today;
}

function hasNoDuplicates(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}

const singleLine = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !/[\r\n]/.test(value), { error: "must be a single line" })
    .refine((value) => !HTML_TAG_PATTERN.test(value), {
      error: "must be plain text without HTML tags",
    });

const httpUrl = z.httpUrl({ error: "must be an http(s) URL" }).max(500);

export const eventDateSchema = z
  .string({ error: 'must be a quoted string: "YYYY", "YYYY-MM" or "YYYY-MM-DD"' })
  .regex(DATE_PATTERN, {
    error: 'must look like "YYYY", "YYYY-MM" or "YYYY-MM-DD"',
    abort: true,
  })
  .refine(isRealDate, { error: "must be a real calendar date", abort: true })
  .refine((value) => Number(value.slice(0, 4)) >= FIRST_YEAR, {
    error: `must not be earlier than ${String(FIRST_YEAR)}`,
    abort: true,
  })
  .refine(isNotInFuture, { error: "must not be in the future" });

export const eventIdSchema = z.string().max(80).regex(EVENT_ID_PATTERN, {
  error: "must look like <year>-<kebab-case-slug>, for example 1843-lovelace-notes",
});

export const sourceSchema = z.strictObject({
  url: httpUrl,
  title: singleLine(200),
  archive_url: httpUrl.optional(),
  // the thing itself: the paper, the patent, the law, the announcement or the scan of the time; a
  // source without the key is an account of it
  primary: z.literal(true).optional(),
});

export const proposedBySchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("human") }),
  z.strictObject({ kind: z.literal("agent"), agent: singleLine(80) }),
]);

export const eventSchema = z
  .strictObject({
    id: eventIdSchema,
    date: eventDateSchema,
    title: singleLine(TITLE_MAX),
    summary: z
      .string()
      .trim()
      .min(SUMMARY_MIN)
      .max(SUMMARY_MAX)
      .refine((value) => !/[\r\n]/.test(value), { error: "must be one paragraph" })
      .refine((value) => !HTML_TAG_PATTERN.test(value), {
        error: "must be plain text without HTML tags",
      }),
    domains: z
      .array(z.enum(DOMAIN_IDS as [DomainId, ...DomainId[]]))
      .min(1)
      .max(3)
      .refine(hasNoDuplicates, { error: "must not repeat a domain" }),
    // Which technologies the event belongs to; a law or a novel belongs to none and omits the key
    technologies: z
      .array(z.enum(TECHNOLOGY_IDS as [TechnologyId, ...TechnologyId[]]))
      .min(1, { error: "must name at least one technology, or be left out" })
      .max(3)
      .refine(hasNoDuplicates, { error: "must not repeat a technology" })
      .optional(),
    sources: z
      .array(sourceSchema, {
        // a missing key is the commonest mistake: say what is wanted instead of "expected array"
        error: (issue) => (issue.input === undefined ? "must list at least one source" : undefined),
      })
      .min(1, { error: "must list at least one source" })
      .max(5, { error: "must list at most 5 sources" }),
    related: z
      .array(eventIdSchema)
      .max(8)
      .refine(hasNoDuplicates, { error: "must not repeat an event id" })
      .default([]),
    // Why this event is tied to a related one, by that event's id: one line a reader sees beside
    // the link on both events' pages, so it is worded to read from either end.
    related_why: z.record(eventIdSchema, singleLine(RELATED_WHY_MAX)).optional(),
    proposed_by: proposedBySchema,
  })
  .refine((event) => event.id.slice(0, 4) === event.date.slice(0, 4), {
    path: ["id"],
    error: "must start with the year of the date",
  })
  .refine((event) => !event.related.includes(event.id), {
    path: ["related"],
    error: "must not link the event to itself",
  })
  .refine(
    (event) => Object.keys(event.related_why ?? {}).every((id) => event.related.includes(id)),
    {
      path: ["related_why"],
      error: "must only explain links to events listed in related",
    },
  );

export type TimelineEvent = z.infer<typeof eventSchema>;
export type EventSource = z.infer<typeof sourceSchema>;
export type ProposedBy = z.infer<typeof proposedBySchema>;

/** One thing wrong with an event, addressed by field so a contributor can fix it without guessing. */
export interface FieldProblem {
  /** Dotted path such as `sources.0.url`; `(event)` for the event as a whole. */
  field: string;
  message: string;
}

export type ParseResult =
  { ok: true; event: TimelineEvent } | { ok: false; problems: FieldProblem[] };

export function parseEvent(data: unknown): ParseResult {
  const result = eventSchema.safeParse(data);
  if (result.success) return { ok: true, event: result.data };
  return {
    ok: false,
    problems: result.error.issues.map((issue) => ({
      field: issue.path.length === 0 ? "(event)" : issue.path.map(String).join("."),
      message: issue.message,
    })),
  };
}

export function eventYear(event: Pick<TimelineEvent, "date">): number {
  return Number(event.date.slice(0, 4));
}

/** Whether an event rests on a source that is the thing itself, marked `primary` in its file. */
export function hasPrimarySource(event: Pick<TimelineEvent, "sources">): boolean {
  return event.sources.some((source) => source.primary === true);
}
