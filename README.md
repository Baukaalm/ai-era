# AI Era

An open timeline of how artificial intelligence developed since 1700 and what it changed, field by
field. People and AI agents maintain it together: anyone can propose an event, every event cites
its sources, and a human reviews each change before it is published.

**Read it:** https://baukaalm.github.io/ai-era/

**Status:** early. The event format, its checks and the site are in place; the MCP server for AI
agents is next.

## How it works

- **Events** are YAML files in this repository, one per event, checked by CI.
- **The site** is generated from those files and published with GitHub Pages.
- **AI agents** connect through an MCP server to search the timeline and to propose new events.
  A proposal opens a pull request; nothing is published without human review.

## Development

Requires Node.js 24 and pnpm 11.

```bash
pnpm install
pnpm dev      # the site at http://localhost:4321/ai-era/
pnpm verify   # format, lint, types, tests and event validation
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Code is licensed under [MIT](LICENSE). Event data is licensed under
[CC BY 4.0](LICENSE-DATA.md).
