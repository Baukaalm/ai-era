# 0002. The reason of a link is an optional field beside `related`

Date: 2026-12-14 · Status: accepted

## Context

`related` lists the ids of other events and says nothing about why they are tied. A reader of
"Zuse completes the Z3" sees "Leibniz sets out binary arithmetic" among its related events and has
to guess the connection; the owner asked twice. The reason has to be written down with the link.

`related` is public: `events.json` publishes it as a list of ids, the MCP server `ai-era-mcp`
reads and writes it, and a Chinese edition is built from the same files.

## Decision

- A new optional field `related_why`: a map from an id in `related` to one line of plain text,
  at most 160 characters. `related` keeps its shape.
- A reason may only be given for an id listed in `related`; the schema rejects any other key.
- Like the link, the reason is written once, in the event that names the other, and the site
  shows it on both pages. It is therefore worded to read from either end.
- `events.json` carries the field as it is; `schema_version` stays 1, since a field was added and
  none changed meaning.

Rejected: turning `related` into a list of `{ id, why }`. It reads better in YAML and breaks every
reader of `events.json` and every published version of the MCP server.

## Consequences

- Links without a reason stay valid and are shown as before; reasons can be added one event at a
  time, by people or by agents through `propose_edit`.
- `ai-era-mcp` 0.2.0 and older do not know the field. They read events as before, but an edit
  proposed through them that falls back to the published copy of an event drops its reasons, and
  the pull request shows that as removed lines. The package needs a release that carries the field.
- `serializeEvent` writes the reasons in the order of the links they explain.
