// The few GitHub calls a proposal needs: fork, branch, one file, one pull request.
// Everything goes through the contributor's own token, so the pull request is theirs.

const API = "https://api.github.com";
const REQUEST_TIMEOUT_MS = 20_000;
const FORK_WAIT_MS = 30_000;

/** GitHub refused or could not be reached. The message is written for the agent that asked. */
export class GitHubError extends Error {
  override name = "GitHubError";
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface GitHubOptions {
  token: string;
  fetch?: typeof globalThis.fetch;
  /** How long to wait between looks at a fork that is still being created. */
  pollMs?: number;
}

export interface RepositoryFile {
  text: string;
  /** The blob id GitHub wants back when the file is replaced. */
  sha: string;
}

export interface OpenPullRequest {
  number: number;
  title: string;
  body: string;
  url: string;
}

export interface FileChange {
  /** `owner/name` of the repository the pull request goes to. */
  repo: string;
  path: string;
  content: string;
  /** Name for the new branch; a suffix keeps it unique. */
  branch: string;
  commitMessage: string;
  title: string;
  body: string;
  /** The blob id of the file being replaced; omit to add a new file. */
  replaces?: string | undefined;
}

export interface CreatedPullRequest {
  url: string;
  number: number;
  /** `owner/name` of the repository the branch lives in: the target itself or the contributor's fork. */
  head: string;
  branch: string;
}

export interface GitHub {
  readFile(repo: string, path: string): Promise<RepositoryFile | undefined>;
  openPullRequests(repo: string): Promise<OpenPullRequest[]>;
  pullRequestFiles(repo: string, number: number): Promise<string[]>;
  submit(change: FileChange): Promise<CreatedPullRequest>;
}

function explain(status: number, detail: string, what: string): string {
  if (status === 401) {
    return `GitHub rejected the token (${what}). Create a new one or run \`gh auth login\`.`;
  }
  if (status === 403 || status === 429) {
    return `GitHub refused to ${what}: ${detail}. The token may lack the public_repo scope, or the rate limit is used up.`;
  }
  return `GitHub could not ${what}: HTTP ${String(status)}${detail ? `, ${detail}` : ""}.`;
}

export function createGitHub(options: GitHubOptions): GitHub {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const pollMs = options.pollMs ?? 1500;

  async function request(
    method: string,
    path: string,
    what: string,
    body?: unknown,
    allow: readonly number[] = [],
  ): Promise<{ status: number; data: unknown }> {
    let response: Response;
    try {
      response = await fetchImpl(`${API}${path}`, {
        method,
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${options.token}`,
          "x-github-api-version": "2022-11-28",
          "user-agent": "ai-era-mcp",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new GitHubError(0, `GitHub could not be reached to ${what}: ${reason}.`);
    }
    const text = await response.text();
    let data: unknown;
    try {
      data = text === "" ? undefined : JSON.parse(text);
    } catch {
      data = undefined;
    }
    if (!response.ok && !allow.includes(response.status)) {
      const detail =
        typeof data === "object" && data !== null && "message" in data ? String(data.message) : "";
      throw new GitHubError(response.status, explain(response.status, detail, what));
    }
    return { status: response.status, data };
  }

  const field = (data: unknown, name: string): unknown =>
    typeof data === "object" && data !== null ? (data as Record<string, unknown>)[name] : undefined;

  async function readFile(repo: string, path: string): Promise<RepositoryFile | undefined> {
    const { status, data } = await request(
      "GET",
      `/repos/${repo}/contents/${path}`,
      `read ${path}`,
      undefined,
      [404],
    );
    if (status === 404) return undefined;
    const content = field(data, "content");
    const sha = field(data, "sha");
    if (typeof content !== "string" || typeof sha !== "string") return undefined;
    return { text: Buffer.from(content, "base64").toString("utf8"), sha };
  }

  async function openPullRequests(repo: string): Promise<OpenPullRequest[]> {
    const { data } = await request(
      "GET",
      `/repos/${repo}/pulls?state=open&per_page=100`,
      "list the open pull requests",
    );
    if (!Array.isArray(data)) return [];
    return data.map((pull: unknown) => ({
      number: Number(field(pull, "number")),
      title: String(field(pull, "title") ?? ""),
      body: String(field(pull, "body") ?? ""),
      url: String(field(pull, "html_url") ?? ""),
    }));
  }

  async function pullRequestFiles(repo: string, number: number): Promise<string[]> {
    const { data } = await request(
      "GET",
      `/repos/${repo}/pulls/${String(number)}/files?per_page=100`,
      `read the files of pull request #${String(number)}`,
    );
    if (!Array.isArray(data)) return [];
    return data.map((file: unknown) => String(field(file, "filename") ?? ""));
  }

  /**
   * The repository the branch goes to: the target when the contributor may push there, their fork
   * otherwise. GitHub lists a new fork at once and copies its commits in the background, so the
   * fork counts as ready only when its copy of the base branch can be read.
   */
  async function headRepository(repo: string, base: string, canPush: boolean): Promise<string> {
    if (canPush) return repo;
    const { data } = await request("POST", `/repos/${repo}/forks`, `fork ${repo}`, {
      default_branch_only: true,
    });
    const fork = String(field(data, "full_name") ?? "");
    const deadline = Date.now() + FORK_WAIT_MS;
    for (;;) {
      const { status } = await request(
        "GET",
        `/repos/${fork}/git/ref/heads/${base}`,
        "look at the fork",
        undefined,
        // 404: not there yet; 409: there, but still empty
        [404, 409],
      );
      if (status === 200) return fork;
      if (Date.now() > deadline) {
        throw new GitHubError(
          0,
          `GitHub is still creating the fork ${fork}. Call again in a minute.`,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
  }

  async function submit(change: FileChange): Promise<CreatedPullRequest> {
    const target = await request("GET", `/repos/${change.repo}`, `read ${change.repo}`);
    const base = String(field(target.data, "default_branch") ?? "main");
    const canPush = field(field(target.data, "permissions"), "push") === true;
    const head = await headRepository(change.repo, base, canPush);

    const tip = await request(
      "GET",
      `/repos/${change.repo}/git/ref/heads/${base}`,
      `read the ${base} branch`,
    );
    const sha = String(field(field(tip.data, "object"), "sha") ?? "");
    const branch = `${change.branch}-${Date.now().toString(36)}`;
    const ref = { ref: `refs/heads/${branch}`, sha };
    const created = await request(
      "POST",
      `/repos/${head}/git/refs`,
      "create a branch",
      ref,
      head === change.repo ? [] : [422],
    );
    if (created.status === 422) {
      // an old fork does not have the newest commit yet: bring it up to date and try once more
      await request("POST", `/repos/${head}/merge-upstream`, "update the fork", { branch: base });
      await request("POST", `/repos/${head}/git/refs`, "create a branch", ref);
    }

    await request("PUT", `/repos/${head}/contents/${change.path}`, `write ${change.path}`, {
      message: change.commitMessage,
      content: Buffer.from(change.content, "utf8").toString("base64"),
      branch,
      ...(change.replaces === undefined ? {} : { sha: change.replaces }),
    });

    const owner = head.split("/")[0] ?? "";
    const pull = await request("POST", `/repos/${change.repo}/pulls`, "open the pull request", {
      title: change.title,
      body: change.body,
      base,
      head: head === change.repo ? branch : `${owner}:${branch}`,
      ...(head === change.repo ? {} : { maintainer_can_modify: true }),
    });
    return {
      url: String(field(pull.data, "html_url") ?? ""),
      number: Number(field(pull.data, "number")),
      head,
      branch,
    };
  }

  return { readFile, openPullRequests, pullRequestFiles, submit };
}
