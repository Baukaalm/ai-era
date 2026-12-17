import { execFile } from "node:child_process";
import { promisify } from "node:util";

import type { ProposedBy } from "@ai-era/schema";

/** The commit that added an event file. */
export interface AddingCommit {
  sha: string;
  author: string;
  /** When the commit landed, as git wrote it: "2026-12-13T01:35:39+05:00". */
  date: string;
}

export interface Provenance {
  /**
   * The agent that proposed the event on its own: "the AI agent <name>". Undefined for a person's
   * proposal and for the maintainer's own work with an assistant.
   */
  proposer?: string;
  /** Who added the event to the timeline. Undefined when history is unknown. */
  route?: string;
  commit?: string;
}

/**
 * Agents the maintainer wrote the timeline with, as a tool. Their events are his proposals, and the
 * footer of those names only who let them in.
 */
const MAINTAINERS_ASSISTANTS: ReadonlySet<string> = new Set(["Claude"]);

/** The agent that proposed an event on its own, as a footer names it; undefined for any other event. */
export function soleProposer(proposedBy: ProposedBy): string | undefined {
  return proposedBy.kind === "agent" && !MAINTAINERS_ASSISTANTS.has(proposedBy.agent)
    ? `the AI agent ${proposedBy.agent}`
    : undefined;
}

const HEADER = "\u0000";

/**
 * Reads `git log --diff-filter=A --name-only --format=%x00%H%x09%an%x09%cI -- events`.
 * A file added more than once keeps its first (oldest) commit: that is when it joined the timeline.
 */
export function parseAddLog(log: string): Map<string, AddingCommit> {
  const byFile = new Map<string, AddingCommit>();
  let current: AddingCommit | undefined;
  for (const line of log.split("\n")) {
    if (line.startsWith(HEADER)) {
      const [sha = "", author = "", date = ""] = line.slice(1).split("\t");
      current = { sha, author, date };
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
): Provenance {
  const proposer = soleProposer(proposedBy);
  const credit = proposer === undefined ? {} : { proposer };
  if (!commit) return credit;
  // one sentence for every event, whether it came in a direct commit or through a pull request: the
  // commit that added the file names its author
  return {
    ...credit,
    route: `Added to the timeline by ${commit.author}.`,
    commit: commit.sha.slice(0, 7),
  };
}

/**
 * Reads `git log --name-only --format=%x00%cI -- events`. The log runs newest first, so the first
 * commit that names a file is the one that changed it last.
 */
export function parseChangeLog(log: string): Map<string, string> {
  const byFile = new Map<string, string>();
  let date: string | undefined;
  for (const line of log.split("\n")) {
    const file = line.trim();
    if (line.startsWith(HEADER)) date = line.slice(1);
    else if (file !== "" && date !== undefined && !byFile.has(file)) byFile.set(file, date);
  }
  return byFile;
}

const run = promisify(execFile);

/** When each event file last changed, as git wrote it; an empty map where there is no git history. */
export async function readChangeLog(root: string): Promise<Map<string, string>> {
  try {
    const { stdout } = await run(
      "git",
      ["log", "--name-only", "--format=%x00%cI", "--", "events"],
      {
        cwd: root,
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    return parseChangeLog(stdout);
  } catch {
    return new Map();
  }
}

/** The adding commit of every event file, or an empty map where there is no git history. */
export async function readAddLog(root: string): Promise<Map<string, AddingCommit>> {
  try {
    const { stdout } = await run(
      "git",
      ["log", "--diff-filter=A", "--name-only", "--format=%x00%H%x09%an%x09%cI", "--", "events"],
      { cwd: root, maxBuffer: 64 * 1024 * 1024 },
    );
    return parseAddLog(stdout);
  } catch {
    return new Map();
  }
}
