import { DOMAINS, type DomainId } from "@ai-era/schema";
import type { APIRoute } from "astro";

import { listMarkdown } from "../../../lib/markdown.ts";
import { addresses, getTimeline } from "../../../lib/timeline.ts";

export function getStaticPaths() {
  return DOMAINS.map((domain) => ({ params: { domain: domain.id } }));
}

export const GET: APIRoute = async ({ site, params }) => {
  const domain = DOMAINS.find(({ id }) => id === params.domain);
  if (domain === undefined) return new Response(null, { status: 404 });
  const id: DomainId = domain.id;
  const timeline = await getTimeline();
  const to = addresses(site);
  const body = listMarkdown(
    {
      title: `${domain.label} on the AI Era timeline`,
      description: domain.description,
      page: `${to.site}domain/${id}/`,
      events: timeline.map(({ event }) => event).filter((event) => event.domains.includes(id)),
      domain: id,
    },
    to,
  );
  return new Response(body, {
    headers: { "content-type": "text/markdown; charset=utf-8" },
  });
};
