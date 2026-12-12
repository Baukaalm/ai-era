import type { APIRoute } from "astro";

import { listMarkdown } from "../lib/markdown.ts";
import { SITE_DESCRIPTION, addresses, getTimeline } from "../lib/timeline.ts";

// The front page for agents: every event in one line.
export const GET: APIRoute = async ({ site }) => {
  const timeline = await getTimeline();
  const to = addresses(site);
  const body = listMarkdown(
    {
      title: "AI Era",
      description: SITE_DESCRIPTION,
      page: to.site,
      events: timeline.map(({ event }) => event),
    },
    to,
  );
  return new Response(body, {
    headers: { "content-type": "text/markdown; charset=utf-8" },
  });
};
