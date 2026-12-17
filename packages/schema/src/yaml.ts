import { Document, parse, Scalar } from "yaml";

import { parseEvent, type ParseResult, type TimelineEvent } from "./event.ts";

/** Parses the text of one event file. A YAML syntax error is reported as a problem of the field `(yaml)`. */
export function parseEventYaml(text: string): ParseResult {
  let data: unknown;
  try {
    data = parse(text);
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    const message = raw.split("\n")[0] ?? raw;
    return { ok: false, problems: [{ field: "(yaml)", message }] };
  }
  return parseEvent(data);
}

/** The canonical text of an event file: fixed key order, so two writers produce the same diff. */
export function serializeEvent(event: TimelineEvent): string {
  // the reasons follow the order of the links they explain
  const why = event.related.flatMap((id) => {
    const reason = event.related_why?.[id];
    return reason === undefined ? [] : [[id, reason] as const];
  });
  const ordered = {
    id: event.id,
    date: event.date,
    title: event.title,
    summary: event.summary,
    domains: event.domains,
    ...(event.technologies === undefined ? {} : { technologies: event.technologies }),
    sources: event.sources.map((source) => ({
      url: source.url,
      title: source.title,
      ...(source.archive_url === undefined ? {} : { archive_url: source.archive_url }),
      ...(source.primary === undefined ? {} : { primary: true }),
    })),
    ...(event.related.length === 0 ? {} : { related: event.related }),
    ...(why.length === 0 ? {} : { related_why: Object.fromEntries(why) }),
    proposed_by: event.proposed_by,
  };
  const document = new Document(ordered);
  // quoted, so that a YAML 1.1 reader does not turn "2012-09-30" into a timestamp
  const date = document.get("date", true);
  if (date instanceof Scalar) date.type = Scalar.QUOTE_DOUBLE;
  return document.toString({ lineWidth: 100 });
}

/** Where an event lives in the repository, relative to its root. */
export function eventFilePath(id: string): string {
  return `events/${id.slice(0, 4)}/${id}.yaml`;
}
