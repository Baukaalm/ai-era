import type { APIRoute } from "astro";

import { technologiesMarkdown } from "../../lib/markdown.ts";
import { addresses, getTechnologyRows, getTimeline } from "../../lib/timeline.ts";

export const GET: APIRoute = async ({ site }) => {
  const timeline = await getTimeline();
  const rows = await getTechnologyRows();
  const classified = timeline.filter(({ event }) => (event.technologies?.length ?? 0) > 0).length;
  const body = technologiesMarkdown(
    rows,
    { classified, total: timeline.length },
    addresses(site),
    ({ event }) => event,
  );
  return new Response(body, {
    headers: { "content-type": "text/markdown; charset=utf-8" },
  });
};
