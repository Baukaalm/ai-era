import type { APIRoute } from "astro";

import { addresses } from "../lib/timeline.ts";

// The timeline is open data, written to be read by people and by machines: search engines,
// AI assistants answering a question and model training may all use it (CC BY 4.0).
export const GET: APIRoute = ({ site }) => {
  const body = [
    "User-agent: *",
    "Content-Signal: search=yes, ai-input=yes, ai-train=yes",
    "Allow: /",
    "",
    `Sitemap: ${addresses(site).site}sitemap.xml`,
    "",
  ].join("\n");
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
};
