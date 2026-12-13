// What a search engine reads beside the page itself: the same facts as schema.org JSON-LD. Pure
// functions over the events, so a test can read what a page says without building it.
import { DOMAINS, FIRST_YEAR, type TimelineEvent } from "@ai-era/schema";

export type JsonLd = Record<string, unknown>;

const CONTEXT = "https://schema.org";
export const DATA_LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/";

export interface Site {
  /** Address of the front page, with the final slash. */
  front: string;
  repository: string;
  description: string;
  /** Address of the picture a link to the site unfolds into. */
  card: string;
}

const eventUrl = (site: Site, id: string): string => `${site.front}events/${id}/`;
const domainUrl = (site: Site, id: string): string => `${site.front}domain/${id}/`;
const labelOf = (id: string): string => DOMAINS.find((domain) => domain.id === id)?.label ?? id;

function contributors(site: Site): JsonLd {
  return { "@type": "Organization", name: "AI Era contributors", url: site.repository };
}

function website(site: Site): JsonLd {
  return { "@type": "WebSite", name: "AI Era", url: site.front };
}

/** The path from the front page to this one, as a search result shows it above the title. */
function breadcrumbs(steps: readonly { name: string; url: string }[]): JsonLd {
  return {
    "@context": CONTEXT,
    "@type": "BreadcrumbList",
    itemListElement: steps.map((step, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: step.name,
      item: step.url,
    })),
  };
}

/** The front page: the site by its name, and the timeline as one openly licensed file. */
export function describeSite(site: Site, year: number): JsonLd[] {
  return [
    {
      "@context": CONTEXT,
      ...website(site),
      alternateName: "Era of AI",
      description: site.description,
      inLanguage: "en",
      publisher: contributors(site),
    },
    {
      "@context": CONTEXT,
      "@type": "Dataset",
      name: "AI Era: a timeline of artificial intelligence since 1700",
      description: site.description,
      url: site.front,
      license: DATA_LICENSE_URL,
      isAccessibleForFree: true,
      temporalCoverage: `${String(FIRST_YEAR)}/${String(year)}`,
      keywords: [
        "artificial intelligence",
        "history",
        "timeline",
        ...DOMAINS.map(({ label }) => label),
      ],
      creator: contributors(site),
      distribution: {
        "@type": "DataDownload",
        encodingFormat: "application/json",
        contentUrl: `${site.front}events.json`,
      },
    },
  ];
}

/**
 * The page of one event: a short article about what happened, with the sources it cites.
 * `added` is when the event joined the timeline, as git wrote it; left out where it is unknown.
 */
export function describeEvent(site: Site, event: TimelineEvent, added?: string): JsonLd[] {
  const url = eventUrl(site, event.id);
  const first = event.domains[0];
  return [
    {
      "@context": CONTEXT,
      "@type": "Article",
      headline: event.title,
      description: event.summary,
      url,
      mainEntityOfPage: url,
      inLanguage: "en",
      image: site.card,
      ...(added === undefined ? {} : { datePublished: added }),
      // when it happened, which is not when the page was written
      temporalCoverage: event.date,
      about: event.domains.map(labelOf),
      citation: event.sources.map((source) => ({
        "@type": "CreativeWork",
        name: source.title,
        url: source.url,
      })),
      author: contributors(site),
      publisher: contributors(site),
      license: DATA_LICENSE_URL,
      isPartOf: website(site),
    },
    breadcrumbs([
      { name: "AI Era", url: site.front },
      ...(first === undefined ? [] : [{ name: labelOf(first), url: domainUrl(site, first) }]),
      { name: event.title, url },
    ]),
  ];
}

/** The page of one domain: a list of its events, oldest first. */
export function describeDomain(
  site: Site,
  domain: { id: string; label: string; description: string },
  events: readonly TimelineEvent[],
): JsonLd[] {
  const url = domainUrl(site, domain.id);
  return [
    {
      "@context": CONTEXT,
      "@type": "CollectionPage",
      name: `${domain.label}: a timeline of artificial intelligence`,
      description: domain.description,
      url,
      inLanguage: "en",
      isPartOf: website(site),
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: events.length,
        itemListElement: events.map((event, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: event.title,
          url: eventUrl(site, event.id),
        })),
      },
    },
    breadcrumbs([
      { name: "AI Era", url: site.front },
      { name: domain.label, url },
    ]),
  ];
}

/** JSON-LD as the text of a script element: "<" never appears as such, so no text can close it. */
export function serializeJsonLd(data: JsonLd): string {
  return JSON.stringify(data).replaceAll("<", "\\u003c");
}
