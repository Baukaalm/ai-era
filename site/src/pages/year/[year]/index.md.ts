import type { APIRoute } from "astro";

import { yearMarkdown } from "../../../lib/markdown.ts";
import { addresses, getYearPages } from "../../../lib/timeline.ts";

export async function getStaticPaths() {
  return (await getYearPages()).map(({ year, events }) => ({
    params: { year },
    props: { year, events },
  }));
}

export const GET: APIRoute = async ({ site, params }) => {
  const page = (await getYearPages()).find(({ year }) => year === params.year);
  if (page === undefined) return new Response(null, { status: 404 });
  const body = yearMarkdown(page, addresses(site));
  return new Response(body, {
    headers: { "content-type": "text/markdown; charset=utf-8" },
  });
};
