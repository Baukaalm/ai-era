# AI Era

Open timeline of AI progress since 1700. Each event is one YAML file with sources; a static site
renders the timeline; an MCP server lets AI agents search it and propose events as pull requests
that a human reviews. Public repository `github.com/Baukaalm/ai-era`, site https://eraofai.org on
GitHub Pages.

`events/`, `packages/schema`, `site/` and `packages/mcp` exist. The product brief and the design
doc are the owner's and stay outside the repository; decisions that outlive a task are in
`docs/adr/`.

## Commands

```bash
pnpm install
pnpm dev      # the site at http://localhost:4321/
pnpm verify   # prettier + eslint + tsc + astro check + vitest + event validation: the definition of done
pnpm format   # fix what format:check reports
pnpm links --all   # open every source URL; needs the network, so it stays out of verify
pnpm og       # redraw site/public/og.png, the link preview card, after a batch of events; needs Chrome
```

## Layout

- `packages/schema` is the single source of truth for the event schema, the domain list and the
  list of technologies. CI, the site and the MCP server import it; a validation rule lives there
  and nowhere else.
- `events/<year>/<id>.yaml` follows the canonical form written by `serializeEvent`; Prettier
  skips the folder.
- `site/` is Astro with hand-written CSS in `site/src/styles/global.css`. Its only client script
  is the inline one in `site/src/layouts/Base.astro` (theme switch, mark of the decade on screen,
  the open page's link in view in a row of words on a phone, the name of the stroke under the
  pointer, on the time strip and on every lane of the map of technologies, the search field above
  a list of events, which that script also unhides); every page works without it. The one loaded script is the GoatCounter visit counter
  (`eraai.goatcounter.com`, no cookies); dashboard access is the owner's.
  Build every internal link with `href()` from `site/src/lib/timeline.ts`: it follows the base
  path, so the site survives a move under a prefix.
- A list of events (`site/src/components/Timeline.astro`) shows an entry in three lines: the date
  and domains, the title, the first line of the paragraph, and what the event's page adds (its
  sources and related events, counted). The whole paragraph stays in the HTML, cut by CSS: the
  search reads it.
- Every page has a Markdown twin at its address plus `index.md`, written by
  `site/src/lib/markdown.ts` from the same events; `llms.txt`, `robots.txt` and `sitemap.xml` are
  endpoints in `site/src/pages`. A new kind of page gets its twin in the same change.
- `/recent/` and `/feed.xml` (Atom) list the last 30 events by the commit that added each file
  (`site/src/lib/recent.ts`, dates from `readAddLog`): they need the full git history, and say so
  in a build without it. `/propose/` and its twin are written from `site/src/lib/propose.ts`.
- `/anniversaries/` lists the round anniversaries of the twelve months after the day of the build:
  every fifth year since an event, dated as its sources date it, to a day, a month or a year
  (`anniversaries` in `site/src/lib/anniversaries.ts`). `/year/<year>/` lists the events of one
  year from four events on (`yearPages` in `site/src/lib/year.ts`). Both have their Markdown twin
  and stand in the sitemap; the foot of every page links the anniversaries and llms.txt names both.
  The sitemap gives a page `lastmod` from the commit that changed the files behind it last
  (`getLastChanged` in `site/src/lib/timeline.ts`), and leaves the date out without a history.
- `/technologies/` is the map of technologies: one lane per technology, a stroke per event and a
  rule from the first event to the last, drawn by `site/src/components/TechnologyMap.astro` from
  `technologyRows` in `site/src/lib/technologies.ts`. Its scale is the years of the strip in three
  eras, each drawn to its own (`site/src/lib/scale.ts`): on one line the strokes since 2010, where
  most of them stand, were a few pixels wide. A stroke of the last two years is dashed. The list
  under the map leads from the first event of each technology to its latest one. Under 56rem, on a
  tablet or a phone, the map stands alone: each row carries the text of that list
  (`TechnologyDetails.astro`) under its lane, with the years of that lane's rule under the lane
  and only the guides of the eras drawn, since the guides of the whole map would cross the names
  there.
  `/technologies/<id>/` lists the events of one technology, oldest first. The pages of technologies
  carry no row of domains: a technology's page has the row of technologies in its place
  (`[data-technologies-nav]`), and the map its lanes. The link to the map
  stands in the head of every page, marked open on the map itself. A row of words is one line
  that moves sideways on a phone (`47.999rem` and under), where the script keeps the open page's
  link in view; from `22.5rem` to `30rem` the links of the head are set as small as a note, to stand
  on one line with the name and the two icons, and on a phone narrower than `22.5rem` they take a
  line of their own.
- `site/public/96266e5abd77b68820d4e10758c3e026.txt` is the site's IndexNow key: search engines read it to accept the
  list of changed addresses sent to `api.indexnow.org`. Keep the file and its name.
- `site/test/site.test.ts` builds the site twice, from fixtures and from `events/`, and reads the
  built HTML: add a check there for anything a visitor must see.
- `packages/mcp` is the npm package `ai-era-mcp`: a stdio MCP server that reads the site's
  `events.json` (shape in `packages/schema/src/feed.ts`) and proposes events through the GitHub
  REST API (`src/github.ts`, plain `fetch`). Its tests drive it through a real MCP client, in
  memory and over stdio, with GitHub played by a fake in `src/propose.test.ts`; `build.ts`
  bundles it, with the schema inlined, into `dist/`.
- A pull request opened by the server carries `AGENT_MARKER` (`packages/mcp/src/propose.ts`) in
  its description; `.github/workflows/label-agent-pr.yml` reads that line and adds the label
  `agent-proposed`. Change the marker in both places at once. The workflow starts on
  `workflow_run` because GitHub blocks `pull_request_target` in public repositories by default.
- `scripts/` run as plain `node scripts/<name>.ts` and import `packages/schema` by relative path.
- Workflows that write to pull requests or issues (`label-agent-pr`, `limit-pull-requests`,
  `links`) run the main branch's code only. `limit-pull-requests` closes a contributor's fourth
  open pull request (`scripts/lib/pull-limit.ts`); `links` opens every source once a week and
  keeps one issue labelled `dead-source`; start it by hand with `fixture` to see the issue appear.
- `packages/mcp/server.json` is the listing for the MCP registry; a test keeps its name and
  version equal to `package.json`.
- `.claude/skills` and `.claude/agents` are vendored from the owner's workspace and overwritten on
  sync: change them there.

## Conventions

- TypeScript stays on 6.x: typescript-eslint and `@astrojs/check` do not accept 7 yet.
- Relative imports carry the `.ts` extension, so scripts run as `node script.ts` with no build.
- Code, event content, README and CONTRIBUTING are in English; briefs and design docs are in
  Russian, the owner's working language.
- An event `id` equals its file name and its URL, and stays fixed for life: correct an event by
  editing the file in place.
- `date` is the day the event first became public (CONTRIBUTING): a paper by the day its preprint
  was posted, not by the journal issue that printed it later; a release by the day it was released.
- `related` reads both ways on the site (`relatedTo` in `site/src/lib/timeline.ts`): a page lists
  the events it names and the events that name it. Write a link once, in the newer event.
- `related_why` says in one line why an event is tied to a related one, keyed by that event's
  id. Like the link it is written once and shown on both pages (`whyRelated`), so it is worded to
  read from either end: a fact that ties the two, both named, no "this paper", no praise. Every
  link on the timeline has one; the event's page shows it in the list of related events, and the
  time strip does not (a sentence over the strokes hid the drawing). Optional in the schema: a
  link without a reason is shown as before.
- `primary: true` on a source marks the thing itself: the paper, the patent, the law, the
  announcement, the letter, the book, or the record of the museum or archive that holds the
  object. A source without the mark is an account of the event, and only `true` is taken for the
  mark (ADR 0004). `hasPrimarySource` in `packages/schema` says whether an event has one;
  `/propose/` counts such events (`sourceProgress` in `site/src/lib/propose.ts`), the front page
  does not, and an event's page and its Markdown twin mark the source. `ai-era-mcp` takes the mark
  in a proposal and carries it through an edit.
- A page's `<title>` carries the words it is looked for by: the front page and the pages of fields
  and technologies name the history of artificial intelligence (`domainTitle`, `technologyTitle` in
  `site/src/lib/structured.ts`). An event's description is the opening of its paragraph, cut at a
  whole word to the length a search result shows (`lead` in `site/src/lib/format.ts`); the
  paragraph stays whole on the page.
- `technologies` names the one to three lines of development an event belongs to
  (`TECHNOLOGIES` in `packages/schema`): a method, a machine or a system of that kind. An event
  that belongs to none, a law, a novel or a company, leaves the key out. So does an event that only
  reacts to a technology, such as a report, a market collapse, an accident or a hoax. A technology's
  page reads from its first event, so the head of a lane is a claim: check it against the sources
  before an event is added there (ADR 0003). The lanes order themselves by the date of their first
  event.
- Event text is plain text end to end: the site escapes it, source URLs are `http(s)` only.
- The site's look is its own: graphite on off-white (`#111` on `#fafafa`, dark `#f0f0f0` on
  `#121212`), no accent colour, no UI kit, no CSS framework. Two self-hosted faces from
  `@fontsource-variable`: Space Grotesk for all text, Geist Mono for years and dates;
  `scripts/og-image.ts` and `site/public/favicon.svg` use the same. Their faces are
  written in `site/src/layouts/Base.astro` with `font-display: optional` and the latin files preloaded:
  a page is drawn once and does not rewrap when a face arrives. Its one ornament is the time
  strip
  (`site/src/components/TimeStrip.astro`): 1700 to today drawn to scale, one stroke per event.
  Its strokes rise once per visit, in CSS alone: no animation or drawing library. On an event's
  page its thread is drawn over the strokes: a rule to the related events, each with its year. The
  map of technologies draws the same strokes, one lane per technology, with the same script, on its
  own scale.
- Agents propose, humans publish: every write path ends in a pull request.

## Boundaries

Ask the owner before:

- adding or removing a dependency;
- changing the event schema, the domain list, the list of technologies or an MCP tool contract
  (public API once published);
- touching `.github/workflows`, above all anything on `pull_request_target`;
- `git add`, `commit`, `push`: the owner makes the commits;
- publishing to npm or changing the Pages deployment.

## Workflow

Decisions in `docs/adr/`. Briefs, designs and the owner's task list stay outside the repository
and are never committed here. Work is done when `pnpm verify` is
green and every acceptance criterion of the slice has evidence: a test, a request and its
response, or a screenshot.
