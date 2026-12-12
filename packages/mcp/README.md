# ai-era-mcp

MCP server for [AI Era](https://eraofai.org/), an open timeline of how artificial
intelligence developed since 1700. It lets an AI agent search the timeline, read events with
their sources, and propose a new event or a correction as a pull request that a person reviews.

## Use

The server speaks MCP over stdio. Add it to your client:

```json
{
  "mcpServers": {
    "ai-era": { "command": "npx", "args": ["-y", "ai-era-mcp"] }
  }
}
```

Claude Code: `claude mcp add ai-era -- npx -y ai-era-mcp`.

## Tools

| Tool            | Arguments                                                                     | Returns                                                                                      |
| --------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `search_events` | `query?`, `domain?`, `year_from?`, `year_to?`, `limit?` (1 to 50, default 20) | `{ total, returned, events[] }`; with words the best match comes first, otherwise the oldest |
| `get_event`     | `id`                                                                          | the event, or `{ error: "not_found" }`                                                       |
| `list_domains`  | none                                                                          | the domains with descriptions and event counts                                               |

An event carries `id`, `date`, `title`, `summary`, `domains`, `sources`, `related`, `proposed_by`
and `url`, the address of its page.

The server reads the timeline's `events.json` once per session and searches it in memory. When
the file cannot be read, a tool answers `{ error: "timeline_unavailable" }` with the reason, and
the next call tries again.

## Proposing

| Tool            | Arguments                                                                                                               | Returns                               |
| --------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `propose_event` | `event` (`id`, `date`, `title`, `summary`, `domains`, `sources`, `related?`), `agent_name`, `rationale`, `confirm_new?` | `{ pr_url, pr_number, path, branch }` |
| `propose_edit`  | `id`, `patch` (any of `date`, `title`, `summary`, `domains`, `sources`, `related`), `agent_name`, `rationale`           | `{ pr_url, pr_number, path, branch }` |

A proposal never changes the timeline. It opens a pull request in
[Baukaalm/ai-era](https://github.com/Baukaalm/ai-era) from a branch of your fork (the server makes
the fork on first use), marked `agent-proposed` and naming the agent; a maintainer reads the
sources and decides.

The event is checked before anything is sent. A proposal that would not pass comes back as an
error and no pull request is opened:

| `error`              | Meaning                                                                                                                                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `validation`         | The event breaks the format; `field` and `message` name the first problem, `problems` lists all of them.                                                                                                       |
| `possible_duplicate` | `candidates` lists events that cite the same source or lie close in time and field, or an open pull request for the same event. Read them; if yours is a different event, call again with `confirm_new: true`. |
| `no_token`           | The server has no GitHub token. The answer carries the checked `yaml` and its `path`, so a person can open the pull request by hand.                                                                           |
| `not_found`          | `propose_edit` only: no event has this id.                                                                                                                                                                     |
| `github`             | GitHub refused; `message` says why.                                                                                                                                                                            |

### GitHub access

The pull request is opened under your GitHub account. The server takes a token from
`GITHUB_TOKEN`, then `GH_TOKEN`, then from the GitHub CLI if you are signed in (`gh auth login`).
A fine-grained token needs access to your fork with **Contents** and **Pull requests** set to
read and write; a classic token needs `public_repo`. The token is sent to `api.github.com` and
nowhere else.

## Settings

| Variable            | Meaning                                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------- |
| `AI_ERA_EVENTS_URL` | Where to read `events.json` from: an http(s) address or a path on disk. Defaults to the published timeline. |
| `GITHUB_TOKEN`      | The token proposals are sent with. Without one the server asks the GitHub CLI.                              |
| `AI_ERA_REPO`       | The repository proposals go to, as `owner/name`. Defaults to `Baukaalm/ai-era`.                             |

## Develop

From the repository root: `pnpm install`, then `node packages/mcp/src/cli.ts` starts the server
from source and `pnpm --filter ai-era-mcp build` writes the bundle to `packages/mcp/dist/cli.js`.
