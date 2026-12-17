# 0004. A primary source is marked with `primary: true` on its source

Date: 2026-12-18 · Status: accepted

## Context

CONTRIBUTING asks that an event rest on a primary source, the paper, the law or the announcement
itself, or on two independent secondary ones, and lets Wikipedia stand alone only where nothing
primary is online. A file does not say which of its sources is which, so the rule cannot be
checked and a reader cannot tell the original from an account of it. On 2026-12-18, 208 of 254
events cited Wikipedia and 52 nothing else, while over a hundred already linked a paper, a patent
or a law. The first reaction to the timeline on Hacker News doubted its sourcing.

`sources` is public: `events.json` publishes it, the MCP server `ai-era-mcp` reads and writes it.

## Decision

- A source may carry `primary: true`, and nothing else is taken for the mark. A source without
  the key is an account of the event.
- The mark goes on the thing itself: the paper, the patent, the law, the announcement, the letter,
  the book, or the record of the museum or archive that holds the object. It does not go on an
  encyclopaedia article, a retrospective page or a report by a third party.
- An event rests on a primary source when at least one of its sources carries the mark
  (`hasPrimarySource`). `/propose/` counts such events, and an event's page and its Markdown twin
  mark the source. The front page does not count them: the owner sent the count off it on the day
  of the decision.
- `events.json` carries the field as it is; `schema_version` stays 1, since a field was added and
  none changed meaning.
- `ai-era-mcp` 0.4.0 takes the mark in `propose_event` and `propose_edit` and carries it through an
  edit built from a published copy of an event.

Rejected: a field on the event rather than on a source, which could not say which link is the
original; a kind on every source (`primary`, `secondary`, ...), which would force a judgement on
sources that have none and change every existing file.

## Consequences

- Sources without the mark stay valid and are shown as before; the mark is added one event at a
  time, by people or by agents through `propose_edit`.
- `ai-era-mcp` 0.3.0 and older do not know the field. They read events as before, but an edit
  proposed through them that falls back to the published copy of an event drops the marks, and the
  pull request shows that as removed lines. The package needs a release that carries the field.
- The count on `/propose/` measures the sourcing of the timeline and starts low; showing it there,
  where the ways to contribute are, is what invites the contribution.
