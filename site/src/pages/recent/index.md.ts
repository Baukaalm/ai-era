import type { APIRoute } from "astro";

import { recentMarkdown } from "../../lib/markdown.ts";
import { groupByDay } from "../../lib/recent.ts";
import { addresses, getRecent } from "../../lib/timeline.ts";

export const GET: APIRoute = async ({ site }) => {
  const body = recentMarkdown(groupByDay(await getRecent()), addresses(site));
  return new Response(body, { headers: { "content-type": "text/markdown; charset=utf-8" } });
};
