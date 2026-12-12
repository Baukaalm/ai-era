import { execFile } from "node:child_process";
import { promisify } from "node:util";

import type { ProposedBy } from "@ai-era/schema";

/** The commit that added an event file. */
export interface AddingCommit {
  sha: string;
  author: string;
  /** When the commit landed, as git wrote it: "2026-12-13T01:35:39+05:00". */
  date: string;
  /** The pull request a squash merge names in its subject, e.g. "Add X (#12)". */
  pullRequest?: number;
}

export interface MergedPullRequest {
  number: number;
  author: string;
  mergedBy: string;
}

export interface Provenance {
  /** Who wrote the event: "a person" or "the AI agent <name>". */
  proposer: string;
  /** How it reached the timeline, with the human who let it in. Undefined when history is unknown. */
  route?: string;
  pullRequest?: number;
  commit?: string;
}

const HEADER = "\u0000";

/**
 * Reads `git log --diff-filter=A --name-only --format=%x00%H%x09%an%x09%cI%x09%s -- events`.
 * A file added more than once keeps its first (oldest) commit: that is when it joined the timeline.
 */
export function parseAddLog(log: string): Map<string, AddingCommit> {
  const byFile = new Map<string, AddingCommit>();
  let current: AddingCommit | undefined;
  for (const line of log.split("\n")) {
    if (line.startsWith(HEADER)) {
      const [sha = "", author = "", date = "", ...subject] = line.slice(1).split("\t");
      const match = /\(#(\d+)\)\s*$/.exec(subject.join("\t"));
      current = { sha, author, date, ...(match?.[1] ? { pullRequest: Number(match[1]) } : {}) };
    } else if (line.trim() !== "" && current) {
      // the log runs newest first, so a later line for the same file is the older commit
      byFile.set(line.trim(), current);
    }
  }
  return byFile;
}

export function describeProvenance(
  proposedBy: ProposedBy,
  commit: AddingCommit | undefined,
  pullRequests: ReadonlyMap<number, MergedPullRequest>,
): Provenance {
  const proposer = proposedBy.kind === "agent" ? `the AI agent ${proposedBy.agent}` : "a person";
  if (!commit) return { proposer };
  const short = commit.sha.slice(0, 7);
  const merged =
    commit.pullRequest === undefined ? undefined : pullRequests.get(commit.pullRequest);
  if (merged) {
    return {
      proposer,
      route: `Pull request #${String(merged.number)} by @${merged.author}, reviewed and merged by @${merged.mergedBy}.`,
      pullRequest: merged.number,
      commit: short,
    };
  }
  if (commit.pullRequest !== undefined) {
    return {
      proposer,
      route: `Pull request #${String(commit.pullRequest)} by ${commit.author}, merged after review.`,
      pullRequest: commit.pullRequest,
      commit: short,
    };
  }
  return {
    proposer,
    route: `Added to the timeline by ${commit.author} in commit ${short}.`,
    commit: short,
  };
}

const run = promisify(execFile);

/** The adding commit of every event file, or an empty map where there is no git history. */
export async function readAddLog(root: string): Promise<Map<string, AddingCommit>> {
  try {
    const { stdout } = await run(
      "git",
      [
        "log",
        "--diff-filter=A",
        "--name-only",
        "--format=%x00%H%x09%an%x09%cI%x09%s",
        "--",
        "events",
      ],
      { cwd: root, maxBuffer: 64 * 1024 * 1024 },
    );
    return parseAddLog(stdout);
  } catch {
    return new Map();
  }
}

interface PullRequestPage {
  data?: {
    repository?: {
      pullRequests?: {
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
        nodes: {
          number: number;
          author: { login: string } | null;
          mergedBy: { login: string } | null;
        }[];
      };
    };
  };
}

/**
 * Who opened and who merged each pull request. Needs GITHUB_TOKEN; without it, or when GitHub does
 * not answer, the build goes on and pages fall back to the commit author.
 */
export async function fetchMergedPullRequests(
  repository: string,
  token: string | undefined,
  doFetch: typeof fetch = fetch,
): Promise<Map<number, MergedPullRequest>> {
  const merged = new Map<number, MergedPullRequest>();
  const [owner, name] = repository.split("/");
  if (!token || !owner || !name) return merged;
  const query = `query($owner: String!, $name: String!, $after: String) {
    repository(owner: $owner, name: $name) {
      pullRequests(states: MERGED, first: 100, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { number author { login } mergedBy { login } }
      }
    }
  }`;
  let after: string | null = null;
  try {
    for (let page = 0; page < 100; page += 1) {
      const response = await doFetch("https://api.github.com/graphql", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ query, variables: { owner, name, after } }),
      });
      if (!response.ok) break;
      const body = (await response.json()) as PullRequestPage;
      const connection = body.data?.repository?.pullRequests;
      if (!connection) break;
      for (const node of connection.nodes) {
        if (node.author && node.mergedBy) {
          merged.set(node.number, {
            number: node.number,
            author: node.author.login,
            mergedBy: node.mergedBy.login,
          });
        }
      }
      if (!connection.pageInfo.hasNextPage) break;
      after = connection.pageInfo.endCursor;
    }
  } catch {
    // the network is not a reason to fail the build
  }
  return merged;
}
