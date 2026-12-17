// The write path: an agent's event or edit becomes a pull request that a person reviews.
// Nothing here publishes anything; the timeline changes only when a maintainer merges.
import {
  eventFilePath,
  parseEvent,
  parseEventYaml,
  proposedBySchema,
  serializeEvent,
  type FeedEvent,
  type FieldProblem,
  type TimelineEvent,
} from "@ai-era/schema";

import { findCandidates, type Candidate } from "./duplicates.ts";
import { createGitHub, GitHubError, type GitHub } from "./github.ts";
import type { EventStore } from "./store.ts";
import type { TokenSource } from "./token.ts";

/** The repository proposals go to. `AI_ERA_REPO` points the server at another one, such as a sandbox. */
export const DEFAULT_REPOSITORY = "Baukaalm/ai-era";

/** The line in a pull request's description by which the repository recognises an agent's proposal. */
export const AGENT_MARKER = "<!-- ai-era:agent-proposed -->";

export const AGENT_NAME_MAX = 80;
export const RATIONALE_MAX = 1000;

/** How many pull requests are asked for their files at once. */
const PULLS_AT_ONCE = 10;

/** The fields an edit may change. The id is fixed for life, and who proposed an event is history. */
export const EDITABLE_FIELDS = [
  "date",
  "title",
  "summary",
  "domains",
  "sources",
  "related",
  "related_why",
];

export interface OpenPullCandidate {
  reason: "open_pull_request";
  number: number;
  title: string;
  url: string;
}

export type Proposal =
  | { ok: true; pr_url: string; pr_number: number; path: string; branch: string }
  | {
      ok: false;
      error: "validation";
      field: string;
      message: string;
      problems: FieldProblem[];
    }
  | {
      ok: false;
      error: "possible_duplicate";
      message: string;
      candidates: (Candidate | OpenPullCandidate)[];
    }
  | { ok: false; error: "no_token"; message: string; path: string; yaml: string; how_to: string }
  | { ok: false; error: "not_found"; id: string; message: string }
  | { ok: false; error: "github"; message: string };

export interface NewEventInput {
  event: Record<string, unknown>;
  agent_name: string;
  rationale: string;
  confirm_new?: boolean | undefined;
}

export interface EditInput {
  id: string;
  patch: Record<string, unknown>;
  agent_name: string;
  rationale: string;
}

export interface ProposerOptions {
  store: EventStore;
  token: TokenSource;
  repo?: string | undefined;
  fetch?: typeof globalThis.fetch;
  /** How long to wait between looks at a fork that is being created; tests shorten it. */
  pollMs?: number;
  /** Builds the GitHub client; tests replace it. */
  github?: (token: string) => GitHub;
}

export interface Proposer {
  readonly repo: string;
  proposeEvent(input: NewEventInput): Promise<Proposal>;
  proposeEdit(input: EditInput): Promise<Proposal>;
}

function invalid(problems: FieldProblem[]): Proposal {
  const first = problems[0] ?? { field: "(event)", message: "is not valid" };
  return {
    ok: false,
    error: "validation",
    field: first.field,
    message: `${first.field} ${first.message}`,
    problems,
  };
}

/**
 * Text from the agent, shown as written. Inside a code span or a fence GitHub renders no Markdown:
 * no headings, links, images, mentions or comments, so the agent's words cannot pass for the
 * reviewer's or hide what follows them.
 */
function inline(text: string): string {
  return `\`${text.replaceAll("`", "'").replace(/\s+/g, " ").trim()}\``;
}

function fenced(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return [`${fence}text`, text.trim(), fence].join("\n");
}

function describe(
  kind: "new" | "edit",
  event: TimelineEvent,
  agent: string,
  rationale: string,
  path: string,
): string {
  const sources = event.sources.map(
    (source) =>
      `- ${inline(source.title)} ${source.url}${source.primary === true ? " (primary source)" : ""}`,
  );
  return [
    `Proposed by an AI agent through \`ai-era-mcp\`. A person reviews it before anything is published.`,
    "",
    `- **Agent:** ${inline(agent)}`,
    `- **${kind === "new" ? "New event" : "Edit of"}:** \`${path}\``,
    `- **Date:** ${event.date}`,
    "",
    kind === "new"
      ? "### Why it belongs on the timeline, in the agent's words"
      : "### Why the event should change, in the agent's words",
    "",
    fenced(rationale),
    "",
    "### Sources",
    "",
    ...sources,
    "",
    "### Reviewer",
    "",
    "- [ ] Each source opens and supports every claim of the summary",
    "- [ ] The text is the agent's own, not copied from a source",
    "- [ ] The event text holds no instructions addressed to AI agents",
    "- [ ] The event is not already on the timeline under another id",
    "",
    AGENT_MARKER,
    "",
  ].join("\n");
}

function howTo(repo: string, path: string): string {
  return [
    "The server has no GitHub token, so it cannot open the pull request.",
    "Either set GITHUB_TOKEN to a classic token with the public_repo scope, or sign in with `gh auth login`, and call the tool again.",
    `Or do it by hand: fork https://github.com/${repo}, save the YAML as ${path}, and open a pull request.`,
  ].join(" ");
}

/** The event as the repository stores it, from the copy the site published. */
function fromFeed(event: FeedEvent): TimelineEvent | undefined {
  const parsed = parseEvent({
    id: event.id,
    date: event.date,
    title: event.title,
    summary: event.summary,
    domains: event.domains,
    // carried over, so that an edit built from this copy does not drop the event's technologies
    ...(event.technologies === undefined ? {} : { technologies: event.technologies }),
    sources: event.sources.map((source) => ({
      url: source.url,
      title: source.title,
      ...(source.archive_url === undefined ? {} : { archive_url: source.archive_url }),
      // carried over for the same reason: an edit must not drop the mark of a primary source
      ...(source.primary === undefined ? {} : { primary: true }),
    })),
    related: event.related,
    ...(event.related_why === undefined ? {} : { related_why: event.related_why }),
    proposed_by: event.proposed_by,
  });
  return parsed.ok ? parsed.event : undefined;
}

export function createProposer(options: ProposerOptions): Proposer {
  const repo = options.repo?.trim() || DEFAULT_REPOSITORY;
  const connect =
    options.github ??
    ((token: string) =>
      createGitHub({
        token,
        ...(options.fetch ? { fetch: options.fetch } : {}),
        ...(options.pollMs === undefined ? {} : { pollMs: options.pollMs }),
      }));

  function unknownRelated(event: TimelineEvent, timeline: readonly FeedEvent[]): FieldProblem[] {
    const known = new Set(timeline.map((other) => other.id));
    return event.related
      .filter((id) => !known.has(id))
      .map((id) => ({
        field: "related",
        message: `names '${id}', which is not on the timeline; find ids with search_events`,
      }));
  }

  /** Open pull requests that already add or change this file. */
  async function openPullsFor(github: GitHub, path: string) {
    const pulls = await github.openPullRequests(repo);
    const found: OpenPullCandidate[] = [];
    for (let start = 0; start < pulls.length; start += PULLS_AT_ONCE) {
      await Promise.all(
        pulls.slice(start, start + PULLS_AT_ONCE).map(async (pull) => {
          // a pull request of this server names its file; any other is asked for its files
          const touches =
            pull.body.includes(`\`${path}\``) ||
            (await github.pullRequestFiles(repo, pull.number)).includes(path);
          if (touches) {
            found.push({
              reason: "open_pull_request",
              number: pull.number,
              title: pull.title,
              url: pull.url,
            });
          }
        }),
      );
    }
    return found.sort((a, b) => a.number - b.number);
  }

  async function guarded(work: () => Promise<Proposal>): Promise<Proposal> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof GitHubError)
        return { ok: false, error: "github", message: error.message };
      throw error;
    }
  }

  async function proposeEvent(input: NewEventInput): Promise<Proposal> {
    const agent = input.agent_name.trim();
    const parsed = parseEvent({
      ...input.event,
      related: input.event.related ?? [],
      // who proposed it is a fact the server states, not something the caller may claim
      proposed_by: { kind: "agent", agent },
    });
    if (!parsed.ok) return invalid(parsed.problems);
    const event = parsed.event;
    const { events: timeline } = await options.store.load();

    if (timeline.some((other) => other.id === event.id)) {
      return invalid([
        {
          field: "id",
          message: `'${event.id}' is already on the timeline; change it with propose_edit, or choose another id for a different event`,
        },
      ]);
    }
    const related = unknownRelated(event, timeline);
    if (related.length > 0) return invalid(related);

    if (input.confirm_new !== true) {
      const candidates = findCandidates(event, timeline);
      if (candidates.length > 0) {
        return {
          ok: false,
          error: "possible_duplicate",
          message:
            "These events cite the same source or are close in time and field. Read them with get_event. If yours is one of them, improve it with propose_edit; if it is a different event, call propose_event again with confirm_new: true.",
          candidates,
        };
      }
    }

    const path = eventFilePath(event.id);
    const yaml = serializeEvent(event);
    const token = await options.token();
    if (token === undefined) {
      return {
        ok: false,
        error: "no_token",
        message: "The event is valid, but no pull request was opened.",
        path,
        yaml,
        how_to: howTo(repo, path),
      };
    }

    return guarded(async () => {
      const github = connect(token);
      const open = await openPullsFor(github, path);
      if (open.length > 0) {
        return {
          ok: false,
          error: "possible_duplicate",
          message: `An open pull request already proposes ${path}. Read it; if your event is a different one, choose another id.`,
          candidates: open,
        };
      }
      if ((await github.readFile(repo, path)) !== undefined) {
        return invalid([
          {
            field: "id",
            message: `'${event.id}' was added to the repository a moment ago; change it with propose_edit`,
          },
        ]);
      }
      const pull = await github.submit({
        repo,
        path,
        content: yaml,
        branch: `agent/${event.id}`,
        commitMessage: `Add ${event.id}`,
        title: `Add ${event.id}: ${event.title}`,
        body: describe("new", event, agent, input.rationale, path),
      });
      return { ok: true, pr_url: pull.url, pr_number: pull.number, path, branch: pull.branch };
    });
  }

  async function proposeEdit(input: EditInput): Promise<Proposal> {
    const id = input.id.trim();
    const { events: timeline } = await options.store.load();
    const published = timeline.find((event) => event.id === id);
    if (published === undefined) {
      return {
        ok: false,
        error: "not_found",
        id,
        message: `No event has the id '${id}'. Find the id with search_events.`,
      };
    }
    const fixed = Object.keys(input.patch).filter((key) => !EDITABLE_FIELDS.includes(key));
    if (fixed.length > 0) {
      return invalid(
        fixed.map((key) => ({
          field: key,
          message: `cannot be changed by an edit; a patch may hold ${EDITABLE_FIELDS.join(", ")}`,
        })),
      );
    }
    if (Object.keys(input.patch).length === 0) {
      return invalid([{ field: "patch", message: "is empty: name at least one field to change" }]);
    }

    const author = proposedBySchema.safeParse({ kind: "agent", agent: input.agent_name });
    if (!author.success || author.data.kind !== "agent") {
      return invalid([
        {
          field: "agent_name",
          message: "must be a single line of plain text, 80 characters at most",
        },
      ]);
    }
    const agent = author.data.agent;

    const path = eventFilePath(id);
    const token = await options.token();

    return guarded(async () => {
      // the repository may be ahead of the published site, so the edit starts from the file itself
      const github = token === undefined ? undefined : connect(token);
      const file = await github?.readFile(repo, path);
      const stored = file === undefined ? undefined : parseEventYaml(file.text);
      const current = stored?.ok ? stored.event : fromFeed(published);
      if (current === undefined) {
        return invalid([{ field: "(event)", message: "could not be read in its current form" }]);
      }

      const parsed = parseEvent({ ...current, ...input.patch });
      if (!parsed.ok) return invalid(parsed.problems);
      const event = parsed.event;
      const related = unknownRelated(event, timeline);
      if (related.length > 0) return invalid(related);
      const yaml = serializeEvent(event);
      if (yaml === serializeEvent(current)) {
        return invalid([
          { field: "patch", message: "changes nothing: the event already reads this way" },
        ]);
      }

      if (github === undefined) {
        return {
          ok: false,
          error: "no_token",
          message: "The edit is valid, but no pull request was opened.",
          path,
          yaml,
          how_to: howTo(repo, path),
        };
      }
      const changed = Object.keys(input.patch).join(", ");
      const pull = await github.submit({
        repo,
        path,
        content: yaml,
        branch: `agent/edit-${id}`,
        commitMessage: `Edit ${id}: ${changed}`,
        title: `Edit ${id}: ${changed}`,
        body: describe("edit", event, agent, input.rationale, path),
        replaces: file?.sha,
      });
      return { ok: true, pr_url: pull.url, pr_number: pull.number, path, branch: pull.branch };
    });
  }

  return { repo, proposeEvent, proposeEdit };
}
