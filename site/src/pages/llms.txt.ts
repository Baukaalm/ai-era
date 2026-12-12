import type { APIRoute } from "astro";

import { llmsText } from "../lib/markdown.ts";
import { SITE_DESCRIPTION, addresses, getTimeline } from "../lib/timeline.ts";

export const GET: APIRoute = async ({ site }) => {
  const timeline = await getTimeline();
  const body = llmsText(
    timeline.map(({ event }) => event),
    SITE_DESCRIPTION,
    addresses(site),
  );
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
};
