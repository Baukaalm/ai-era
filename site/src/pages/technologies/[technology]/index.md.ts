import { TECHNOLOGIES } from "@ai-era/schema";
import type { APIRoute } from "astro";

import { listMarkdown } from "../../../lib/markdown.ts";
import { addresses, getTimeline } from "../../../lib/timeline.ts";

export function getStaticPaths() {
  return TECHNOLOGIES.map((technology) => ({ params: { technology: technology.id } }));
}

export const GET: APIRoute = async ({ site, params }) => {
  const technology = TECHNOLOGIES.find(({ id }) => id === params.technology);
  if (technology === undefined) return new Response(null, { status: 404 });
  const timeline = await getTimeline();
  const to = addresses(site);
  const body = listMarkdown(
    {
      title: `${technology.label} on the AI Era timeline`,
      description: technology.description,
      page: `${to.site}technologies/${technology.id}/`,
      events: timeline
        .map(({ event }) => event)
        .filter((event) => event.technologies?.includes(technology.id)),
      technology: technology.id,
    },
    to,
  );
  return new Response(body, {
    headers: { "content-type": "text/markdown; charset=utf-8" },
  });
};
