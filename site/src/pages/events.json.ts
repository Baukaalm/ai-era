import { buildEventsFile } from "@ai-era/schema";
import type { APIRoute } from "astro";

import { getTimeline } from "../lib/timeline.ts";

// The whole timeline in one file: what the MCP server and any other program reads.
export const GET: APIRoute = async ({ site }) => {
  const timeline = await getTimeline();
  const front = new URL(import.meta.env.BASE_URL, site).href;
  const body = buildEventsFile(
    timeline.map(({ event }) => event),
    front,
  );
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json; charset=utf-8" },
  });
};
