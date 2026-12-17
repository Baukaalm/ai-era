// How to propose an event. The page /propose/ and its Markdown twin say the same, from here.

/** What an event needs before it can be published. */
export const NEEDS: readonly string[] = [
  "A date: a year, a month or a day, 1700 or later.",
  "What happened and what changed because of it, in two or three sentences.",
  "A source: the paper, the law or the announcement itself, or two independent accounts of it. An event without a source cannot be published.",
];

export interface Way {
  id: "form" | "email" | "pull-request" | "agent";
  name: string;
  text: string;
  link: { text: string; url: string };
}

/** A letter that opens with the questions of the form, so nothing has to be asked twice. */
export function proposeMailto(email: string): string {
  const body = [
    "When it happened (a year, a month or a day, 1700 or later):",
    "",
    "What happened and why it belongs on the timeline (two or three sentences):",
    "",
    "Sources (links that open):",
    "",
  ].join("\r\n");
  // brackets too: an address with a bare ")" ends a Markdown link early
  const encode = (text: string): string =>
    encodeURIComponent(text).replaceAll("(", "%28").replaceAll(")", "%29");
  return `mailto:${email}?subject=${encode("AI Era: a missing event")}&body=${encode(body)}`;
}

/** The ways to send an event, the lightest first. */
export function waysToPropose(to: { form: string; repository: string; email: string }): Way[] {
  return [
    {
      id: "form",
      name: "GitHub form",
      text: "No YAML: you name the event, someone else writes it up.",
      link: { text: "Open the form", url: to.form },
    },
    {
      id: "email",
      name: "Email",
      text: "No account needed. The email opens with the three questions above, ready to fill in.",
      link: { text: `Write to ${to.email}`, url: proposeMailto(to.email) },
    },
    {
      id: "pull-request",
      name: "Pull request",
      text: "One YAML file under events/, written by you: the quickest way onto the timeline.",
      link: {
        text: "How to write one",
        url: `${to.repository}/blob/main/CONTRIBUTING.md#adding-an-event`,
      },
    },
    {
      id: "agent",
      name: "AI agent",
      text: "The MCP server ai-era-mcp searches the timeline, checks the event and opens the pull request under your GitHub account.",
      link: { text: "Set up ai-era-mcp", url: `${to.repository}/tree/main/packages/mcp` },
    },
  ];
}

/** What happens to a proposal, said once at the end. */
export const REVIEW =
  "A person reads every proposal and opens its sources before anything is published.";

/**
 * How many events rest on a primary source, the thing itself, and what adding one is worth.
 * Said once on /propose/ and in its Markdown twin.
 */
export function sourceProgress(withPrimary: number, total: number): string {
  const count = `${withPrimary} of ${total} events on the timeline cite a primary source: the paper, the patent, the law or the announcement itself.`;
  if (total - withPrimary <= 0) return `${count} Every event rests on its origin.`;
  return `${count} Adding a primary source to one of the other ${total - withPrimary} is the smallest useful change, sent by any of the ways below.`;
}
