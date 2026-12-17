import { DOMAINS, TECHNOLOGIES } from "@ai-era/schema";
import type { APIRoute } from "astro";

import { addresses, getLastChanged, getTimeline, getYearPages } from "../lib/timeline.ts";

export const GET: APIRoute = async ({ site }) => {
  const [timeline, years] = await Promise.all([getTimeline(), getYearPages()]);
  const front = addresses(site).site;
  const fileOf = new Map(timeline.map(({ event, file }) => [event.id, file]));
  const filesOf = (events: readonly { id: string }[]): { file: string }[] =>
    events.flatMap(({ id }) => {
      const file = fileOf.get(id);
      return file === undefined ? [] : [{ file }];
    });
  /**
   * The day of the last change to the files behind a page, where git tells: a search engine
   * comes back for a page whose date has moved. Left out without a history to read.
   */
  const last = async (entries: readonly { file: string }[]): Promise<string | undefined> => {
    const days = (await Promise.all(entries.map(({ file }) => getLastChanged(file)))).filter(
      (day): day is string => day !== undefined,
    );
    return days.sort().at(-1);
  };
  const url = async (loc: string, entries?: readonly { file: string }[]): Promise<string> => {
    const day = entries === undefined ? undefined : await last(entries);
    return `<url><loc>${loc}</loc>${day === undefined ? "" : `<lastmod>${day}</lastmod>`}</url>`;
  };
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    await url(front, timeline),
    await url(`${front}anniversaries/`),
    await url(`${front}recent/`),
    await url(`${front}propose/`),
    await url(`${front}technologies/`, timeline),
    ...(await Promise.all(
      DOMAINS.map((domain) =>
        url(
          `${front}domain/${domain.id}/`,
          timeline.filter(({ event }) => event.domains.includes(domain.id)),
        ),
      ),
    )),
    ...(await Promise.all(
      TECHNOLOGIES.map((technology) =>
        url(
          `${front}technologies/${technology.id}/`,
          timeline.filter(({ event }) => event.technologies?.includes(technology.id)),
        ),
      ),
    )),
    ...(await Promise.all(
      years.map(({ year, events }) => url(`${front}year/${year}/`, filesOf(events))),
    )),
    ...(await Promise.all(
      timeline.map(({ event, file }) => url(`${front}events/${event.id}/`, [{ file }])),
    )),
    "</urlset>",
    "",
  ].join("\n");
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8" } });
};
