import type { APIRoute } from "astro";

import { getTimeline } from "../lib/timeline.ts";

/** Bump when a field is removed or changes meaning; adding a field keeps the version. */
export const SCHEMA_VERSION = 1;

// The whole timeline in one file: what the MCP server and any other program reads.
export const GET: APIRoute = async ({ site }) => {
  const timeline = await getTimeline();
  const base = new URL(import.meta.env.BASE_URL, site).href;
  const body = {
    schema_version: SCHEMA_VERSION,
    generated_at: new Date().toISOString(),
    license: "CC BY 4.0",
    count: timeline.length,
    events: timeline.map(({ event }) => ({ ...event, url: `${base}events/${event.id}/` })),
  };
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json; charset=utf-8" },
  });
};
