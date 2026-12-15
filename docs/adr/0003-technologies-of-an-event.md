# 0003. The technologies of an event are an optional list beside `domains`

Date: 2026-12-15 · Status: proposed

## Context

The owner asked for a map of technologies: when each one appeared on the timeline and what came
before it, as in "ChatGPT, then agents, and what there was before them".

`domains` cannot draw it. They are fields, the parts of life an event changed, not lines of
development, and 128 of 241 events stood in two or three of them at once. The graph of `related`
links cannot draw it either: one connected component held 172 events. The lines have to be named.

## Decision

- A list `TECHNOLOGIES` in `packages/schema/src/technologies.ts`, like `DOMAINS`: an id, a label
  and a one-sentence description.
- An optional field `technologies` on an event: one to three ids of that list, none repeated. An
  event that belongs to no technology, a law, a novel or a market event, leaves the key out.
- `serializeEvent` writes the list after `domains`. `events.json` carries it, and `schema_version`
  stays 1, since a field was added and none changed meaning.
- `/technologies/` draws one lane per technology, a stroke per event and a rule from the first event
  to the last, with the lanes in the order of their first event. Each technology has a page that
  lists its events oldest first, with its events lit on the strip. Both kinds of page have a
  Markdown twin, stand in the sitemap and in `llms.txt`.
- On a technology's page a row of words, like the row of fields, links every technology; every
  other page but the map carries one line to the map, whose lanes are that row. An event's page
  links the technologies it names.

Rejected: deriving the lines from `related` (one knot, no lines); requiring every event to name a
line (it would stretch "technology" over laws and novels, or force the neutral word "line" on a page
about tools); a folder of files that list the ids of a technology's events (a contributor classifies
an event where the event is written, and the list is checked with the event).

## Consequences

- The first classification of the timeline is a first pass for the owner to review: 177 of 244
  events name a technology, 67 belong to none.
- The first event of a lane is what a reader sees as the beginning of that technology. The
  description of a technology says what it is, not where it began; where a lane starts is a fact
  about the timeline, to be checked against sources before an event is added to its head.
- `ai-era-mcp` does not yet read or write the field: its tools do not return it and `propose_edit`
  cannot change it. An edit that is built from the published copy of an event keeps the field
  (`fromFeed` carries it). Giving the tools the field changes their contract and needs the owner's
  go-ahead.
- No test asks a new event to name its technologies yet. Until the MCP server can send the field,
  such a test would fail the pull requests of agents on the published version.
  `scripts/coverage.test.ts` checks only that every technology has at least two events: a lane is
  a line, and a line needs two points.
- Adding or removing a technology changes a public list, like the domains: the owner decides.

## Amendment, 15 December 2026: the map has its own scale, and the rule for the field is sharper

The first map drew its lanes on the scale of the time strip, 1700 to today as one line. There the
years since 2010, which hold most of the strokes of the map, took about five percent of the width:
the lane of neural networks packed 43 of its strokes into 36 pixels on a desktop screen and 16 on a
phone,
and a reader could not point at one of them. The strip keeps its true scale, where the crowd at the
right end is the point. The map answers another question, when each technology appeared and what
came before it, and for it the scale is the same years in three eras, 1700 to 1940, 1940 to 2010
and 2010 to today, each drawn to its own scale and named by its years over the lanes
(`site/src/lib/scale.ts`). A reader can no longer compare the length of a rule across two eras; the
names of the eras say so.

The same pass made the rule for `technologies` explicit and applied it to the first classification.
An event belongs to a technology if it created, demonstrated or materially changed that technology.
An event that only reacts to one belongs to none: a report, a market collapse, an accident, a
scandal, a sale, a hoax. Fifteen events lost a technology. Nine on that rule, among them the Turk,
the ALPAC report, the collapse of the Lisp machine market and the Uber fatality. Six because the
field was not their line: SNARC and Pearl's networks are neural and probabilistic, and the proofs
of 2024 to 2026 kept to reasoning alone, leaving the lane of language. Ten events were added where a
lane had a gap: Audrey for speech recognition, BDI agents, XGBoost, PPO, the H100, Whisper, ReAct,
function calling, Segment Anything and Waymo's 100,000 weekly rides.

The timeline adds events as they happen, and one of the last two years has had less time to be
judged than the rest. On the map their strokes are dashed, so that a reader sees which strokes may
still move. The rule lives in `scale.ts`, not in the schema: no field was added.
