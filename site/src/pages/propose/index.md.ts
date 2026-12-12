import type { APIRoute } from "astro";

import { proposeMarkdown } from "../../lib/markdown.ts";
import { NEEDS, REVIEW, waysToPropose } from "../../lib/propose.ts";
import { FEEDBACK_EMAIL, PROPOSE_URL, REPOSITORY_URL, addresses } from "../../lib/timeline.ts";

export const GET: APIRoute = ({ site }) => {
  const ways = waysToPropose({
    form: PROPOSE_URL,
    repository: REPOSITORY_URL,
    email: FEEDBACK_EMAIL,
  });
  const body = proposeMarkdown({ needs: NEEDS, ways, review: REVIEW }, addresses(site));
  return new Response(body, { headers: { "content-type": "text/markdown; charset=utf-8" } });
};
