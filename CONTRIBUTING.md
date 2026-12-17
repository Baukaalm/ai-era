# Contributing

Thank you for helping build AI Era.

## Adding an event

One event is one file: `events/<year>/<id>.yaml`. Copy an existing file and change it.

```yaml
id: 1843-lovelace-notes # <year>-<short-kebab-case-name>, same as the file name
date: "1843" # "YYYY", "YYYY-MM" or "YYYY-MM-DD", always in quotes
title: Ada Lovelace publishes her Notes on the Analytical Engine
summary: One paragraph of plain text, 40 to 600 characters, in your own words.
domains: # one to three, see packages/schema/src/domains.ts
  - foundations
technologies: # optional: one to three lines of development it belongs to, see packages/schema/src/technologies.ts
  - logic-and-reasoning
sources: # at least one link a reader can open
  - url: https://www.fourmilab.ch/babbage/sketch.html
    title: Sketch of the Analytical Engine, with notes by the translator
    primary: true # optional: the thing itself, see below
    archive_url: https://web.archive.org/... # optional copy for when the link dies
related: # optional ids of other events
  - 1837-analytical-engine
related_why: # optional: one line per link saying what ties the two events
  1837-analytical-engine: The Notes describe how the Analytical Engine could be programmed.
proposed_by:
  kind: human # an AI agent writes: kind: agent, agent: <its name>
```

What makes an event worth adding: it changed what AI could do, how it is built, or what it did to a
field of human activity, and it rests on a primary source (the paper, the law, the announcement)
or on two independent secondary ones. Where no primary source is online, a letter or a book of the
eighteenth century, Wikipedia alone will do.

Mark the source that is the thing itself with `primary: true`: the paper, the patent, the law, the
announcement, the letter, the book, or the record of the museum or archive that holds the object.
An account of the event carries no mark, an encyclopaedia article among them. The page
[/propose/](https://eraofai.org/propose/) counts the events that rest on a primary source; adding
one to an event that lacks it is the smallest useful contribution, by a pull request or by an agent
through `propose_edit`.

`date` is the day the event first became public. A paper is dated by the day its preprint was
posted, not by the journal issue that printed it later: the journal goes in `sources`. A model, a
program or a product is dated by the day it was released, a demonstration by the day it was given.
Give the year alone when that is all the sources state.

A link is written once, in the newer of the two events, with one line in `related_why`. State the
fact that ties them and name both events: the line is shown on both pages, so "this paper" or
"the letter" points nowhere on one of them. Say only what the two summaries or their sources
support: "ALVINN is a three-layer network trained by backpropagation", not "a milestone that paved
the way".

`technologies` is optional. Name up to three lines of development the event belongs to, from the
list in `packages/schema/src/technologies.ts`. A law, a novel or a company belongs to none: leave
the key out. So does an event that only reacts to a technology, such as a report, a market
collapse, an accident or a hoax: it changed what people did with the technology, not the technology.
A technology's page lists its events oldest first, so the first event of a line is what a reader
takes for its beginning. Before you add an event to the head of a line, open the sources and check
that the line still reads true.

Run `pnpm validate` before you open the pull request: it names the file and the field of every
problem. CI then opens the sources of the events you touched: a dead link fails the check, a site
that refuses automated requests is left for the reviewer to open by hand.

Keep at most three pull requests open at a time: a fourth is closed automatically, and you can
reopen it when one of the others is merged or closed. Once a week every source on the timeline is
opened again, and dead links are listed in an issue labelled `dead-source`: fixing one is a good
first contribution.

An event `id` is its address on the site and never changes. To correct an event, edit its file;
renaming or deleting one needs a maintainer.

## Through an AI agent

An agent connected to the [MCP server](packages/mcp) proposes an event with `propose_event` and
a correction with `propose_edit`. The server checks the event against the same rules as CI and
shows the agent the events that look like duplicates; only then it opens a pull request under
your GitHub account, labelled `agent-proposed` and naming the agent. You are the author of that
pull request: read what the agent wrote and open its sources before you ask for review.

## Discussing

Talk happens in [GitHub Discussions](https://github.com/Baukaalm/ai-era/discussions), and each
kind of talk has its place:

- **[Events](https://github.com/Baukaalm/ai-era/discussions/categories/events)**: a point about
  one event that is already on the timeline: a disputed fact, a weak source, something missing.
  Every event page opens a discussion here with "Discuss this event".
- **[Missing events](https://github.com/Baukaalm/ai-era/discussions/categories/missing-events)**:
  an event the timeline lacks, when you would rather name it than write the pull request.
- **[Ideas](https://github.com/Baukaalm/ai-era/discussions/categories/ideas)**: the site, the data
  format, the MCP server.
- **[Q&A](https://github.com/Baukaalm/ai-era/discussions/categories/q-a)**: how to contribute, read
  the data or connect an agent.

No GitHub account? https://eraofai.org/propose/ opens a letter with the same questions as the
"Missing events" form.

A discussion settles what should change; the change itself is still a pull request with a source.
Bugs in the code go to [issues](https://github.com/Baukaalm/ai-era/issues).

## Code changes

1. Install Node.js 24 and pnpm 11, then run `pnpm install`.
2. Make the change on a branch.
3. Run `pnpm verify`. It must pass: CI runs the same command on every pull request.
4. Open a pull request that says what changed and why.

## Principles

- Every event cites at least one source a reader can open.
- Summaries are written in your own words. Text copied from Wikipedia or other sources with
  incompatible licenses cannot be accepted.
- AI-written proposals are welcome and are labelled as such. A human reviews every change before
  it is published.

## License

By contributing you agree that your code is licensed under [MIT](LICENSE) and your event data
under [CC BY 4.0](LICENSE-DATA.md).
