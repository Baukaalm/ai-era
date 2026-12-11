# 0001. One Zod schema and one loader for CI, the site and the MCP server

Date: 2026-12-12 · Status: accepted

## Context

The design asked for a single event schema shared by CI, the site and the MCP server, and flagged
a risk: Astro ships its own `astro/zod`, the MCP SDK uses `zod/v4`, and three validators that
drift apart would accept different files. A second, quieter source of drift is the YAML parser:
a YAML 1.1 parser reads an unquoted `2012-09-30` as a timestamp, a YAML 1.2 parser as a string.

## Decision

- The schema is written once with Zod 4 in `packages/schema`. Astro 7 and the MCP SDK both depend
  on Zod 4, so pnpm resolves one copy and the same schema object works in all three places.
- The site does not use Astro's `glob()` loader. Its content collection calls `loadEvents()` from
  `packages/schema`, the same function `pnpm validate` runs, so the parser and the cross-file
  checks are shared too.
- `serializeEvent()` always quotes the date, so a file is read the same way by any YAML parser.

## Consequences

- A file that passes `pnpm validate` cannot fail the site build, and the other way round.
- Upgrading Astro or the MCP SDK to a release built on another major of Zod breaks the sharing.
  The fallback named in the design stands: generate JSON Schema from the Zod schema and validate
  with that in the place that diverged.
