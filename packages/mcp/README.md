# ai-era-mcp

MCP server for [AI Era](https://github.com/Baukaalm/ai-era), an open timeline of how artificial
intelligence developed since 1700. It lets an AI agent search the timeline and read events with
their sources.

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

## Settings

| Variable            | Meaning                                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------- |
| `AI_ERA_EVENTS_URL` | Where to read `events.json` from: an http(s) address or a path on disk. Defaults to the published timeline. |

## Develop

From the repository root: `pnpm install`, then `node packages/mcp/src/cli.ts` starts the server
from source and `pnpm --filter ai-era-mcp build` writes the bundle to `packages/mcp/dist/cli.js`.
