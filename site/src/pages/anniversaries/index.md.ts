import type { APIRoute } from "astro";

import { anniversaries } from "../../lib/anniversaries.ts";
import { anniversariesMarkdown } from "../../lib/markdown.ts";
import { addresses, getTimeline } from "../../lib/timeline.ts";

export const GET: APIRoute = async ({ site }) => {
  const body = anniversariesMarkdown(
    anniversaries(await getTimeline(), new Date()),
    addresses(site),
  );
  return new Response(body, {
    headers: { "content-type": "text/markdown; charset=utf-8" },
  });
};
