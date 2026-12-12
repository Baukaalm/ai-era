// Closes the newest pull requests of a contributor who has more than three open, with a comment.
// Runs in CI from the main branch with a token that may write; it reads pull requests through the
// API and never touches their code.
//   GITHUB_TOKEN, GITHUB_REPOSITORY   set by GitHub Actions
//   PR_LIMIT_TRUSTED                  comma-separated author associations exempt from the limit;
//                                     "none" for nobody (a sandbox, where every pull request is the owner's)
//   DRY_RUN=true                      say what would be closed and close nothing
import {
  OPEN_PULL_LIMIT,
  TRUSTED_ASSOCIATIONS,
  closingComment,
  pullsOverLimit,
  type OpenPull,
} from "./lib/pull-limit.ts";

const token = process.env.GITHUB_TOKEN;
const repo = process.env.GITHUB_REPOSITORY;
if (!token || !repo) throw new Error("GITHUB_TOKEN and GITHUB_REPOSITORY must be set");
const dryRun = process.env.DRY_RUN === "true";
const configured = process.env.PR_LIMIT_TRUSTED?.trim();
const trusted =
  configured === undefined || configured === ""
    ? TRUSTED_ASSOCIATIONS
    : configured === "none"
      ? []
      : configured.split(",").map((name) => name.trim().toUpperCase());

async function github(method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(`https://api.github.com${path}`, {
    method,
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token ?? ""}`,
      "x-github-api-version": "2022-11-28",
      "user-agent": "ai-era-pull-limit",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    throw new Error(`${method} ${path}: HTTP ${String(response.status)} ${await response.text()}`);
  }
  return response.json();
}

interface ApiPull {
  number: number;
  created_at: string;
  author_association: string;
  user: { login: string; type: string } | null;
}

const open: OpenPull[] = [];
for (let page = 1; ; page += 1) {
  const batch = (await github(
    "GET",
    `/repos/${repo}/pulls?state=open&per_page=100&page=${String(page)}`,
  )) as ApiPull[];
  for (const pull of batch) {
    open.push({
      number: pull.number,
      author: pull.user?.login ?? "ghost",
      association: pull.author_association,
      isBot: pull.user?.type === "Bot",
      createdAt: pull.created_at,
    });
  }
  if (batch.length < 100) break;
}

const over = pullsOverLimit(open, { trusted });
for (const pull of over) {
  if (dryRun) {
    console.log(`would close #${String(pull.number)} by ${pull.author}`);
    continue;
  }
  await github("POST", `/repos/${repo}/issues/${String(pull.number)}/comments`, {
    body: closingComment(),
  });
  await github("PATCH", `/repos/${repo}/pulls/${String(pull.number)}`, { state: "closed" });
  console.log(`closed #${String(pull.number)} by ${pull.author}`);
}
console.log(
  `${String(open.length)} open pull request(s), limit ${String(OPEN_PULL_LIMIT)} per contributor: ` +
    `${String(over.length)} over the limit`,
);
