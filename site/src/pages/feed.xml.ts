import type { APIRoute } from "astro";

import { atomFeed } from "../lib/recent.ts";
import { addresses, getRecent } from "../lib/timeline.ts";

// New events for a feed reader: the same additions as /recent/.
export const GET: APIRoute = async ({ site }) => {
  const body = atomFeed(await getRecent(), addresses(site), new Date().toISOString());
  return new Response(body, { headers: { "content-type": "application/atom+xml; charset=utf-8" } });
};
