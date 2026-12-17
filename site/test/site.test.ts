// End-to-end checks of the published site: build it and read the files a visitor is served.
// The site renders without script, so the built HTML is exactly what the browser shows.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { parse, type HTMLElement } from "node-html-parser";
import { TECHNOLOGIES, TECHNOLOGY_IDS } from "@ai-era/schema";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { isRecent, mapScale, positionOnMap } from "../src/lib/scale.ts";

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.join(here, "..");
const repoRoot = path.join(siteDir, "..");
const BASE = "/";
const REPO = "https://github.com/Baukaalm/ai-era";

let fixtureSite: string;
let realSite: string;

/** The variables Vitest puts into process.env would override the site's own base path and mode. */
function buildEnvironment(): NodeJS.ProcessEnv {
  const inherited = Object.entries(process.env).filter(
    ([name]) =>
      !["BASE_URL", "MODE", "DEV", "PROD", "SSR", "NODE_ENV"].includes(name) &&
      !name.startsWith("VITEST"),
  );
  return Object.fromEntries(inherited);
}

async function build(outDir: string, eventsRoot?: string): Promise<void> {
  await run("pnpm", ["exec", "astro", "build", "--outDir", outDir], {
    cwd: siteDir,
    env: { ...buildEnvironment(), ...(eventsRoot ? { AI_ERA_EVENTS_ROOT: eventsRoot } : {}) },
  });
}

async function page(site: string, route: string): Promise<HTMLElement> {
  return parse(await readFile(path.join(site, route, "index.html"), "utf8"));
}

/** Every stylesheet of a built site, as the browser is served them. */
async function styles(site: string): Promise<string> {
  const assets = path.join(site, "_astro");
  const sheets = (await readdir(assets)).filter((name) => name.endsWith(".css"));
  return (await Promise.all(sheets.map((name) => readFile(path.join(assets, name), "utf8")))).join(
    "\n",
  );
}

const text = (element: HTMLElement | null | undefined): string => element?.text.trim() ?? "";
const ids = (root: HTMLElement): (string | undefined)[] =>
  root.querySelectorAll(".entry").map((entry) => entry.getAttribute("data-event"));

beforeAll(async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "ai-era-site-"));
  fixtureSite = path.join(temp, "fixture");
  realSite = path.join(temp, "real");
  // one after the other: both builds share Astro's cache folder
  await build(fixtureSite, path.join(here, "fixtures"));
  await build(realSite);
}, 180_000);

afterAll(async () => {
  await rm(path.dirname(fixtureSite), { recursive: true, force: true });
});

describe("the timeline (brief, criterion 2)", () => {
  it("keeps an entry to three lines and says what its page holds beyond them", async () => {
    const home = await page(fixtureSite, "");
    // sources and related events are what the list leaves for the event's page
    expect(home.querySelectorAll(".entry [data-inside]").map((inside) => text(inside))).toEqual([
      "1 source · 1 related event",
      "2 sources · 1 related event",
      "1 source",
    ]);
    // related events are counted over the whole timeline, also where the list shows one domain
    const vision = await page(fixtureSite, "domain/vision");
    expect(vision.querySelectorAll(".entry [data-inside]").map((inside) => text(inside))).toEqual([
      "1 source",
    ]);
    // the paragraph stays whole in the page and is cut on screen, two lines on a phone
    const css = await styles(fixtureSite);
    expect(css).toMatch(/\.entry__summary\{[^}]*-webkit-line-clamp:1/);
    // an entry is a grid, and the search hides entries with the attribute: it must still hide them
    expect(css).toMatch(/\.entry\[hidden\]\{display:none\}/);
    expect(css).toMatch(/@media \(width<=44rem\)\{.*\.entry__summary\{[^}]*-webkit-line-clamp:2/s);
  });

  it("lists events oldest first", async () => {
    const home = await page(fixtureSite, "");
    expect(ids(home)).toEqual(["1950-turing-test", "1956-dartmouth-workshop", "2012-alexnet"]);
  });

  it("shows the date, the title, the domains and the paragraph of every event", async () => {
    const home = await page(fixtureSite, "");
    const shown = home.querySelectorAll(".entry").map((entry) => ({
      date: text(entry.querySelector(".entry__date")),
      datetime: entry.querySelector("time")?.getAttribute("datetime"),
      title: text(entry.querySelector(".entry__title a")),
      link: entry.querySelector(".entry__title a")?.getAttribute("href"),
      domains: entry.querySelectorAll("[data-domain]").map((domain) => text(domain)),
      summary: text(entry.querySelector(".entry__summary")),
    }));
    expect(shown).toEqual([
      {
        date: "October 1950",
        datetime: "1950-10",
        title: "Turing proposes the imitation game",
        link: `${BASE}events/1950-turing-test/`,
        domains: ["Foundations"],
        summary:
          "Alan Turing asks whether machines can think and replaces the question with a test based on conversation.",
      },
      {
        date: "1956",
        datetime: "1956",
        title: "The Dartmouth workshop names the field",
        link: `${BASE}events/1956-dartmouth-workshop/`,
        domains: ["Foundations", "Policy & safety"],
        summary:
          "A summer workshop at Dartmouth College gathers researchers under a new name, artificial intelligence.",
      },
      {
        date: "30 September 2012",
        datetime: "2012-09-30",
        title: "AlexNet wins ImageNet & starts the deep learning boom",
        link: `${BASE}events/2012-alexnet/`,
        domains: ["Vision", "Learning"],
        summary:
          "A deep network wins the ImageNet challenge with an error of 15 < 26 percent & convinces the field to switch.",
      },
    ]);
  });

  it("offers a jump to every decade of the list", async () => {
    const home = await page(fixtureSite, "");
    const jumps = home.querySelectorAll("nav.years ol a").map((link) => ({
      href: link.getAttribute("href"),
      label: text(link),
    }));
    expect(jumps).toEqual([
      { href: "#1950s", label: "1950s" },
      { href: "#2010s", label: "2010s" },
    ]);
    expect(home.querySelectorAll(".decade").map((decade) => decade.getAttribute("id"))).toEqual([
      "1950s",
      "2010s",
    ]);
    // a domain page lists only the decades it has events in
    const vision = await page(fixtureSite, "domain/vision");
    expect(vision.querySelectorAll("nav.years ol a").map((link) => text(link))).toEqual(["2010s"]);
  });

  it("draws one stroke per event on the time strip, placed to scale", async () => {
    const home = await page(fixtureSite, "");
    const strokes = home.querySelectorAll("[data-strip] a").map((stroke) => ({
      link: stroke.getAttribute("href"),
      left: Number(/left:([\d.]+)%/.exec(stroke.getAttribute("style") ?? "")?.[1]),
    }));
    expect(strokes.map((stroke) => stroke.link)).toEqual([
      `${BASE}events/1950-turing-test/`,
      `${BASE}events/1956-dartmouth-workshop/`,
      `${BASE}events/2012-alexnet/`,
    ]);
    const [turing = 0, dartmouth = 0, alexnet = 0] = strokes.map((stroke) => stroke.left);
    // 6 years apart, then 56: the gaps on the strip keep that proportion
    expect((alexnet - dartmouth) / (dartmouth - turing)).toBeGreaterThan(8);
    expect(alexnet).toBeLessThan(100);
    // the strip repeats links of the list, so it stays out of the keyboard and screen-reader path
    expect(home.querySelector("[data-strip]")?.getAttribute("aria-hidden")).toBe("true");
    expect(home.querySelectorAll('[data-strip] a:not([tabindex="-1"])')).toHaveLength(0);
  });

  it("lets the strokes of the strip rise once per visit, left to right", async () => {
    for (const route of ["", "events/2012-alexnet", "domain/vision"]) {
      // each stroke knows its place on the scale: the stylesheet turns it into a delay
      for (const stroke of (await page(fixtureSite, route)).querySelectorAll("[data-strip] a")) {
        expect(stroke.getAttribute("style"), route).toMatch(/^left:([\d.]+)%;--at:\1$/);
      }
    }
    const css = await styles(fixtureSite);
    // never for a reader who asked for less motion, and only on the first page of a visit
    expect(css).toMatch(
      /@media \(prefers-reduced-motion:no-preference\)\{[^@]*:root:not\(\[data-drawn\]\) \.strip__tick\{/,
    );
    const script = text(
      (await page(fixtureSite, "")).querySelector("head script:not([src]):not([type])"),
    );
    expect(script).toContain('sessionStorage.getItem("drawn")');
  });

  it("names the stroke under the pointer with a script that leaves the page whole", async () => {
    for (const route of ["", "events/2012-alexnet", "domain/vision"]) {
      const html = await page(fixtureSite, route);
      // the script reads the date and title of a stroke from its title
      expect(
        html.querySelectorAll("[data-strip] a").map((stroke) => stroke.getAttribute("title")),
        route,
      ).toEqual([
        "October 1950: Turing proposes the imitation game",
        "1956: The Dartmouth workshop names the field",
        "30 September 2012: AlexNet wins ImageNet & starts the deep learning boom",
      ]);
      // the link over the strip and the name are added by the script, never built in
      expect(html.querySelector(".strip__go, .strip__label"), route).toBeNull();
      const script = text(html.querySelector("head script:not([src]):not([type])"));
      expect(script, route).toContain('go.className = "strip__go"');
    }
    const css = await styles(fixtureSite);
    // a finger drags along the strip without stopping the page from scrolling
    expect(css).toMatch(/\.strip__go\{[^}]*touch-action:pan-y/);
    expect(css).toMatch(/\.strip__label\{[^}]*text-overflow:ellipsis/);
  });

  it("keeps what a regression pass of the site found (14 December 2026)", async () => {
    const home = await page(fixtureSite, "");
    const script = text(home.querySelector("head script:not([src]):not([type])"));
    const css = await styles(fixtureSite);
    // a page opened at an anchor goes to it again once its fonts are in: the lines wrap anew
    expect(script).toContain("document.fonts.ready");
    expect(script).toContain("scrollIntoView");
    // one decade is marked at a time: the stylesheet's own mark steps back when the script runs
    expect(script).toContain('rail.dataset.marked = ""');
    expect(css).toContain(".years ol:not([data-marked]) a:target-current");
    // a tablet's strip takes the sparse set of years, as a phone's does: a year is too wide there
    expect(css).toMatch(
      /@media \(width<=64rem\)\{[^@]*\.strip__year:not\(\.strip__year--narrow\)\{display:none\}/,
    );
    // the name of the site stays on one line on the smallest phone, where the links of the head
    // take a line of their own
    expect(css).toMatch(/\.head__name\{[^}]*white-space:nowrap/);
  });

  it("leads to the map of technologies from the head of every page, and nowhere twice", async () => {
    // the map is one of the site's own pages: its link stands in the head, where a reader looks
    // for them. A quiet line under the fields carried it alone, at the size of a note.
    for (const route of [
      "",
      "events/1950-turing-test",
      "domain/vision/",
      "technologies/computer-vision",
      "technologies/",
      "recent/",
      "propose/",
    ]) {
      const document = await page(fixtureSite, route);
      const link = document.querySelector('.head__links a[href$="technologies/"]');
      expect(text(link), route).toBe("Technologies");
      // marked as open on the map itself, as "All" is on the whole timeline
      expect(link?.hasAttribute("aria-current"), route).toBe(route === "technologies/");
      expect(document.querySelector(".views"), route).toBeNull();
    }
    // a link of the head has the height of a thumb: its box takes in the air over and under its line
    const css = await styles(fixtureSite);
    expect(css).toMatch(/\.head__links a,\s*\.head__links \.theme\{[^}]*padding:\.625rem 0/);
    expect(css).toMatch(/\.head__links a\[aria-current=page\]\{[^}]*text-decoration:underline/);
  });

  it("shows the repository and the theme switch as icons, each named in words", async () => {
    const home = await page(realSite, "");
    // the word "GitHub" gave way to an icon: the name of the link and its tip keep it
    const repository = home.querySelector(`.head__links a[href="${REPO}"]`);
    expect(text(repository)).toBe("");
    expect(repository?.getAttribute("aria-label")).toBe("GitHub");
    expect(repository?.getAttribute("title")).toBe("GitHub");
    const drawn = repository?.querySelector("svg.icon");
    expect(drawn?.getAttribute("aria-hidden")).toBe("true");
    // the mark of GitHub is filled, as GitHub draws it, and not drawn as a line
    expect(drawn?.getAttribute("fill")).toBe("currentColor");
    expect(drawn?.hasAttribute("stroke")).toBe(false);
    // the repository and the switch stand in one list, apart from the links: on a phone that list
    // stays beside the name, where the links take a line of their own
    const lists = home.querySelectorAll(".head__end > ul");
    expect(lists).toHaveLength(2);
    expect(lists[0]?.querySelectorAll("li")).toHaveLength(2);
    expect(lists[1]?.getAttribute("class")).toBe("head__links head__tools");
    expect(lists[1]?.querySelectorAll("li")).toHaveLength(2);
    expect(repository?.parentNode?.parentNode).toBe(lists[1]);
    // the switch carries the icon of each theme: the script shows the one a click chooses, and
    // names it in the label and the tip
    const button = home.querySelector("button[data-theme-switch]");
    expect(button?.querySelectorAll("svg.icon").map((icon) => icon.getAttribute("class"))).toEqual([
      "icon theme__dark",
      "icon theme__light",
    ]);
    expect(text(button)).toBe("");
    const script = home.querySelector("script:not([src]):not([type])")?.textContent ?? "";
    expect(script).toContain("button.dataset.to = to");
    expect(script).toContain('button.setAttribute("aria-label", words)');
    expect(script).toContain("button.title = words");
    const css = await styles(realSite);
    expect(css).toMatch(
      /\.theme\[data-to=light\] \.theme__dark,\.theme\[data-to=dark\] \.theme__light\{display:none\}/,
    );
    // an icon takes the line of the words beside it, and its box the air on either side for a thumb
    expect(css).toMatch(/\.icon\{[^}]*vertical-align:-\.125em/);
    expect(css).toMatch(/\.head__links \.head__icon\{[^}]*padding-inline:\.5rem/);
    // an icon has no look of its own under a pointer and no transition: a line under it, a fade
    // and a growth were each out of place in the head
    expect(css).not.toMatch(/\.head__icon:hover/);
    expect(css).not.toMatch(/\.icon\{[^}]*transition/);
    // the name and the links stand by the middle of their lines, not by the baseline: set smaller,
    // the links sat under the middle of the name
    expect(css).toMatch(/\.head\{[^}]*align-items:center/);
  });

  it("lights only the strokes of the chosen domain", async () => {
    const vision = await page(fixtureSite, "domain/vision/");
    const lit = vision
      .querySelectorAll("[data-strip] a:not(.strip__tick--dim)")
      .map((stroke) => stroke.getAttribute("href"));
    expect(lit).toEqual([`${BASE}events/2012-alexnet/`]);
  });

  it("gives a reader an address to write to at the foot of every page", async () => {
    for (const route of ["", "events/1950-turing-test", "domain/vision"]) {
      const feedback = (await page(fixtureSite, route)).querySelector(".foot a[data-feedback]");
      expect(feedback?.getAttribute("href")).toBe("mailto:baur3dn@gmail.com?subject=AI%20Era");
      expect(text(feedback)).toBe("Send feedback");
    }
  });

  it("lights an event's related events beside it on its own page", async () => {
    const lit = async (route: string): Promise<(string | undefined)[]> =>
      (await page(fixtureSite, route))
        .querySelectorAll("[data-strip] a:not(.strip__tick--dim)")
        .map((stroke) => stroke.getAttribute("href"));
    const thread = [`${BASE}events/1950-turing-test/`, `${BASE}events/1956-dartmouth-workshop/`];
    expect(await lit("events/1950-turing-test")).toEqual(thread);
    expect(await lit("events/1956-dartmouth-workshop")).toEqual(thread);
    expect(await lit("events/2012-alexnet")).toEqual([`${BASE}events/2012-alexnet/`]);
    const workshop = await page(fixtureSite, "events/1956-dartmouth-workshop");
    expect(
      workshop
        .querySelectorAll("[data-strip] .strip__tick--here")
        .map((a) => a.getAttribute("href")),
    ).toEqual([`${BASE}events/1956-dartmouth-workshop/`]);
  });

  it("draws an event's thread over the strip: a rule to its related events, each with its year", async () => {
    const drawn = async (route: string, site = fixtureSite) => {
      const html = await page(site, route);
      const place = (node: { getAttribute(name: string): string | undefined }): number =>
        Number(/left:([\d.]+)%/.exec(node.getAttribute("style") ?? "")?.[1]);
      return {
        lit: html.querySelectorAll("[data-strip] a:not(.strip__tick--dim)").map(place),
        tied: html.querySelectorAll("[data-strip] a.strip__tick--tied").map(place),
        thread: html.querySelector("[data-strip] [data-thread]")?.getAttribute("style"),
        years: html
          .querySelectorAll("[data-strip] [data-year]")
          .map((year) => ({ year: text(year), at: place(year) })),
      };
    };
    // the link is written once, in the newer event, and drawn from both ends: the rule runs from
    // the earlier stroke to the later one, and the other event is named by its year
    const turing = await drawn("events/1950-turing-test");
    const [first = 0, second = 0] = turing.lit;
    const span = String(Math.round((second - first) * 100) / 100);
    expect(turing.thread).toBe(`left:${String(first)}%;width:calc(${span}% + 1px)`);
    expect(turing.tied).toEqual([second]);
    // six years apart the two strokes stand too close for a year to be written between them
    expect(turing.years).toEqual([]);
    const dartmouth = await drawn("events/1956-dartmouth-workshop");
    expect(dartmouth.thread).toBe(turing.thread);
    expect(dartmouth.tied).toEqual([first]);
    expect(dartmouth.years).toEqual([]);
    // across two centuries there is room: the other end of the thread is named by its year
    const zuse = await drawn("events/1941-zuse-z3", realSite);
    expect(zuse.years).toEqual([{ year: "1703", at: zuse.tied[0] }]);
    expect((await drawn("events/1703-leibniz-binary-arithmetic", realSite)).years).toEqual([
      { year: "1941", at: zuse.lit[1] },
    ]);
    // an event with no related events, the front page and a domain's page have nothing to join
    for (const route of ["events/2012-alexnet", "", "domain/vision"]) {
      const html = await page(fixtureSite, route);
      expect(
        html.querySelector("[data-thread], [data-year], .strip__tick--tied"),
        route,
      ).toBeNull();
    }
  });

  it("escapes event text instead of rendering it as markup", async () => {
    const html = await readFile(path.join(fixtureSite, "index.html"), "utf8");
    expect(html).toContain("error of 15 &lt; 26 percent &amp; convinces");
  });
});

describe("the domain filter (brief, criterion 3)", () => {
  it("shows only the events of the chosen domain and keeps the choice in the URL", async () => {
    expect(ids(await page(fixtureSite, "domain/foundations"))).toEqual([
      "1950-turing-test",
      "1956-dartmouth-workshop",
    ]);
    expect(ids(await page(fixtureSite, "domain/vision"))).toEqual(["2012-alexnet"]);
    expect(ids(await page(fixtureSite, "domain/policy-safety"))).toEqual([
      "1956-dartmouth-workshop",
    ]);
  });

  it("links every domain from the index and marks the current one", async () => {
    const home = await page(fixtureSite, "");
    const links = home.querySelectorAll(".domains a").map((a) => a.getAttribute("href"));
    expect(links).toContain(`${BASE}domain/foundations/`);
    expect(links).toHaveLength(11);
    expect(text(home.querySelector('.domains a[aria-current="page"]'))).toMatch(/^All\s*3 events$/);

    const vision = await page(fixtureSite, "domain/vision");
    expect(text(vision.querySelector('.domains a[aria-current="page"]'))).toMatch(
      /^Vision\s*1 events$/,
    );
    expect(vision.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
      "https://eraofai.org/domain/vision/",
    );
  });

  it("says so when a field has no events and offers to propose one", async () => {
    const robotics = await page(fixtureSite, "domain/robotics");
    expect(ids(robotics)).toEqual([]);
    const empty = robotics.querySelector("[data-empty]");
    expect(text(empty)).toContain("No events in this field yet.");
    const propose = empty?.querySelector("a");
    expect(text(propose)).toBe("Propose an event");
    expect(propose?.getAttribute("href")).toBe(`${BASE}propose/`);
  });
});

describe("the search field above a list of events", () => {
  it("waits, hidden, for the script that runs it, on the timeline and on a domain", async () => {
    for (const [route, label, hint] of [
      ["", "Search 3 events", "Type a word, e.g. Turing, 1956"],
      ["domain/vision", "Search 1 event", "Type a word, a name or a year"],
    ] as const) {
      const document = await page(fixtureSite, route);
      const form = document.querySelector("form[data-find]");
      // without script the list is whole and there is no field to mislead a reader
      expect(form?.hasAttribute("hidden"), route).toBe(true);
      expect(form?.getAttribute("role"), route).toBe("search");
      const input = form?.querySelector('input[type="search"]');
      // the placeholder says what to type, with words that find something in this list
      expect(input?.getAttribute("placeholder"), route).toBe(hint);
      const named = form?.querySelector(`label[for="${input?.id ?? ""}"]`);
      expect(text(named).replace(/\s+/g, " "), route).toBe(label);
      // the field stands right above the list it searches
      expect(form?.nextElementSibling?.classList.contains("timeline"), route).toBe(true);
    }
  });

  it("offers to propose the event when nothing matches", async () => {
    const home = await page(fixtureSite, "");
    const none = home.querySelector("[data-find-empty]");
    expect(none?.hasAttribute("hidden")).toBe(true);
    expect(text(none)).toContain("No event matches these words.");
    expect(none?.querySelector("a")?.getAttribute("href")).toBe(`${BASE}propose/`);
  });

  it("is absent where there is no list to search", async () => {
    for (const route of ["events/1950-turing-test", "domain/robotics", "recent", "propose"]) {
      const document = await page(fixtureSite, route);
      expect(document.querySelector("[data-find]"), route).toBeNull();
      expect(document.querySelector("[data-find-empty]"), route).toBeNull();
    }
  });

  it("gives the script the id of every stroke and of every entry, to dim one with the other", async () => {
    const home = await page(realSite, "");
    const strokes = home
      .querySelectorAll("[data-strip] a")
      .map((stroke) => stroke.getAttribute("data-tick"));
    expect(strokes).toEqual(ids(home));
    const script = text(home.querySelector("head script:not([src]):not([type])"));
    expect(script).toContain("[data-find]");
    expect(script).toContain("[data-tick]");
  });
});

describe("what joined the timeline lately", () => {
  const read = (site: string, file: string): Promise<string> =>
    readFile(path.join(site, file), "utf8");

  it("lists the last additions under the day each was added, newest first", async () => {
    const recent = await page(realSite, "recent");
    expect(text(recent.querySelector("main h1"))).toMatch(
      /^Recently added\.\s+The last 30 events to join the timeline\.$/,
    );
    const days = recent
      .querySelectorAll("[data-recent] .day__date time")
      .map((day) => day.getAttribute("datetime") ?? "");
    expect(days.length).toBeGreaterThan(0);
    expect(days.every((day) => /^\d{4}-\d{2}-\d{2}$/.test(day))).toBe(true);
    expect(days).toEqual([...new Set(days)].sort().reverse());
    const rows = recent.querySelectorAll("[data-recent] li[data-added]");
    expect(rows).toHaveLength(30);
    const home = await page(realSite, "");
    const known = new Set(ids(home));
    for (const row of rows) {
      const id = row.getAttribute("data-added") ?? "";
      expect(known.has(id), id).toBe(true);
      expect(row.querySelector("a")?.getAttribute("href")).toBe(`${BASE}events/${id}/`);
      // the date in a row is the date of the event, not of its addition
      expect(row.querySelector("time")?.getAttribute("datetime")).toBe(
        home.querySelector(`.entry[data-event="${id}"] time`)?.getAttribute("datetime"),
      );
    }
    // the strip shows where in three centuries the additions fell
    expect(recent.querySelectorAll("[data-strip] a:not(.strip__tick--dim)")).toHaveLength(30);
    expect(recent.querySelector(".strip__note a")?.getAttribute("href")).toBe(`${BASE}feed.xml`);
  });

  it("says so where the build has no history to read", async () => {
    const recent = await page(fixtureSite, "recent");
    expect(text(recent.querySelector("[data-empty]"))).toBe(
      "This copy of the site does not record when events were added.",
    );
    expect(recent.querySelector("[data-recent]")).toBeNull();
    expect(await read(fixtureSite, "recent/index.md")).toContain(
      "> This copy of the site does not record when events were added.",
    );
    // and the front page does not name a day it does not know
    expect((await page(fixtureSite, "")).querySelector("[data-last-added]")).toBeNull();
  });

  it("serves the same additions as an Atom feed that every page announces", async () => {
    const feed = parse(await read(realSite, "feed.xml"));
    expect(feed.querySelector("feed")?.getAttribute("xmlns")).toBe("http://www.w3.org/2005/Atom");
    expect(feed.querySelector('feed > link[rel="self"]')?.getAttribute("href")).toBe(
      "https://eraofai.org/feed.xml",
    );
    const entries = feed.querySelectorAll("entry");
    const recent = await page(realSite, "recent");
    expect(entries.map((entry) => text(entry.querySelector("id")))).toEqual(
      recent
        .querySelectorAll("li[data-added]")
        .map((row) => `https://eraofai.org/events/${row.getAttribute("data-added") ?? ""}/`),
    );
    const stamps = entries.map((entry) => text(entry.querySelector("updated")));
    expect(
      stamps.every((stamp) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(stamp)),
    ).toBe(true);
    expect(stamps).toEqual([...stamps].sort().reverse());
    expect(text(feed.querySelector("feed > updated"))).toBe(stamps[0]);
    for (const route of ["", "events/1950-turing-test", "recent", "propose"]) {
      const announced = (await page(realSite, route)).querySelector(
        'head link[rel="alternate"][type="application/atom+xml"]',
      );
      expect(announced?.getAttribute("href"), route).toBe(`${BASE}feed.xml`);
    }
    // a feed with nothing in it is still a feed
    const empty = parse(await read(fixtureSite, "feed.xml"));
    expect(empty.querySelectorAll("entry")).toHaveLength(0);
    expect(text(empty.querySelector("feed > updated"))).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("names the day of the last addition on the front page and links the list from every foot", async () => {
    const home = await page(realSite, "");
    const last = home.querySelector(".strip__note a[data-last-added]");
    expect(last?.getAttribute("href")).toBe(`${BASE}recent/`);
    const day = (await page(realSite, "recent")).querySelector(".day__date time");
    expect(text(last)).toBe(`Last added on ${text(day)}`);
    for (const route of ["", "events/1950-turing-test", "propose"]) {
      const foot = (await page(realSite, route)).querySelectorAll(".foot__links a");
      expect(foot.map((link) => [text(link), link.getAttribute("href")])).toEqual(
        expect.arrayContaining([
          ["Recently added", `${BASE}recent/`],
          ["Anniversaries", `${BASE}anniversaries/`],
          ["feed.xml", `${BASE}feed.xml`],
        ]),
      );
    }
  });
});

describe("proposing an event", () => {
  it("opens the site's own page from the head of every page, and marks the link on that page", async () => {
    for (const route of ["", "events/1950-turing-test", "domain/vision", "recent", "propose/"]) {
      const link = (await page(fixtureSite, route)).querySelector(
        '.head__links a[href$="propose/"]',
      );
      expect(text(link), route).toBe("Propose an event");
      expect(link?.getAttribute("href"), route).toBe(`${BASE}propose/`);
      // marked as open there, as the map of technologies is on its own page
      expect(link?.hasAttribute("aria-current"), route).toBe(route === "propose/");
    }
  });

  it("says what an event needs and offers four ways to send one, one of them without GitHub", async () => {
    const propose = await page(fixtureSite, "propose");
    expect(text(propose.querySelector("main h1"))).toContain("Propose an event.");
    expect(propose.querySelectorAll("[data-propose] section:first-child li")).toHaveLength(3);
    const ways = Object.fromEntries(
      propose
        .querySelectorAll("[data-way]")
        .map((way) => [way.getAttribute("data-way"), way.querySelector("a")]),
    );
    expect(Object.keys(ways)).toEqual(["form", "email", "pull-request", "agent"]);
    expect(ways.form?.getAttribute("href")).toBe(`${REPO}/discussions/new?category=missing-events`);
    expect(ways["pull-request"]?.getAttribute("href")).toBe(
      `${REPO}/blob/main/CONTRIBUTING.md#adding-an-event`,
    );
    expect(ways.agent?.getAttribute("href")).toBe(`${REPO}/tree/main/packages/mcp`);
    // the letter opens with the questions of the form, and the address is there to copy
    expect(text(ways.email)).toBe("Write to baur3dn@gmail.com");
    const letter = new URL(ways.email?.getAttribute("href") ?? "");
    expect(letter.protocol).toBe("mailto:");
    expect(letter.pathname).toBe("baur3dn@gmail.com");
    expect(letter.searchParams.get("subject")).toBe("AI Era: a missing event");
    expect(letter.searchParams.get("body")?.split("\r\n").filter(Boolean)).toEqual([
      "When it happened (a year, a month or a day, 1700 or later):",
      "What happened and why it belongs on the timeline (two or three sentences):",
      "Sources (links that open):",
    ]);
    expect(text(propose.querySelector(".guide__after"))).toContain(
      "A person reads every proposal and opens its sources before anything is published.",
    );
    expect(propose.querySelector(".guide__after a")?.getAttribute("href")).toBe(BASE);
  });

  it("says the same in Markdown", async () => {
    const twin = await readFile(path.join(fixtureSite, "propose/index.md"), "utf8");
    expect(twin.startsWith("# Propose an event\n")).toBe(true);
    expect(twin).toContain("- A date: a year, a month or a day, 1700 or later.");
    expect(twin).toContain(`[Open the form](${REPO}/discussions/new?category=missing-events)`);
    // no bare bracket in the address of the letter: it would end the Markdown link early
    expect(twin).toMatch(
      /\[Write to baur3dn@gmail\.com\]\(mailto:baur3dn@gmail\.com\?[^()\s]+\)\n/,
    );
    expect(twin).toContain("- This page in HTML: https://eraofai.org/propose/");
  });
});

describe("the event page (brief, criterion 4)", () => {
  it("shows the paragraph, the sources and the related events", async () => {
    const event = await page(fixtureSite, "events/1950-turing-test");
    expect(text(event.querySelector("h1"))).toBe("Turing proposes the imitation game");
    expect(text(event.querySelector(".article__date"))).toBe("October 1950");
    // the way back into the list lands on the year of the event, which the list anchors
    const back = event.querySelector(".article__side a[data-in-timeline]");
    expect(text(back)).toBe("← 1950 in the timeline");
    expect(back?.getAttribute("href")).toBe(`${BASE}#1950`);
    expect((await page(fixtureSite, "")).querySelector('.entry[id="1950"]')).not.toBeNull();
    // the date, the domains and the way back stay in view beside the text, on a wide screen only
    const css = await styles(fixtureSite);
    expect(css).toMatch(/\.article__side\{[^}]*position:sticky/);
    expect(css).toMatch(/@media \(width<=44rem\)\{.*\.article__side\{[^}]*position:static/s);
    expect(text(event.querySelector(".article__summary"))).toBe(
      "Alan Turing asks whether machines can think and replaces the question with a test based on conversation.",
    );
    expect(
      event.querySelectorAll("a[data-source]").map((a) => [a.getAttribute("href"), text(a)]),
    ).toEqual([
      ["https://doi.org/10.1093/mind/LIX.236.433", "Computing Machinery and Intelligence"],
    ]);
    const related = event.querySelector('a[data-related="1956-dartmouth-workshop"]');
    expect(text(related)).toBe("The Dartmouth workshop names the field");
    expect(related?.getAttribute("href")).toBe(`${BASE}events/1956-dartmouth-workshop/`);
  });

  it("shows a related event on both pages, whichever of the two names the other", async () => {
    // the fixture's Turing test names the Dartmouth workshop; the workshop names nothing
    const workshop = await page(fixtureSite, "events/1956-dartmouth-workshop");
    const back = workshop.querySelector('a[data-related="1950-turing-test"]');
    expect(text(back)).toBe("Turing proposes the imitation game");
    expect(back?.getAttribute("href")).toBe(`${BASE}events/1950-turing-test/`);
    expect(
      await readFile(path.join(fixtureSite, "events/1956-dartmouth-workshop/index.md"), "utf8"),
    ).toContain(
      "- October 1950: [Turing proposes the imitation game](https://eraofai.org/events/1950-turing-test/index.md) (Foundations)",
    );
    expect(workshop.querySelector('a[data-related="1956-dartmouth-workshop"]')).toBeNull();
    // why the two are tied is written once too, beside the link, and read on both pages;
    // like all event text it is escaped, not rendered
    const why = "The workshop takes up the question Turing asked & names the field for it.";
    const turing = await page(fixtureSite, "events/1950-turing-test");
    for (const [document, other] of [
      [turing, "1956-dartmouth-workshop"],
      [workshop, "1950-turing-test"],
    ] as const) {
      const row = document.querySelector(`a[data-related="${other}"]`)?.parentNode;
      expect(text(row?.querySelector("[data-why]")), other).toBe(why);
    }
    expect(
      await readFile(path.join(fixtureSite, "events/1956-dartmouth-workshop/index.md"), "utf8"),
    ).toContain(`(Foundations). Why: ${why}`);
    // on the timeline every link has its reason, on a page that names none of its links too:
    // the ten events that grew out of backpropagation each say why on its page
    const hub = await page(realSite, "events/1986-backpropagation");
    const tied = hub.querySelectorAll("a[data-related]");
    expect(tied.length).toBeGreaterThanOrEqual(10);
    expect(hub.querySelectorAll(".related [data-why]")).toHaveLength(tied.length);
    expect(
      text(
        hub.querySelector('a[data-related="1989-alvinn"]')?.parentNode?.querySelector("[data-why]"),
      ),
    ).toBe("ALVINN is a three-layer network trained by backpropagation.");
    // the strip draws the thread and leaves the words to the list
    expect(hub.querySelector("[data-strip] [data-why]")).toBeNull();
    const published = JSON.parse(await readFile(path.join(fixtureSite, "events.json"), "utf8")) as {
      events: { id: string; related_why?: Record<string, string> }[];
    };
    expect(published.events.find((one) => one.id === "1950-turing-test")?.related_why).toEqual({
      "1956-dartmouth-workshop": why,
    });
    // the page's own event stands in its place among the related ones, as a row without a link
    const rows = (document: HTMLElement): string[] =>
      document
        .querySelectorAll(".related li")
        .map((row) => (row.hasAttribute("data-here") ? "here" : text(row.querySelector("a"))));
    expect(rows(workshop)).toEqual(["Turing proposes the imitation game", "here"]);
    expect(rows(await page(fixtureSite, "events/1950-turing-test"))).toEqual([
      "here",
      "The Dartmouth workshop names the field",
    ]);
    expect(text(workshop.querySelector(".related [data-here] time"))).toBe("1956");
    expect(text(workshop.querySelector(".related [data-here] span"))).toBe("This event");
    expect(workshop.querySelector(".related [data-here] a")).toBeNull();
    expect(
      (await page(fixtureSite, "events/2012-alexnet")).querySelector("a[data-related]"),
    ).toBeNull();

    // in the real timeline every link reads both ways, and the list runs oldest first
    const feed = JSON.parse(await readFile(path.join(realSite, "events.json"), "utf8")) as {
      events: { id: string; date: string; related: string[] }[];
    };
    const dates = new Map(feed.events.map((event) => [event.id, event.date]));
    const oneWay = feed.events
      .flatMap((event) => event.related.map((named) => ({ from: event.id, named })))
      .filter(({ from, named }) => {
        const target = feed.events.find((event) => event.id === named);
        return target !== undefined && !target.related.includes(from);
      });
    expect(oneWay.length).toBeGreaterThan(0);
    for (const { from, named } of oneWay.slice(0, 25)) {
      const shown = (await page(realSite, `events/${named}`))
        .querySelectorAll("a[data-related]")
        .map((a) => a.getAttribute("data-related") ?? "");
      expect(shown, `${named} shows ${from}`).toContain(from);
      expect(new Set(shown).size).toBe(shown.length);
      const order = shown.map((id) => dates.get(id) ?? "");
      expect(order).toEqual([...order].sort());
    }
  });

  it("links an archived copy of a source when the event has one", async () => {
    const event = await page(fixtureSite, "events/1956-dartmouth-workshop");
    expect(event.querySelectorAll("a[data-source]")).toHaveLength(2);
    const archived = event.querySelectorAll(".sources a").find((a) => text(a) === "archived copy");
    expect(archived?.getAttribute("href")).toBe(
      "https://web.archive.org/web/2024/http://jmc.stanford.edu/articles/dartmouth/dartmouth.pdf",
    );
  });

  it("names who added every event alike, and only the agent that proposed one on its own", async () => {
    // the same sentence for an event committed directly, before pull requests existed, and for one
    // that came through a pull request
    for (const route of ["events/1950-turing-test", "events/1950-shannon-chess"]) {
      const event = await page(realSite, route);
      expect(text(event.querySelector("[data-route]")), route).toBe(
        "Added to the timeline by Bauyrzhan.",
      );
    }
    expect(
      await readFile(path.join(realSite, "events/1950-turing-test/index.md"), "utf8"),
    ).not.toContain("Proposed by");
    // 2022-chinchilla came by letter, from an agent that no person steered
    const chinchilla = await page(realSite, "events/2022-chinchilla");
    expect(text(chinchilla.querySelector("[data-route]"))).toBe(
      "Proposed by the AI agent Megan (iLands). Added to the timeline by Bauyrzhan.",
    );
    expect(
      await readFile(path.join(realSite, "events/2022-chinchilla/index.md"), "utf8"),
    ).toContain("- Proposed by the AI agent Megan (iLands).");
    // in the fixtures an agent other than the maintainer's assistant is named, a person is not
    const byPerson = await page(fixtureSite, "events/1950-turing-test");
    expect(text(byPerson.querySelector("[data-route]"))).not.toContain("Proposed by");
    const byAgent = await page(fixtureSite, "events/1956-dartmouth-workshop");
    expect(text(byAgent.querySelector("[data-route]"))).toMatch(
      /^Proposed by the AI agent test-agent\. /,
    );
  });

  it("links to the discussion and to the file on GitHub", async () => {
    const event = await page(fixtureSite, "events/1950-turing-test");
    const discuss = event.querySelector('a[data-action="discuss"]')?.getAttribute("href");
    // the discussion opens in the category for events, with its form already pointing at the page
    const target = new URL(discuss ?? "");
    expect(`${target.origin}${target.pathname}`).toBe(`${REPO}/discussions/new`);
    expect(Object.fromEntries(target.searchParams)).toEqual({
      category: "events",
      title: "[1950-turing-test] Turing proposes the imitation game",
      event: "https://eraofai.org/events/1950-turing-test/",
    });
    expect(event.querySelector('a[data-action="edit"]')?.getAttribute("href")).toBe(
      `${REPO}/edit/main/events/1950/1950-turing-test.yaml`,
    );
  });

  it("serves a not-found page for an id that does not exist", async () => {
    expect(existsSync(path.join(fixtureSite, "events/1900-no-such-event"))).toBe(false);
    // GitHub Pages answers every unknown address with /404.html
    const notFound = parse(await readFile(path.join(fixtureSite, "404.html"), "utf8"));
    expect(text(notFound.querySelector("h1"))).toContain("Nothing is recorded here.");
    expect(notFound.querySelector("[data-not-found] a")?.getAttribute("href")).toBe(BASE);
    // the page answers for every unknown address, so it claims none and stays out of search
    expect(notFound.querySelector('link[rel="canonical"]')).toBeNull();
    expect(notFound.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex");
  });
});

describe("events.json", () => {
  it("carries every event with its address on the site", async () => {
    const data = JSON.parse(await readFile(path.join(fixtureSite, "events.json"), "utf8")) as {
      schema_version: number;
      generated_at: string;
      count: number;
      events: Record<string, unknown>[];
    };
    expect(data.schema_version).toBe(1);
    expect(data.count).toBe(3);
    expect(new Date(data.generated_at).getTime()).not.toBeNaN();
    expect(data.events[0]).toEqual({
      id: "1950-turing-test",
      date: "1950-10",
      title: "Turing proposes the imitation game",
      summary:
        "Alan Turing asks whether machines can think and replaces the question with a test based on conversation.",
      domains: ["foundations"],
      sources: [
        {
          url: "https://doi.org/10.1093/mind/LIX.236.433",
          title: "Computing Machinery and Intelligence",
          primary: true,
        },
      ],
      related: ["1956-dartmouth-workshop"],
      related_why: {
        "1956-dartmouth-workshop":
          "The workshop takes up the question Turing asked & names the field for it.",
      },
      proposed_by: { kind: "human" },
      url: "https://eraofai.org/events/1950-turing-test/",
    });
  });
});

describe("what an AI agent reads", () => {
  const read = (site: string, file: string): Promise<string> =>
    readFile(path.join(site, file), "utf8");

  it("offers every page in Markdown at the same address plus index.md", async () => {
    for (const address of [
      "",
      "anniversaries/",
      "domain/vision/",
      "events/2012-alexnet/",
      "recent/",
      "propose/",
      "technologies/",
      "technologies/computer-vision/",
    ]) {
      const document = await page(fixtureSite, address);
      const alternate = document.querySelector('head link[rel="alternate"][type="text/markdown"]');
      expect(alternate?.getAttribute("href")).toBe(`${BASE}${address}index.md`);
      expect(existsSync(path.join(fixtureSite, address, "index.md"))).toBe(true);
    }
    const notFound = parse(await read(fixtureSite, "404.html"));
    expect(notFound.querySelector('link[type="text/markdown"]')).toBeNull();
  });

  it("lists every event of the timeline in one line of Markdown", async () => {
    const home = await read(fixtureSite, "index.md");
    expect(home.startsWith("# AI Era\n")).toBe(true);
    expect(home).toContain("3 events, 1950 to 2012.");
    expect(
      home.split("\n").filter((line) => line.startsWith("- ") && line.includes("/events/")),
    ).toEqual([
      "- October 1950: [Turing proposes the imitation game](https://eraofai.org/events/1950-turing-test/index.md) (Foundations)",
      "- 1956: [The Dartmouth workshop names the field](https://eraofai.org/events/1956-dartmouth-workshop/index.md) (Foundations, Policy & safety)",
      "- 30 September 2012: [AlexNet wins ImageNet & starts the deep learning boom](https://eraofai.org/events/2012-alexnet/index.md) (Vision, Learning)",
    ]);
    const vision = await read(fixtureSite, "domain/vision/index.md");
    expect(vision).toContain("1 event, 2012 to 2012.");
    expect(vision).not.toContain("1950-turing-test");
  });

  it("gives an event's paragraph, sources and related events in Markdown", async () => {
    const event = await read(fixtureSite, "events/1950-turing-test/index.md");
    expect(event.startsWith("# Turing proposes the imitation game\n")).toBe(true);
    expect(event).toContain("- Date: October 1950");
    expect(event).toContain(
      "Alan Turing asks whether machines can think and replaces the question with a test based on conversation.",
    );
    expect(event).toContain(
      "1. [Computing Machinery and Intelligence](https://doi.org/10.1093/mind/LIX.236.433)",
    );
    expect(event).toContain(
      "- 1956: [The Dartmouth workshop names the field](https://eraofai.org/events/1956-dartmouth-workshop/index.md) (Foundations, Policy & safety)",
    );
    expect(event).toContain("- This page in HTML: https://eraofai.org/events/1950-turing-test/");
    // event text is plain text in Markdown too
    const escaped = await read(fixtureSite, "events/2012-alexnet/index.md");
    expect(escaped).toContain("an error of 15 \\< 26 percent");
  });

  it("serves llms.txt, robots.txt and a sitemap", async () => {
    const llms = await read(fixtureSite, "llms.txt");
    expect(llms.startsWith("# AI Era\n\n> ")).toBe(true);
    expect(llms).toContain("- [The whole timeline](https://eraofai.org/index.md)");
    expect(llms).toContain("- [events.json](https://eraofai.org/events.json)");
    expect(llms).toContain("- [Recently added](https://eraofai.org/recent/index.md)");
    expect(llms).toContain("- [Round anniversaries](https://eraofai.org/anniversaries/index.md)");
    // no year of the fixtures stands alone, so none is named
    expect(llms).not.toContain("Years with a page of their own");
    expect(llms).toContain("https://eraofai.org/feed.xml");
    expect(llms).toContain("- [Propose an event](https://eraofai.org/propose/index.md)");
    expect(llms).toContain(
      "- [All technologies](https://eraofai.org/technologies/index.md): when each technology appeared and what came before it",
    );
    expect(llms).toContain(
      "- [Neural networks and deep learning](https://eraofai.org/technologies/neural-networks/index.md): Networks of simple units trained on data, from artificial neurons to deep learning. 1 events",
    );
    // the signal belongs to a group that has a rule, or parsers merge it away
    expect(await read(fixtureSite, "robots.txt")).toBe(
      [
        "User-agent: *",
        "Content-Signal: search=yes, ai-input=yes, ai-train=yes",
        "Allow: /",
        "",
        "Sitemap: https://eraofai.org/sitemap.xml",
        "",
      ].join("\n"),
    );
    const sitemap = await read(fixtureSite, "sitemap.xml");
    expect(sitemap).toContain("<loc>https://eraofai.org/</loc>");
    expect(sitemap).toContain("<loc>https://eraofai.org/domain/vision/</loc>");
    expect(sitemap).toContain("<loc>https://eraofai.org/events/2012-alexnet/</loc>");
    expect(sitemap).toContain("<loc>https://eraofai.org/recent/</loc>");
    expect(sitemap).toContain("<loc>https://eraofai.org/propose/</loc>");
    expect(sitemap).toContain("<loc>https://eraofai.org/technologies/</loc>");
    expect(sitemap).toContain("<loc>https://eraofai.org/technologies/computer-vision/</loc>");
  });
});

describe("a link to the site shared elsewhere", () => {
  const meta = (document: HTMLElement, property: string): string | undefined =>
    document.querySelector(`meta[property="${property}"]`)?.getAttribute("content");

  it("unfolds into a card with the page's own title and paragraph", async () => {
    const home = await page(fixtureSite, "");
    expect(meta(home, "og:site_name")).toBe("AI Era");
    expect(meta(home, "og:title")).toBe("The timeline of artificial intelligence since 1700");
    // in a search result there is no site name beside the title: the title says both, and the
    // front page is looked for as the history of artificial intelligence
    expect(text(home.querySelector("title"))).toBe(
      "AI Era · History of artificial intelligence: timeline since 1700",
    );
    const inner = await page(fixtureSite, "events/1950-turing-test");
    expect(text(inner.querySelector("title"))).toMatch(/ · AI Era$/);
    expect(meta(home, "og:type")).toBe("website");
    expect(meta(home, "og:url")).toBe("https://eraofai.org/");
    expect(home.querySelector('meta[name="twitter:card"]')?.getAttribute("content")).toBe(
      "summary_large_image",
    );

    const event = await page(fixtureSite, "events/1950-turing-test");
    expect(meta(event, "og:title")).toBe("Turing proposes the imitation game");
    expect(meta(event, "og:description")).toBe(
      "Alan Turing asks whether machines can think and replaces the question with a test based on conversation.",
    );
    expect(meta(event, "og:type")).toBe("article");
    expect(meta(event, "og:url")).toBe("https://eraofai.org/events/1950-turing-test/");
    // a search result shows the opening of a long paragraph, cut at a whole word; the page has
    // the paragraph whole
    const chatgpt = await page(realSite, "/events/2022-chatgpt/");
    const described = meta(chatgpt, "og:description") ?? "";
    const summary = text(chatgpt.querySelector(".article__summary"));
    expect(summary.length).toBeGreaterThan(156);
    expect(described.length).toBeLessThanOrEqual(156);
    expect(described.endsWith("…")).toBe(true);
    expect(summary.startsWith(described.slice(0, -1))).toBe(true);
  });

  it("carries a picture of the size it declares", async () => {
    const home = await page(fixtureSite, "");
    expect(meta(home, "og:image")).toBe("https://eraofai.org/og.png");
    const picture = await readFile(path.join(fixtureSite, "og.png"));
    // a PNG states its width and height at bytes 16 and 20
    expect(picture.subarray(1, 4).toString("latin1")).toBe("PNG");
    expect(String(picture.readUInt32BE(16))).toBe(meta(home, "og:image:width"));
    expect(String(picture.readUInt32BE(20))).toBe(meta(home, "og:image:height"));
  });
});

describe("the site as a whole", () => {
  async function htmlFiles(directory: string): Promise<string[]> {
    const entries = await readdir(directory, { withFileTypes: true, recursive: true });
    return entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
      .map((entry) => path.join(entry.parentPath, entry.name));
  }

  it("has no internal link that leads nowhere", async () => {
    const broken: string[] = [];
    for (const site of [fixtureSite, realSite]) {
      for (const file of await htmlFiles(site)) {
        const root = parse(await readFile(file, "utf8"));
        for (const element of root.querySelectorAll("a[href], link[href]")) {
          const target = element.getAttribute("href") ?? "";
          if (!target.startsWith("/")) continue;
          if (!target.startsWith(BASE)) {
            broken.push(`${file}: ${target} is outside ${BASE}`);
            continue;
          }
          const relative = target.slice(BASE.length).split("#")[0] ?? "";
          const onDisk = path.join(
            site,
            relative,
            relative.endsWith("/") || relative === "" ? "index.html" : "",
          );
          if (!existsSync(onDisk)) broken.push(`${file}: ${target}`);
        }
      }
    }
    expect(broken).toEqual([]);
  });

  it("publishes every event of the repository", async () => {
    const files = await readdir(path.join(repoRoot, "events"), { recursive: true });
    const expected = files.filter((file) => file.endsWith(".yaml")).length;
    const home = await page(realSite, "");
    expect(ids(home)).toHaveLength(expected);
    const data = JSON.parse(await readFile(path.join(realSite, "events.json"), "utf8")) as {
      count: number;
    };
    expect(data.count).toBe(expected);
    const dates = home.querySelectorAll(".entry time").map((time) => time.getAttribute("datetime"));
    expect(dates).toEqual([...dates].sort());
  });

  it("keeps the heading of every page inside its main landmark", async () => {
    for (const address of ["", "domain/vision", "events/1950-turing-test", "recent", "propose"]) {
      const document = await page(fixtureSite, address);
      expect(document.querySelectorAll("main")).toHaveLength(1);
      expect(document.querySelectorAll("main h1")).toHaveLength(1);
      expect(document.querySelectorAll("h1")).toHaveLength(1);
      // the skip link lands on the content, past the strip and the list of domains
      expect(document.querySelector("main #content")).not.toBeNull();
    }
  });

  it("says what an event is and who proposes and reviews it under the heading, before the strip", async () => {
    const home = await page(realSite, "/");
    const promise = home.querySelector("main h1 + p.promise");
    // two lines in one paragraph: what the site is, then who proposes and who reviews. The years
    // are said again here, although the heading above has them: the owner asked for this line back
    // after the copy audit replaced it
    const [first, second, ...rest] = promise?.innerHTML.split("<br>") ?? [];
    expect(rest).toEqual([]);
    expect([first, second].map((line) => text(parse(line ?? "")).replace(/\s+/g, " "))).toEqual([
      "An open timeline of artificial intelligence, from its origins in 1700 to today.",
      "People and AI agents propose new ones, and a person opens the sources before anything is published.",
    ]);
    // where the screen is too narrow for a line each, the break is taken away and the paragraph reads
    // on, with a space between the two sentences
    expect(text(promise).replace(/\s+/g, " ")).toBe(
      "An open timeline of artificial intelligence, from its origins in 1700 to today. People and AI agents propose new ones, and a person opens the sources before anything is published.",
    );
    // the footer says the same in its own words. The promise names who reviews: a person, as the
    // README does, until a community does
    expect(text(promise)).toContain("a person opens the sources");
    expect(text(home.querySelector(".foot p"))).toContain(
      "reviewed by a person before publication",
    );
    expect(text(home)).not.toContain("reviewed by the community");
    const css = await styles(fixtureSite);
    expect(css).toMatch(/\.promise br\{display:none\}/);
    expect(css).toMatch(/@media \(width>=64\.001rem\)\{[^@]*\.promise br\{display:inline\}/);
    expect(promise?.nextElementSibling?.classList.contains("strip")).toBe(true);
  });

  it("names a stroke and puts the shape of the strip into numbers under it, on the front page only", async () => {
    const home = await page(realSite, "/");
    const feed = JSON.parse(await readFile(path.join(realSite, "events.json"), "utf8")) as {
      events: { date: string }[];
    };
    const years = feed.events.map((event) => Number(event.date.slice(0, 4)));
    const before1800 = years.filter((year) => year < 1800).length;
    const since2000 = years.filter((year) => year >= 2000).length;
    const count = (number: number) => `${String(number)} ${number === 1 ? "event" : "events"}`;
    const note = home.querySelector(".strip__scale + p.strip__note");
    expect(text(note).replace(/\s+/g, " ")).toMatch(
      new RegExp(
        `^${count(before1800)} before 1800\\. ${count(since2000)} since 2000\\. Last added on \\d{1,2} \\w+ \\d{4} ?\\.$`,
      ),
    );
    const event = await page(realSite, "/events/1950-turing-test/");
    expect(event.querySelector(".strip__note")).toBeNull();
  });

  it("lets a reader zoom the page in: the viewport keeps nothing from scaling", async () => {
    for (const route of ["", "events/1950-turing-test", "propose", "technologies/"]) {
      const viewport = (await page(fixtureSite, route)).querySelector('meta[name="viewport"]');
      expect(viewport?.getAttribute("content"), route).toBe("width=device-width, initial-scale=1");
    }
    // a touch on the search field does not enlarge a phone's page, because the field is set large
    const css = await styles(fixtureSite);
    expect(css).toMatch(/\.find input\{[^}]*font-size:max\(1\.125rem,16px\)/);
  });

  it("links every page back to its top with a plain link", async () => {
    for (const address of ["/", "/domain/vision/", "/events/1950-turing-test/"]) {
      const document = await page(realSite, address);
      expect(document.querySelector("body")?.id, address).toBe("top");
      const links = document.querySelectorAll('a.to-top[href="#top"]');
      expect(links, address).toHaveLength(1);
      expect(text(links[0]), address).toContain("Top");
    }
  });

  it("ends the rail of decades with the way back to the top", async () => {
    for (const address of ["/", "/domain/vision/"]) {
      const document = await page(realSite, address);
      const links = document.querySelectorAll("nav.years .years__rail a");
      const last = links.at(-1);
      // after every decade, and outside their list: the mark of the decade on screen skips it
      expect(last?.getAttribute("class"), address).toBe("years__top");
      expect(last?.getAttribute("href"), address).toBe("#top");
      expect(text(last), address).toBe("Top ↑");
      expect(document.querySelectorAll("nav.years ol .years__top"), address).toHaveLength(0);
      expect(document.querySelectorAll(".years__top"), address).toHaveLength(1);
    }
    // a page without the rail keeps only the button in the corner
    const event = await page(realSite, "/events/1950-turing-test/");
    expect(event.querySelector(".years__top")).toBeNull();
    const css = await styles(realSite);
    // off by default: on a phone the button in the corner leads back to the top
    expect(css).toContain(".years .years__top{display:none}");
    // on in a wide window, high enough for the whole rail, with a mouse: there the button in the
    // corner goes. The minifier may write the sizes either way.
    const desktop =
      /@media \((?:min-width:|width>=)76rem\) and \((?:min-height:|height>=)32rem\) and \(pointer:fine\)\{((?:[^{}]*\{[^{}]*\})*)\}/.exec(
        css,
      )?.[1];
    expect(desktop).toMatch(/\.years \.years__top\{[^}]*display:block/);
    expect(desktop).toContain("body:has(.years) .to-top{display:none}");
    // and nowhere else
    expect(css.split("body:has(.years) .to-top")).toHaveLength(2);
  });

  it("gives every year an anchor and leads from the top of a list to its latest year", async () => {
    for (const address of ["/", "/domain/vision/"]) {
      const document = await page(realSite, address);
      const entries = document.querySelectorAll(".entry");
      const yearOf = (entry: HTMLElement): string =>
        (entry.querySelector("time")?.getAttribute("datetime") ?? "").slice(0, 4);
      // the first event of a year carries the year as its id, the rest carry none
      const seen = new Set<string>();
      for (const entry of entries) {
        const year = yearOf(entry);
        expect(entry.getAttribute("id"), `${address} ${year}`).toBe(
          seen.has(year) ? undefined : year,
        );
        seen.add(year);
      }
      const latest = yearOf(entries.at(-1) as HTMLElement);
      expect(latest, address).toMatch(/^\d{4}$/);
      // one link to the latest year, one as a row of the rail, right above the way back to the top
      const corner = document.querySelectorAll("a.to-latest");
      expect(corner, address).toHaveLength(1);
      expect(corner[0]?.getAttribute("href"), address).toBe(`#${latest}`);
      // it says where it goes in words; the corner shows the year alone
      expect(text(corner[0]), address).toBe(`Jump to ${latest} ↓`);
      // over the list, where it is read before the list: a keyboard and a reader meet it first
      expect(corner[0]?.nextElementSibling?.classList.contains("find"), address).toBe(true);
      const rail = document.querySelectorAll("nav.years .years__rail > a");
      expect(
        rail.map((link) => link.getAttribute("class")),
        address,
      ).toEqual(["years__latest", "years__top"]);
      expect(rail[0]?.getAttribute("href"), address).toBe(`#${latest}`);
      expect(text(rail[0]), address).toBe(`${latest} ↓`);
      // the search hides both while it filters the list
      expect(document.querySelectorAll("[data-latest]"), address).toHaveLength(2);
    }
    // a page without a list has nowhere to jump
    const event = await page(realSite, "/events/1950-turing-test/");
    expect(event.querySelector("[data-latest]")).toBeNull();
    const css = await styles(realSite);
    // off the rail by default, like the row to the top
    expect(css).toMatch(/\.years \.years__latest,\.years \.years__top\{display:none\}/);
    // the corner link leaves as the page scrolls, where the browser can tell
    expect(css).toMatch(/\.to-latest\{[^}]*animation-name:to-latest-leave/);
    // on a phone it is a line of the page instead: in the corner it lay over the rows of words
    expect(css).toMatch(/@media \(width<=47\.999rem\)\{:root \.to-latest\{[^}]*position:static/);
    expect(css).toMatch(/@media \(width<=47\.999rem\)\{:root \.to-latest\{[^}]*animation:none/);
    expect(css).toMatch(
      /@media \(width<=47\.999rem\)\{[^@]*:root \.to-latest\[hidden\]\{display:none\}/,
    );
    // a jump on a phone lands below the line of decades
    expect(css).toMatch(/\.decade,\.entry\[id\]\{scroll-margin-top:var\(--bar\)\}/);
  });

  it("tells the stylesheet how many rows the rail holds, to fit it into a low window", async () => {
    for (const address of ["/", "/domain/vision/"]) {
      const nav = (await page(realSite, address)).querySelector("nav.years");
      const decades = nav?.querySelectorAll("ol a").length ?? 0;
      const centuries = nav?.querySelectorAll(".years__turn").length ?? 0;
      expect(decades, address).toBeGreaterThan(0);
      // every decade, the jump to the latest year, the way back to the top, half a row of air
      // for each century
      expect(nav?.getAttribute("style"), address).toBe(
        `--rows:${String(2 + decades + centuries / 2)}`,
      );
    }
    const css = await styles(realSite);
    // the rows shrink with the window down to the height where the row to the top switches off
    expect(css).toMatch(/--row:min\([^;{}]*max\(100vh, ?32rem\)[^;{}]*var\(--rows\)/);
    expect(css).toContain("line-height:var(--row)");
  });

  it("turns the verbs of the statement into doors to their threads", async () => {
    const home = await page(realSite, "/");
    const doors = home
      .querySelectorAll("h1.statement a")
      .map((link) => [text(link), link.getAttribute("href")]);
    expect(doors).toEqual([
      ["learned", "/domain/learning/"],
      ["calculate", "/domain/hardware/"],
      ["see", "/domain/vision/"],
      ["speak", "/domain/language/"],
      ["act", "/domain/robotics/"],
    ]);
    for (const [, address] of doors) {
      expect(text((await page(realSite, address ?? "")).querySelector("h1"))).not.toBe("");
    }
    expect(text(home.querySelector("h1"))).toContain(
      "How machines learned to calculate, see, speak and act.",
    );
  });

  it("keeps selectors a browser may not know in rules of their own", async () => {
    // one unknown selector in a list makes a browser drop the whole rule
    const css = await styles(realSite);
    const lists = [...css.matchAll(/([^{}]+)\{/g)].map((match) => match[1] ?? "");
    const mixed = lists.filter(
      (list) => (list.includes(":target-current") || list.includes(":has(")) && list.includes(","),
    );
    expect(mixed).toEqual([]);
    expect(css).toContain(".years a[aria-current]");
  });

  /** The schema.org descriptions of a page, by their type. */
  const structured = (document: HTMLElement): Map<string, Record<string, unknown>> =>
    new Map(
      document
        .querySelectorAll('script[type="application/ld+json"]')
        .map((block) => JSON.parse(block.text) as Record<string, unknown>)
        .map((data) => [String(data["@type"]), data]),
    );

  it("describes the timeline as an open dataset on the front page and nowhere else", async () => {
    const home = structured(await page(realSite, "/"));
    expect([...home.keys()].sort()).toEqual(["Dataset", "WebSite"]);
    const dataset = home.get("Dataset");
    expect(dataset).toMatchObject({
      url: "https://eraofai.org/",
      license: "https://creativecommons.org/licenses/by/4.0/",
      distribution: { contentUrl: "https://eraofai.org/events.json" },
    });
    expect(String(dataset?.temporalCoverage)).toMatch(/^1700\/\d{4}$/);
    expect(home.get("WebSite")).toMatchObject({ name: "AI Era", url: "https://eraofai.org/" });
    for (const route of ["/events/1950-turing-test/", "/domain/language/", "/recent/"]) {
      expect(structured(await page(realSite, route)).has("Dataset"), route).toBe(false);
    }
  });

  it("describes an event to search engines as an article with its sources and its place on the site", async () => {
    const document = await page(realSite, "/events/2017-transformer/");
    const data = structured(document);
    expect([...data.keys()].sort()).toEqual(["Article", "BreadcrumbList"]);
    const url = "https://eraofai.org/events/2017-transformer/";
    const article = data.get("Article");
    expect(article).toMatchObject({
      headline: text(document.querySelector("h1")),
      description: text(document.querySelector(".article__summary")),
      url,
      mainEntityOfPage: url,
      temporalCoverage: "2017-06-12",
      about: ["Language", "Learning"],
      isPartOf: { "@type": "WebSite", url: "https://eraofai.org/" },
    });
    // every source the page shows, and no other
    const shown = document
      .querySelectorAll("a[data-source]")
      .map((link) => link.getAttribute("href"));
    expect((article?.citation as { url: string }[]).map((source) => source.url)).toEqual(shown);
    expect(shown.length).toBeGreaterThan(0);
    // the day the event joined the timeline, where the build knows it
    expect(Number.isNaN(Date.parse(String(article?.datePublished)))).toBe(false);
    const crumbs = data.get("BreadcrumbList")?.itemListElement as { name: string; item: string }[];
    expect(crumbs.map((crumb) => crumb.item)).toEqual([
      "https://eraofai.org/",
      "https://eraofai.org/domain/language/",
      url,
    ]);
    expect(crumbs.map((crumb) => crumb.name).slice(0, 2)).toEqual(["AI Era", "Language"]);
    // the tab and a search result name the year; the card of a shared link keeps the bare title
    expect(text(document.querySelector("title"))).toBe(
      "'Attention Is All You Need' introduces the transformer (2017) · AI Era",
    );
  });

  it("describes a domain to search engines as a list of its events, and titles it by what it is", async () => {
    const document = await page(realSite, "/domain/robotics/");
    const data = structured(document);
    expect([...data.keys()].sort()).toEqual(["BreadcrumbList", "CollectionPage"]);
    const list = data.get("CollectionPage")?.mainEntity as {
      numberOfItems: number;
      itemListElement: { position: number; url: string }[];
    };
    const entries = document.querySelectorAll(".entry");
    expect(list.numberOfItems).toBe(entries.length);
    expect(list.itemListElement.map((item) => item.url)).toEqual(
      entries.map(
        (entry) => `https://eraofai.org/events/${entry.getAttribute("data-event") ?? ""}/`,
      ),
    );
    expect(list.itemListElement.map((item) => item.position)).toEqual(
      entries.map((_, index) => index + 1),
    );
    expect(text(document.querySelector("title"))).toBe(
      "Robotics: a history of artificial intelligence · AI Era",
    );
    const description = document.querySelector('meta[name="description"]')?.getAttribute("content");
    expect(description).toMatch(
      new RegExp(
        `^Machines that sense and act in the physical world\\. ${String(entries.length)} events from \\d{4} to \\d{4} on the AI Era timeline`,
      ),
    );
  });

  it("draws a page once: the faces of its two fonts are optional and their latin files preloaded", async () => {
    // a face that swaps in when it arrives rewraps every line a moment after the first paint
    const home = await page(realSite, "/");
    const preloaded = home
      .querySelectorAll('link[rel="preload"][as="font"]')
      .map((link) => link.getAttribute("href"));
    expect(preloaded).toHaveLength(2);
    const faces = [...home.querySelectorAll("style")].map((style) => text(style)).join("");
    expect(faces.match(/font-display:optional/g)).toHaveLength(4);
    expect(faces).not.toContain("font-display:swap");
    for (const file of preloaded) expect(faces).toContain(file ?? "!");
  });

  it("ships one inline script, for the theme switch, the decade on screen and the search, and loads only the visit counter", async () => {
    for (const file of await htmlFiles(realSite)) {
      const document = parse(await readFile(file, "utf8"));
      // a description of the data for search engines is not a program
      const scripts = document.querySelectorAll('script:not([type="application/ld+json"])');
      const inline = scripts.filter((script) => !script.hasAttribute("src"));
      const loaded = scripts.filter((script) => script.hasAttribute("src"));
      expect(inline, file).toHaveLength(1);
      expect(inline[0]?.text, file).toContain("data-theme-switch");
      expect(inline[0]?.text, file).toContain("aria-current");
      expect(
        loaded.map((script) => [script.getAttribute("src"), script.hasAttribute("async")]),
        file,
      ).toEqual([["https://gc.zgo.at/count.js", true]]);
      // the switch stays hidden until the script that runs it has loaded
      expect(
        document.querySelector("button[data-theme-switch]")?.hasAttribute("hidden"),
        file,
      ).toBe(true);
    }
  });
});

describe("a year of the timeline", () => {
  /** The schema.org descriptions of a page, by their type. */
  const structured = (document: HTMLElement): Map<string, Record<string, unknown>> =>
    new Map(
      document
        .querySelectorAll('script[type="application/ld+json"]')
        .map((block) => JSON.parse(block.text) as Record<string, unknown>)
        .map((data) => [String(data["@type"]), data]),
    );
  /** The years of a built site that have a page of their own. */
  const years = async (site: string): Promise<string[]> =>
    existsSync(path.join(site, "year"))
      ? (await readdir(path.join(site, "year"))).filter((name) => /^\d{4}$/.test(name)).sort()
      : [];

  it("gives a page to a year from four events on, and to no other", async () => {
    // the fixtures hold three events in three years: none of their years stands alone
    expect(await years(fixtureSite)).toEqual([]);
    const built = await years(realSite);
    expect(built.length).toBeGreaterThan(0);
    for (const year of built) {
      const document = await page(realSite, `year/${year}`);
      const entries = document.querySelectorAll("[data-event-of-year]");
      const links = entries.map(
        (entry) => `https://eraofai.org/events/${entry.getAttribute("data-event-of-year") ?? ""}/`,
      );
      expect(entries.length).toBeGreaterThanOrEqual(4);
      // the events of that year and no other, oldest first, each leading to its page
      const dates = entries.map((entry) => entry.querySelector("time")?.getAttribute("datetime"));
      expect(dates.every((date) => date?.startsWith(year))).toBe(true);
      expect(dates).toEqual([...dates].sort());
      expect(entries.map((entry) => entry.querySelector("a")?.getAttribute("href"))).toEqual(
        links.map((link) => link.replace("https://eraofai.org/", "/")),
      );
      expect(text(document.querySelector("title"))).toBe(
        `${year} in the history of artificial intelligence · AI Era`,
      );
      expect(text(document.querySelector("main h1"))).toMatch(
        new RegExp(`^${year}\\. \\d+ events? in the history of AI\\.$`),
      );
      // the way back into the list, to the year itself
      expect(document.querySelector(".strip__note a")?.getAttribute("href")).toBe(
        `${BASE}#${year}`,
      );
      // what a search engine reads is the list the page shows
      const list = structured(document).get("CollectionPage");
      expect(list).toMatchObject({ name: `${year} in the history of artificial intelligence` });
      expect(
        (list?.mainEntity as { itemListElement: { url: string }[] }).itemListElement.map(
          (item) => item.url,
        ),
      ).toEqual(links);
      // and the same in Markdown
      const twin = await readFile(path.join(realSite, "year", year, "index.md"), "utf8");
      expect(twin.startsWith(`# ${year} in the history of artificial intelligence\n`)).toBe(true);
      expect(
        twin.split("\n").filter((line) => line.startsWith("- ") && line.includes("/events/")),
      ).toHaveLength(entries.length);
    }
    // named for agents, and in the sitemap
    expect(await readFile(path.join(realSite, "llms.txt"), "utf8")).toContain(
      "- Years with a page of their own: [",
    );
    expect(await readFile(path.join(realSite, "sitemap.xml"), "utf8")).toContain(
      `<loc>https://eraofai.org/year/${built[0] ?? ""}/</loc>`,
    );
  });

  it("carries in the sitemap the day a page's events last changed", async () => {
    const sitemap = await readFile(path.join(realSite, "sitemap.xml"), "utf8");
    const day = "<lastmod>\\d{4}-\\d\\d-\\d\\d</lastmod></url>";
    expect(sitemap).toMatch(new RegExp(`<url><loc>https://eraofai\\.org/</loc>${day}`));
    expect(sitemap).toMatch(
      new RegExp(`<url><loc>https://eraofai\\.org/events/2017-transformer/</loc>${day}`),
    );
    // a page that is new with every build has no day of its own
    for (const route of ["anniversaries/", "recent/", "propose/"]) {
      expect(sitemap).toContain(`<url><loc>https://eraofai.org/${route}</loc></url>`);
    }
  });
});

describe("round anniversaries", () => {
  it("list every fifth anniversary of the next twelve months, dated as its event is", async () => {
    for (const site of [fixtureSite, realSite]) {
      const document = await page(site, "/anniversaries/");
      // the twelve months the page counts are the years of its title
      const counted = text(document.querySelector("title")).match(/history: (\d{4})–(\d{4})/);
      expect(counted).not.toBeNull();
      const list = document.querySelector("[data-anniversaries]");
      if (list === null) {
        // whether one of three events has one depends on the day of the build
        expect(text(document.querySelector("main h1"))).toBe(
          "Round anniversaries. None in the next twelve months.",
        );
        expect(document.querySelector("[data-empty]")).not.toBeNull();
        continue;
      }
      const from = list.getAttribute("data-from") ?? "";
      const till = list.getAttribute("data-till") ?? "";
      expect([from.slice(0, 4), till.slice(0, 4)]).toEqual([counted?.[1], counted?.[2]]);
      const { events } = JSON.parse(await readFile(path.join(site, "events.json"), "utf8")) as {
        events: { id: string; date: string }[];
      };
      const dated = new Map(events.map(({ id, date }) => [id, date]));
      const entries = list.querySelectorAll("[data-anniversary]");
      expect(entries.length).toBeGreaterThan(0);
      for (const entry of entries) {
        const id = entry.getAttribute("data-anniversary") ?? "";
        const years = Number(entry.getAttribute("data-years"));
        const date = entry.querySelector("time")?.getAttribute("datetime") ?? "";
        const event = dated.get(id);
        expect(years > 0 && years % 5 === 0).toBe(true);
        expect(Number(date.slice(0, 4)) - Number(event?.slice(0, 4))).toBe(years);
        // the anniversary keeps the precision of the event's date and falls in the time
        expect(date.length).toBe(event?.length);
        expect(from.slice(0, date.length) <= date && date <= till.slice(0, date.length)).toBe(true);
        // a year alone counts from the day that year begins
        if (date.length === 4) expect(`${date}-01-01` >= from).toBe(true);
        expect(entry.querySelector("a")?.getAttribute("href")).toBe(`${BASE}events/${id}/`);
      }
      expect(text(document.querySelector("main h1"))).toBe(
        `Round anniversaries. ${String(entries.length)} in the next twelve months.`,
      );
    }
  });

  it("say the same in Markdown", async () => {
    for (const site of [fixtureSite, realSite]) {
      const twin = await readFile(path.join(site, "anniversaries/index.md"), "utf8");
      expect(twin.startsWith("# Round anniversaries in AI history\n")).toBe(true);
      expect(twin).toContain("- This page in HTML: https://eraofai.org/anniversaries/");
      const shown = (await page(site, "/anniversaries/")).querySelectorAll("[data-anniversary]");
      const lines = twin.split("\n").filter((line) => / years? since .+: \[/.test(line));
      expect(lines).toHaveLength(shown.length);
      for (const line of lines) {
        // the date of the anniversary, the years, the date of the event, its title and its fields
        expect(line).toMatch(
          /^- (?:\d{4}|[A-Z][a-z]+ \d{4}|\d{1,2} [A-Z][a-z]+ \d{4}): \d+ years? since .+: .+\]\(https:\/\/eraofai\.org\/events\/.+\/index\.md\) \([^)]*\)$/,
        );
      }
    }
  });
});

describe("the technologies map", () => {
  const lane = (document: HTMLElement, id: string): HTMLElement | null =>
    document.querySelector(`.tmap__row[data-technology="${id}"]`);
  const ticks = (row: HTMLElement | null | undefined): string[] =>
    (row?.querySelectorAll("[data-tick]") ?? []).map(
      (tick) => tick.getAttribute("data-tick") ?? "",
    );
  /** The strokes of the strip that are not dimmed. */
  const lit = (document: HTMLElement): string[] =>
    document
      .querySelectorAll(".strip [data-tick]")
      .filter((tick) => !tick.classList.contains("strip__tick--dim"))
      .map((tick) => tick.getAttribute("data-tick") ?? "");
  const read = (site: string, file: string): Promise<string> =>
    readFile(path.join(site, file), "utf8");
  /** The schema.org descriptions of a page, by their type. */
  const described = (document: HTMLElement): Map<string, Record<string, unknown>> =>
    new Map(
      document
        .querySelectorAll('script[type="application/ld+json"]')
        .map((block) => JSON.parse(block.text) as Record<string, unknown>)
        .map((entry) => [String(entry["@type"]), entry]),
    );

  it("gives every technology a lane, with one stroke per event of that technology where the scale of the map puts it", async () => {
    const map = await page(fixtureSite, "technologies");
    expect(map.querySelectorAll(".tmap__row")).toHaveLength(TECHNOLOGIES.length);
    expect(map.querySelectorAll("[data-lane]")).toHaveLength(TECHNOLOGIES.length);
    expect(ticks(lane(map, "neural-networks"))).toEqual(["2012-alexnet"]);
    expect(ticks(lane(map, "computer-vision"))).toEqual(["2012-alexnet"]);
    expect(ticks(lane(map, "robots"))).toEqual([]);
    // the same name and the same link as on the strip, on a scale of the map's own: a stroke
    // stands where the three eras put it (lib/scale.ts)
    const home = await page(fixtureSite, "");
    const onStrip = home.querySelector('.strip [data-tick="2012-alexnet"]');
    const onLane = lane(map, "neural-networks")?.querySelector("[data-tick]");
    expect(onLane?.getAttribute("title")).toBe(onStrip?.getAttribute("title"));
    expect(onLane?.getAttribute("href")).toBe(onStrip?.getAttribute("href"));
    const scale = mapScale(new Date().getUTCFullYear() + 1);
    const at = positionOnMap("2012-09-30", scale);
    expect(onLane?.getAttribute("style")).toBe(`left:${String(at)}%;--at:${String(at)}`);
    // the scale is named over the lanes: each era by the year it begins, on the width it takes, so
    // that the year stands where its guide does, and by the word "today" at the end of the lanes
    expect(
      map
        .querySelectorAll(".tmap__eras > span")
        .map((era) => [text(era), era.getAttribute("style")]),
    ).toEqual([
      ["1700", "width:13%"],
      ["1940", "width:34%"],
      ["2010", "width:53%"],
      ["today", undefined],
    ]);
    expect(map.querySelector(".tmap__eras > span:last-child")?.getAttribute("class")).toBe(
      "tmap__today",
    );
    const place = (year: number): string | null =>
      `left:${String(positionOnMap(String(year), scale))}%`;
    const years = [
      1750, 1800, 1850, 1900, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2015, 2020, 2025,
    ];
    expect(
      map
        .querySelectorAll(".tmap__guides .tmap__guide")
        .map((guide) => [
          guide.getAttribute("style"),
          guide.classList.contains("tmap__guide--era"),
        ]),
    ).toEqual(years.map((year) => [place(year), year === 1940 || year === 2010]));
    // every lane holds the two where an era begins, for a screen that does not show the guides of
    // the body: there the names stand over the lanes, and the guides would run through them
    for (const row of map.querySelectorAll(".tmap__row")) {
      expect(
        row
          .querySelectorAll(".tmap__lane .tmap__guide")
          .map((guide) => [
            guide.getAttribute("style"),
            guide.classList.contains("tmap__guide--era"),
          ]),
        row.getAttribute("data-technology") ?? "",
      ).toEqual([
        [place(1940), true],
        [place(2010), true],
      ]);
    }
    // the round years under the lanes stand on the same scale, each where its guide is, and the
    // word "today" ends their row, as it ends the eras over the lanes. The last round year is left
    // without a name: it would stand on the word
    expect(
      map
        .querySelectorAll(".tmap__axis span")
        .map((mark) => [text(mark), mark.getAttribute("style")]),
    ).toEqual([
      ...[1800, 1900, 1950, 1970, 1990, 2015, 2020].map((year) => [String(year), place(year)]),
      ["today", "left:100%"],
    ]);
    // under a lane, the years of its rule: the one event of a lane, and nothing under a lane
    // without events
    const ends = lane(map, "neural-networks")?.querySelector(".tmap__ends");
    expect(text(ends)).toBe("2012");
    expect(ends?.getAttribute("aria-hidden")).toBe("true");
    expect(ends?.firstElementChild?.getAttribute("style")).toBe(
      `--from:${String(at)}%;--room:calc(0% + 1px)`,
    );
    expect(lane(map, "robots")?.querySelector(".tmap__ends")).toBeNull();
    // the count is said once to a screen reader: the figure is hidden, the words are not
    const name = lane(map, "neural-networks")?.querySelector(".tmap__name");
    expect(name?.querySelector("sup")?.getAttribute("aria-hidden")).toBe("true");
    expect(text(name?.querySelector(".vh"))).toBe("1 event");
    // no event of the fixtures is two years old or younger: no dashed stroke, and no legend for one
    expect(map.querySelectorAll(".tmap__lane .strip__tick--new")).toHaveLength(0);
    expect(map.querySelector(".tmap__legend")).toBeNull();
    // a lane says from when to when, or that it is empty
    expect(text(lane(map, "neural-networks")?.querySelector(".tmap__years"))).toBe("2012");
    expect(text(lane(map, "robots")?.querySelector(".tmap__years"))).toBe("no events yet");
    expect(lane(map, "robots")?.querySelector(".tmap__span")).toBeNull();
    expect(lane(map, "neural-networks")?.querySelector(".tmap__span")).not.toBeNull();
    // the drawing is decoration: the names of the lanes carry the links
    for (const row of map.querySelectorAll(".tmap__row")) {
      expect(row.querySelector(".tmap__lane")?.getAttribute("aria-hidden")).toBe("true");
      expect(row.querySelector(".tmap__name a")?.getAttribute("href")).toBe(
        `${BASE}technologies/${row.getAttribute("data-technology")}/`,
      );
    }
    expect(text(map.querySelector("h1"))).toMatch(/^Technologies\.\s*When each appeared/);
    expect(text(map.querySelector(".strip__note")).replace(/\s+/g, " ")).toMatch(
      /^On the map: 1 of 3 events\. The rest are laws, companies, novels and films, and events that only react to a technology, such as a report, an accident or a market collapse\.$/,
    );
  });

  it("puts the lanes in the order in which their technologies appeared", async () => {
    const map = await page(fixtureSite, "technologies");
    const order = map
      .querySelectorAll(".tmap__row")
      .map((row) => row.getAttribute("data-technology") ?? "");
    // the two that have an event come first; a technology without events follows the list
    expect(order.slice(0, 2).sort()).toEqual(["computer-vision", "neural-networks"]);
    expect(order.slice(2)).toEqual(
      TECHNOLOGY_IDS.filter((id) => !["computer-vision", "neural-networks"].includes(id)),
    );
  });

  it("shows only the events of the chosen technology, lights them on the strip and marks it in its row", async () => {
    const vision = await page(fixtureSite, "technologies/computer-vision");
    expect(ids(vision)).toEqual(["2012-alexnet"]);
    expect(lit(vision)).toEqual(["2012-alexnet"]);
    expect(text(vision.querySelector('[data-technologies-nav] a[aria-current="page"]'))).toMatch(
      /^Computer vision\s*1 events/,
    );
    // the name of the technology as the statement, what it is as the promise under it
    expect(text(vision.querySelector("h1"))).toBe("Computer vision.");
    expect(text(vision.querySelector("h1 + p.promise"))).toBe(
      "Machines that find and read what is in an image.",
    );
    expect(vision.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
      "https://eraofai.org/technologies/computer-vision/",
    );
    expect(vision.querySelector('meta[name="description"]')?.getAttribute("content")).toBe(
      "Machines that find and read what is in an image. 1 event from 2012 on the AI Era timeline, each with its sources.",
    );
    expect(text(vision.querySelector("title"))).toBe("History of computer vision · AI Era");
    // a label that alone would read as something else: the title names the technology
    const speech = await page(fixtureSite, "technologies/speech");
    expect(text(speech.querySelector("title"))).toBe("History of speech technology · AI Era");
  });

  it("keeps the fields in reach on a technology's page, and the map free of the row it draws", async () => {
    const vision = await page(fixtureSite, "technologies/computer-vision");
    // no row of domains there: it opens pages of another kind and filters nothing, and every event
    // of the list names its own domains
    expect(vision.querySelector('nav[aria-label="Fields"]')).toBeNull();
    const row = vision.querySelector("[data-technologies-nav]");
    const links = row?.querySelectorAll("a").map((a) => a.getAttribute("href"));
    expect(links).toHaveLength(TECHNOLOGIES.length + 1);
    expect(links?.[0]).toBe(`${BASE}technologies/`);
    expect(text(row?.querySelector("a")).replace(/\s+/g, " ")).toMatch(
      /^Technologies 17 technologies$/,
    );
    for (const technology of TECHNOLOGIES) {
      expect(links).toContain(`${BASE}technologies/${technology.id}/`);
    }

    const map = await page(fixtureSite, "technologies");
    // on the map itself the lanes are the row of technologies: no second row above them
    expect(map.querySelector("[data-technologies-nav]")).toBeNull();
    expect(map.querySelector('nav[aria-label="Fields"]')).toBeNull();

    for (const route of ["", "domain/vision/", "events/2012-alexnet/", "recent/", "propose/"]) {
      expect(
        (await page(fixtureSite, route)).querySelector("[data-technologies-nav]"),
        route,
      ).toBeNull();
    }
  });

  it("makes a row of words one line that moves sideways on a phone, with the page's own link in view", async () => {
    // wrapped, the row of domains stood five lines over the content and the row of technologies
    // eight. The line is the line of decades', and the script keeps the open page's link in it.
    const css = await styles(realSite);
    for (const rule of [
      /@media \(width<=47\.999rem\)\{[^@]*\.domains\{[^}]*flex-wrap:nowrap/,
      /@media \(width<=47\.999rem\)\{[^@]*\.domains\{[^}]*overflow-x:auto/,
      // placed by the page, the hidden words of a count reached past the screen and made it scroll
      // sideways: the row places and clips them
      /@media \(width<=47\.999rem\)\{[^@]*\.domains\{[^}]*position:relative/,
      /@media \(width<=47\.999rem\)\{[^@]*\.domains a\{[^}]*line-height:2\.25rem/,
      // the arrow on the fade is the size of the row's words: at a smaller size it stood above
      // their middle (the minifier writes a pseudo-element with one colon)
      /@media \(width<=47\.999rem\)\{[^@]*\.domains:after\{[^@]*font-size:1rem/,
    ]) {
      expect(css).toMatch(rule);
    }
    const home = await page(realSite, "/");
    const script = home.querySelector("script:not([src]):not([type])")?.textContent ?? "";
    expect(script).toContain('for (const row of document.querySelectorAll(".domains"))');
    expect(script).toContain("row.querySelector('a[aria-current=\"page\"]')");
    // the stylesheet stands after the script in the head: on a slow line the page is ready before
    // it has arrived, and the row is still wrapped. It is read again as each stylesheet comes in,
    // and a row moved since is left where it is
    expect(script).toContain('sheet.addEventListener("load", startRow)');
    expect(script).toContain("row.scrollLeft !== 0");
  });

  it("keeps the name, the links and the icons of the head on one line on a phone, and gives the links a line of their own on the smallest", async () => {
    const css = await styles(realSite);
    // 360 to 480 pixels wide the links fit beside the name only set as small as a note of the site,
    // a step closer to the name and to one another: at the size of the site they wrapped under it
    // the bundler leaves the two ends of the range as two conditions
    const phone = "@media \\(width>=22\\.5rem\\) and \\(width<=29\\.999rem\\)\\{";
    expect(css).toMatch(new RegExp(`${phone}[^@]*\\.head\\{gap:1rem\\}`));
    expect(css).toMatch(new RegExp(`${phone}[^@]*\\.head__links\\{[^}]*font-size:\\.8125rem`));
    expect(css).toMatch(new RegExp(`${phone}[^@]*\\.head__links\\{[^}]*gap:\\.75rem`));
    // the icons keep a step between them: closer, the boxes of a thumb overlap
    expect(css).toMatch(new RegExp(`${phone}[^@]*\\.head__tools\\{[^}]*gap:1rem`));
    // set at the smaller size, the line of the icons sits higher over its baseline: the icon goes
    // lower on it, to keep the middle of the letters
    expect(css).toMatch(new RegExp(`${phone}[^@]*\\.head \\.icon\\{vertical-align:-\\.275em\\}`));
    // the smallest phones have no room for all of it: the icons stay beside the name, and the links
    // take a line of their own, from their start
    const smallest = "@media \\(width<=22\\.499rem\\)\\{";
    expect(css).toMatch(new RegExp(`${smallest}[^@]*\\.head__end\\{display:contents\\}`));
    // the minifier writes the declarations of a rule in its own order: each is asked for alone
    for (const declaration of ["flex-basis:100%", "justify-content:flex-start", "gap:1rem"]) {
      expect(css).toMatch(
        new RegExp(`${smallest}[^@]*\\.head__links\\{[^}]*${declaration.replaceAll(".", "\\.")}`),
      );
    }
  });

  it("says so when a technology has no events yet, and offers to propose one", async () => {
    const robots = await page(fixtureSite, "technologies/robots");
    expect(ids(robots)).toEqual([]);
    expect(lit(robots)).toEqual([]);
    expect(text(robots.querySelector("[data-empty]"))).toContain(
      "No events in this technology yet.",
    );
    expect(robots.querySelector("[data-empty] a")?.getAttribute("href")).toBe(`${BASE}propose/`);
  });

  it("names the technologies of an event on its page, and nothing where it has none", async () => {
    const alexnet = await page(fixtureSite, "events/2012-alexnet");
    expect(
      alexnet.querySelectorAll("[data-technologies] a").map((a) => a.getAttribute("href")),
    ).toEqual([`${BASE}technologies/neural-networks/`, `${BASE}technologies/computer-vision/`]);
    const turing = await page(fixtureSite, "events/1950-turing-test");
    expect(turing.querySelector("[data-technologies]")).toBeNull();
  });

  it("carries the technologies in events.json as they are written, under the same version", async () => {
    const file = JSON.parse(await read(fixtureSite, "events.json")) as {
      schema_version: number;
      events: { id: string; technologies?: string[] }[];
    };
    expect(file.schema_version).toBe(1);
    expect(file.events.map((event) => event.technologies)).toEqual([
      undefined,
      undefined,
      ["neural-networks", "computer-vision"],
    ]);
  });

  it("says the same in Markdown", async () => {
    const map = await read(fixtureSite, "technologies/index.md");
    expect(map.startsWith("# Technologies on the AI Era timeline\n")).toBe(true);
    expect(map).toContain(
      "On the map: 1 of 3 events, in 17 technologies. The rest are laws, companies, novels and films, and events that only react to a technology, such as a report, an accident or a market collapse.",
    );
    expect(map).toContain(
      "## Neural networks and deep learning\n\n> Networks of simple units trained on data, from artificial neurons to deep learning.\n\n1 event, 2012 to 2012. [The technology's page in HTML](https://eraofai.org/technologies/neural-networks/)",
    );
    expect(map).toContain(
      "## Robots and automatons\n\n> Machines that sense and act in the physical world, from clockwork automatons to humanoids.\n\nNo events yet.",
    );
    const vision = await read(fixtureSite, "technologies/computer-vision/index.md");
    expect(vision.startsWith("# Computer vision on the AI Era timeline\n")).toBe(true);
    expect(vision).toContain("1 event, 2012 to 2012.");
    expect(vision).toContain("[All technologies](https://eraofai.org/technologies/index.md)");
    expect(vision).toContain(
      "[Neural networks and deep learning](https://eraofai.org/technologies/neural-networks/index.md)",
    );
    expect(vision).not.toContain("1950-turing-test");
    const event = await read(fixtureSite, "events/2012-alexnet/index.md");
    expect(event).toContain("- Technologies: Neural networks and deep learning, Computer vision");
    expect(event).toContain(
      "- [Technologies](https://eraofai.org/technologies/index.md): [Neural networks and deep learning](https://eraofai.org/technologies/neural-networks/index.md), [Computer vision](https://eraofai.org/technologies/computer-vision/index.md)",
    );
    expect(await read(fixtureSite, "events/1950-turing-test/index.md")).not.toContain(
      "- Technologies:",
    );
  });

  it("stands every event of the published timeline on the page of each technology it names, oldest first", async () => {
    const file = JSON.parse(await read(realSite, "events.json")) as {
      events: { id: string; date: string; technologies?: string[] }[];
    };
    const expected = new Map<string, string[]>();
    for (const event of file.events) {
      for (const technology of event.technologies ?? []) {
        expected.set(technology, [...(expected.get(technology) ?? []), event.id]);
      }
    }
    // every technology is a line: no lane is empty on the real timeline
    expect([...expected.keys()].sort()).toEqual([...TECHNOLOGY_IDS].sort());
    const map = await page(realSite, "technologies");
    const seen = new Set<string>();
    for (const technology of TECHNOLOGIES) {
      const id = technology.id;
      const events = expected.get(id) ?? [];
      expect(events.length, id).toBeGreaterThanOrEqual(2);
      expect(ticks(lane(map, id)), id).toEqual(events);
      expect(ids(await page(realSite, `technologies/${id}`)), id).toEqual(events);
      for (const event of events) seen.add(event);
    }
    // an event that names no technology is on no page of a technology
    expect(seen.size).toBeLessThan(file.events.length);
    expect(text(map.querySelector(".strip__note")).replace(/\s+/g, " ")).toBe(
      `On the map: ${String(seen.size)} of ${String(file.events.length)} events. The rest are laws, companies, novels and films, and events that only react to a technology, such as a report, an accident or a market collapse.`,
    );
  });

  it("describes the map and a technology to search engines as lists", async () => {
    const map = await page(realSite, "technologies");
    const ofMap = described(map);
    expect([...ofMap.keys()].sort()).toEqual(["BreadcrumbList", "CollectionPage"]);
    const list = ofMap.get("CollectionPage")?.mainEntity as {
      numberOfItems: number;
      itemListElement: { position: number; name: string; url: string }[];
    };
    const rows = map.querySelectorAll(".tmap__row");
    expect(list.numberOfItems).toBe(rows.length);
    expect(list.itemListElement.map((item) => item.url)).toEqual(
      rows.map((row) => `https://eraofai.org/technologies/${row.getAttribute("data-technology")}/`),
    );
    expect(list.itemListElement.map((item) => item.position)).toEqual(
      rows.map((_, index) => index + 1),
    );
    expect(list.itemListElement.map((item) => item.name)).toEqual(
      rows.map(
        (row) => TECHNOLOGIES.find(({ id }) => id === row.getAttribute("data-technology"))?.label,
      ),
    );
    expect(text(map.querySelector("title"))).toBe(
      "Technologies: when each appeared, 1700 to today · AI Era",
    );

    const vision = await page(realSite, "technologies/computer-vision");
    const ofVision = described(vision);
    expect([...ofVision.keys()].sort()).toEqual(["BreadcrumbList", "CollectionPage"]);
    const crumbs = ofVision.get("BreadcrumbList")?.itemListElement as { item: string }[];
    expect(crumbs.map((crumb) => crumb.item)).toEqual([
      "https://eraofai.org/",
      "https://eraofai.org/technologies/",
      "https://eraofai.org/technologies/computer-vision/",
    ]);
  });

  it("dashes the strokes of the last two years and no others, and says so once under the map", async () => {
    const file = JSON.parse(await read(realSite, "events.json")) as {
      events: { id: string; date: string; technologies?: string[] }[];
    };
    const onMap = file.events.filter((event) => (event.technologies?.length ?? 0) > 0);
    // the timeline is kept up to date, so events of the last two years always stand on the map
    const recent = onMap
      .filter((event) => isRecent(event.date))
      .map((event) => event.id)
      .sort();
    expect(recent.length).toBeGreaterThan(0);
    expect(recent.length).toBeLessThan(onMap.length);
    const map = await page(realSite, "technologies");
    // an event of two technologies is dashed in both of its lanes: counted once here
    const dashed = new Set(
      map
        .querySelectorAll(".tmap__lane .strip__tick--new")
        .map((tick) => tick.getAttribute("data-tick") ?? ""),
    );
    expect([...dashed].sort()).toEqual(recent);
    expect(text(map.querySelector(".tmap__legend")).replace(/\s+/g, " ")).toBe(
      "Three eras, each drawn to its own scale. A dashed stroke marks an event of the last two years, with less time to be judged than the rest.",
    );
  });

  it("leads, under the map, from the first event of each technology to its latest one", async () => {
    const file = JSON.parse(await read(realSite, "events.json")) as {
      events: { id: string; date: string; technologies?: string[] }[];
    };
    const oldestFirst = [...file.events].sort(
      (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
    );
    const map = await page(realSite, "technologies");
    const items = map.querySelectorAll(".tindex li");
    const rows = map.querySelectorAll(".tmap__row");
    expect(items).toHaveLength(rows.length);
    items.forEach((item, index) => {
      const id = rows[index]?.getAttribute("data-technology") ?? "";
      const ofTechnology = oldestFirst.filter((event) => event.technologies?.includes(id));
      expect(ofTechnology.length, id).toBeGreaterThanOrEqual(2);
      expect(
        item.querySelectorAll("a").map((a) => a.getAttribute("href")),
        id,
      ).toEqual([
        `${BASE}technologies/${id}/`,
        `${BASE}events/${ofTechnology[0]?.id ?? ""}/`,
        `${BASE}events/${ofTechnology.at(-1)?.id ?? ""}/`,
      ]);
      expect(text(item.querySelector(".tindex__ends")).replace(/\s+/g, " "), id).toMatch(
        /^From .+ \(\d{4}\) to .+ \(\d{4}\)\.$/,
      );
    });
  });

  it("carries the text of the list in the row of the map, where the list is not shown: on a phone the map stands alone", async () => {
    const map = await page(realSite, "technologies");
    const rows = map.querySelectorAll(".tmap__row");
    expect(rows.map((row) => row.querySelectorAll(".tmap__more").length)).toEqual(
      TECHNOLOGIES.map(() => 1),
    );
    map.querySelectorAll(".tindex li").forEach((item, index) => {
      const id = rows[index]?.getAttribute("data-technology") ?? "";
      const more = rows[index]?.querySelector(".tmap__more");
      const links = (of: HTMLElement | null | undefined) =>
        of?.querySelectorAll("a").map((a) => a.getAttribute("href")) ?? [];
      expect(links(more), id).toEqual(links(item).slice(1));
      expect(text(more?.querySelector(".small")), id).toBe(text(item.querySelector(".small")));
      expect(text(more?.querySelector(".tindex__ends")).replace(/\s+/g, " "), id).toBe(
        text(item.querySelector(".tindex__ends")).replace(/\s+/g, " "),
      );
    });
  });

  it("says under each lane, at the ends of its rule, the year of its first stroke and of its last", async () => {
    const file = JSON.parse(await read(realSite, "events.json")) as {
      events: { id: string; date: string; technologies?: string[] }[];
    };
    const oldestFirst = [...file.events].sort(
      (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
    );
    const map = await page(realSite, "technologies");
    const scale = mapScale(new Date().getUTCFullYear() + 1);
    for (const row of map.querySelectorAll(".tmap__row")) {
      const id = row.getAttribute("data-technology") ?? "";
      const ofTechnology = oldestFirst.filter((event) => event.technologies?.includes(id));
      const first = ofTechnology[0]?.date.slice(0, 4) ?? "";
      const last = ofTechnology.at(-1)?.date.slice(0, 4) ?? "";
      // like the lane, the years are decoration: the sentence under them says them too
      const ends = row.querySelector(".tmap__ends");
      expect(ends?.getAttribute("aria-hidden"), id).toBe("true");
      expect(text(ends), id).toBe(`${first}${last}`);
      // the same place as the rule of the lane: that of the date, not of its year alone
      const from = positionOnMap(ofTechnology[0]?.date ?? "", scale);
      const room =
        Math.round((positionOnMap(ofTechnology.at(-1)?.date ?? "", scale) - from) * 100) / 100;
      expect(ends?.firstElementChild?.getAttribute("style"), id).toBe(
        `--from:${String(from)}%;--room:calc(${String(room)}% + 1px)`,
      );
      expect(text(row.querySelector(".tindex__when")), id).toBe(
        first === last ? `, ${first}` : `, ${first} to ${last}`,
      );
      // a sentence ends with a period, with its years and without them
      expect(text(row.querySelector(".tmap__more .small")), id).toMatch(/\.$/);
    }
  });

  it("gives the lanes their own rules, on a wide screen and on a phone, and the script that names a stroke", async () => {
    const css = await styles(realSite);
    for (const rule of [
      ".tmap__lane",
      ".tmap__lane .strip__tick",
      ".tmap__lane .strip__label",
      ".tmap__span",
      ".tmap__guide",
      ".tmap__guide--era",
      ".tmap__guides",
      ".tmap__eras",
      ".tmap__axis",
      ".tmap__lane .strip__tick--new",
      ".tmap__legend",
      ".head__end",
    ]) {
      expect(css).toContain(rule);
    }
    // the eras, the guides and the years under the lanes begin where the lanes do, past the column
    // of the names. Stretched over the names as well, they put a stroke of 1943 over the year 2005.
    // The minifier writes the declarations of a rule in its own order, so each is asked for alone.
    const declarations = (selector: string): string =>
      new RegExp(
        `${selector.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)}\\{([^}]*)\\}`,
      ).exec(css)?.[1] ?? "";
    const laneStart = "calc(var(--name) + var(--gap))";
    expect(declarations(".tmap__eras")).toContain(`margin:0 0 0 ${laneStart}`);
    expect(declarations(".tmap__guides")).toContain(`left:${laneStart}`);
    expect(declarations(".tmap__guides")).toContain("right:0");
    expect(declarations(".tmap__axis")).toContain(`margin:.4rem 0 0 ${laneStart}`);
    // narrower than 56rem the name stands over its lane and the eras stay in view over the lanes;
    // the bundler writes a media query in its short form
    const narrow = /@media \(width<=56rem\)\{((?:[^{}]*\{[^{}]*\})*)\}/.exec(css)?.[1] ?? "";
    expect(narrow).toMatch(/\.tmap\{[^}]*--name:0(?:rem)?/);
    expect(narrow).toMatch(/\.tmap__eras\{[^}]*position:sticky/);
    expect(narrow).toMatch(/\.tmap__row\{[^}]*display:block/);
    /** The declarations of a rule for a phone, by one of its selectors. The minifier joins the
     * rules with the same declarations and writes the declarations in their own order. */
    const phone = (selector: string): string =>
      [...narrow.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, selectors]) =>
        selectors?.split(",").includes(selector),
      )?.[2] ?? "";
    // "today" ends the scale where the lanes end, at every width: it stands over the eras, which
    // fill the row, at the right edge of the row, which begins where the lanes do
    const today = declarations(".tmap__eras>.tmap__today");
    expect(declarations(".tmap__eras")).toContain("position:relative");
    expect(today).toContain("position:absolute");
    expect(today).toContain("right:0");
    expect(today).toContain("padding-right:0");
    // on a phone nothing stands under the lanes, neither the years, which would collide, nor the
    // "today" that ends their row, which stood alone after the text of the last row: the eras over
    // the lanes name the scale from 1700 to "today"
    expect(phone(".tmap__axis")).toContain("display:none");
    // on a phone the guides of the body are not drawn: the names stand over their lanes there, and
    // the guides would run through them. Each lane draws its own
    expect(phone(".tmap__guides")).toContain("display:none");
    expect(phone(".tmap__lane .tmap__guide")).toContain("display:block");
    // the link of a name is tall enough for a finger, and so is the name of the stroke it chooses
    expect(phone(".tmap__name a")).toContain("display:block");
    expect(phone(".tmap__name a")).toContain("padding:1.25rem 0 .25rem");
    expect(phone(".tmap__lane")).toContain("height:1.5rem");
    expect(phone(".tmap__lane .strip__label")).toContain("line-height:1.5rem");
    // a phone has the map alone: its rows carry the text of the list, which is not shown
    expect(declarations(".tmap__more")).toContain("display:none");
    expect(phone(".tmap__more")).toContain("display:block");
    expect(phone(".tindex")).toContain("display:none");
    // the years of a lane's rule stand under it on a phone, and the text there does not say them again
    expect(declarations(".tmap__ends")).toContain("display:none");
    expect(phone(".tmap__ends")).toContain("display:block");
    expect(phone(".tindex__when")).toContain("display:none");
    // a link of the rows of words is tall enough for a finger
    expect(declarations(".domains a")).toContain("display:inline-block");
    expect(declarations(".domains a")).toContain("padding:.2rem 0");
    // one inline script still, and it now answers the pointer on every lane
    const map = await page(realSite, "technologies");
    const scripts = map
      .querySelectorAll('script:not([type="application/ld+json"])')
      .filter((script) => !script.hasAttribute("src"));
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.text).toContain('"[data-strip], [data-lane]"');
    // a finger that scrolls the page from a lane has chosen no stroke: none stays named
    expect(scripts[0]?.text).toContain('go.addEventListener("pointercancel", leave)');
  });
});

describe("a primary source", () => {
  it("is marked on the event's page and in its Markdown twin; an account of it is not", async () => {
    const event = await page(fixtureSite, "events/1950-turing-test");
    expect(event.querySelectorAll("[data-primary-source]")).toHaveLength(1);
    expect(text(event.querySelector(".sources li .small"))).toBe("Primary source · doi.org");
    expect(
      (await page(fixtureSite, "events/1956-dartmouth-workshop")).querySelector(
        "[data-primary-source]",
      ),
    ).toBeNull();
    expect(
      await readFile(path.join(fixtureSite, "events/1950-turing-test/index.md"), "utf8"),
    ).toContain(
      "1. [Computing Machinery and Intelligence](https://doi.org/10.1093/mind/LIX.236.433), primary source",
    );
  });

  it("is counted on the page of proposal, in HTML and in Markdown, and not on the front page", async () => {
    const propose = await page(fixtureSite, "propose");
    expect(propose.querySelectorAll("[data-propose] section h2").map(text)).toEqual([
      "What an event needs",
      "Sources",
      "How to send it",
    ]);
    expect(text(propose.querySelector("[data-source-progress]"))).toBe(
      "1 of 3 events on the timeline cite a primary source: the paper, the patent, the law or the announcement itself. Adding a primary source to one of the other 2 is the smallest useful change, sent by any of the ways below.",
    );
    expect(propose.querySelector("section [id='sources']")).not.toBeNull();
    expect(await readFile(path.join(fixtureSite, "propose/index.md"), "utf8")).toContain(
      "## Sources\n\n1 of 3 events on the timeline cite a primary source",
    );
    // the count stands where it explains how to add a source, not on the front page
    expect((await page(fixtureSite, "")).querySelector("[data-primary-sources]")).toBeNull();
    expect((await page(realSite, "/")).textContent ?? "").not.toContain("cite a primary source");
  });

  it("travels in events.json, for an agent to sort by", async () => {
    const data = JSON.parse(await readFile(path.join(fixtureSite, "events.json"), "utf8")) as {
      events: { id: string; sources: { primary?: boolean }[] }[];
    };
    const turing = data.events.find((event) => event.id === "1950-turing-test");
    expect(turing?.sources[0]?.primary).toBe(true);
  });
});
