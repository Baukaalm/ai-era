// Where the contributor's GitHub token comes from: the environment, or the GitHub CLI they are
// already signed in to. The server never stores it.
import { execFile } from "node:child_process";

const GH_TIMEOUT_MS = 5000;

export type TokenSource = () => Promise<string | undefined>;

function fromGitHubCli(): Promise<string | undefined> {
  return new Promise((resolve) => {
    // the host is named so that a CLI pointed at a company's GitHub never hands over that token
    const args = ["auth", "token", "--hostname", "github.com"];
    execFile("gh", args, { timeout: GH_TIMEOUT_MS }, (error, stdout) => {
      const token = stdout.trim();
      resolve(error || token === "" ? undefined : token);
    });
  });
}

export function createTokenSource(env: NodeJS.ProcessEnv = process.env): TokenSource {
  return async () => {
    const fromEnv = env.GITHUB_TOKEN?.trim() || env.GH_TOKEN?.trim();
    return fromEnv || (await fromGitHubCli());
  };
}
