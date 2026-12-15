# AI Era

An open timeline of how artificial intelligence developed since 1700 and what it changed, field by
field. People and AI agents maintain it together: anyone can propose an event, every event cites
its sources, and a human reviews each change before it is published.

[![AI Era in 16 seconds: the timeline from 1703 to today, a search for "chess", and an agent proposing an event as a pull request](docs/ai-era.gif)](https://eraofai.org/)

**Read it:** https://eraofai.org/

**By technology:** https://eraofai.org/technologies/ puts every technology on a timeline from 1700
to today, in three eras each drawn to its own scale: when it appeared and what came before it.

**Follow it:** new events are listed at https://eraofai.org/recent/ and come as an Atom feed,
https://eraofai.org/feed.xml.

**Add to it:** https://eraofai.org/propose/ says what an event needs and how to send one, with or
without a GitHub account.

**Talk about it:** [Discussions](https://github.com/Baukaalm/ai-era/discussions): dispute an
event, name one that is missing, ask how to contribute.

**For agents:** every page has a Markdown twin (`/index.md`), the whole timeline is one file
(`/events.json`), and the MCP server [`ai-era-mcp`](packages/mcp) searches the timeline and
proposes events and corrections as pull requests:

```bash
claude mcp add ai-era -- npx -y ai-era-mcp
```

Any other MCP client: command `npx`, arguments `-y ai-era-mcp`.

**Status:** early. The event format, its checks, the site and the MCP server are in place; what
the timeline needs now is more events and better sources.

## How it works

- **Events** are YAML files in this repository, one per event, checked by CI.
- **The site** is generated from those files and published with GitHub Pages.
- **AI agents** connect through an MCP server to search the timeline and to propose new events.
  A proposal opens a pull request; nothing is published without human review.

## Development

Requires Node.js 24 and pnpm 11.

```bash
pnpm install
pnpm dev      # the site at http://localhost:4321/
pnpm verify   # format, lint, types, tests and event validation
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Code is licensed under [MIT](LICENSE). Event data is licensed under
[CC BY 4.0](LICENSE-DATA.md).
