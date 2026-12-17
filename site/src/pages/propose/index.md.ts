import { hasPrimarySource } from "@ai-era/schema";
import type { APIRoute } from "astro";

import { proposeMarkdown } from "../../lib/markdown.ts";
import { NEEDS, REVIEW, sourceProgress, waysToPropose } from "../../lib/propose.ts";
import {
  FEEDBACK_EMAIL,
  PROPOSE_URL,
  REPOSITORY_URL,
  addresses,
  getTimeline,
} from "../../lib/timeline.ts";

export const GET: APIRoute = async ({ site }) => {
  const ways = waysToPropose({
    form: PROPOSE_URL,
    repository: REPOSITORY_URL,
    email: FEEDBACK_EMAIL,
  });
  // how many events rest on the thing itself, counted on the day of the build
  const entries = await getTimeline();
  const sources = sourceProgress(
    entries.filter(({ event }) => hasPrimarySource(event)).length,
    entries.length,
  );
  const body = proposeMarkdown({ needs: NEEDS, ways, review: REVIEW, sources }, addresses(site));
  return new Response(body, { headers: { "content-type": "text/markdown; charset=utf-8" } });
};
