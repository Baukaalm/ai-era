// Draws site/public/og.png, the card a link to the site unfolds into on social networks:
// the front page's statement over the time strip, with one stroke per event of the repository.
// It is a picture of real data, so redraw it after a batch of events: `pnpm og`.
// Needs Chrome or Chromium; point CHROME_PATH at the binary when it is not in the usual place.
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

import { FIRST_YEAR } from "../packages/schema/src/index.ts";
import { loadEvents } from "../packages/schema/src/node.ts";
import { positionOnScale } from "../site/src/lib/format.ts";

const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "site/public/og.png");
const chrome =
  process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const fonts = path.join(root, "site/node_modules/@fontsource-variable");
const face = (family: string, file: string) =>
  `@font-face { font-family: "${family}"; font-weight: 200 800; src: url("${pathToFileURL(path.join(fonts, file)).href}"); }`;

const WIDTH = 1200;
const HEIGHT = 630;

const { events, problems } = await loadEvents(root);
if (problems.length > 0) throw new Error("events/ has problems: run `pnpm validate` first");

const to = new Date().getUTCFullYear() + 1;
const strokes = events
  .map(
    ({ event }) => `<i style="left:${String(positionOnScale(event.date, FIRST_YEAR, to))}%"></i>`,
  )
  .join("");
const marks = [1700, 1800, 1900]
  .map(
    (year) =>
      `<span style="left:${String(positionOnScale(String(year), FIRST_YEAR, to))}%">${String(year)}</span>`,
  )
  .join("");

// the same type and the same strip as site/src/styles/global.css, at the size of the card
const html = `<!doctype html>
<meta charset="utf-8">
<style>
  ${face("Space Grotesk", "space-grotesk/files/space-grotesk-latin-wght-normal.woff2")}
  ${face("Geist Mono", "geist-mono/files/geist-mono-latin-wght-normal.woff2")}
  * { box-sizing: border-box; margin: 0; }
  html, body { width: ${String(WIDTH)}px; height: ${String(HEIGHT)}px; background: #fafafa; color: #111; }
  body {
    position: relative;
    padding: 64px 72px;
    font-family: "Space Grotesk", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .name { display: flex; justify-content: space-between; font-size: 26px; font-weight: 500; }
  .name span { color: #737373; font-weight: 400; }
  h1 {
    max-width: 960px;
    margin-top: 64px;
    font-size: 82px;
    font-weight: 500;
    line-height: 1.02;
    letter-spacing: -0.035em;
  }
  h1 span { color: #737373; }
  .strip { position: absolute; left: 72px; right: 72px; bottom: 110px; height: 64px; border-bottom: 2px solid #111; }
  .strip i { position: absolute; bottom: 0; width: 2px; height: 40px; background: #111; opacity: 0.6; }
  .scale { position: absolute; left: 72px; right: 72px; bottom: 64px; height: 30px; font-family: "Geist Mono", monospace; font-size: 22px; color: #737373; }
  .scale span { position: absolute; top: 0; transform: translateX(-50%); }
  .scale span:first-child { transform: none; }
  .scale span:last-child { transform: translateX(-100%); }
</style>
<div class="name">AI Era <span>eraofai.org</span></div>
<h1>How machines learned to calculate, see, speak and act. <span>1700 to today.</span></h1>
<div class="strip">${strokes}</div>
<div class="scale">${marks}<span style="left:100%">today</span></div>
`;

const temp = await mkdtemp(path.join(os.tmpdir(), "ai-era-og-"));
try {
  const page = path.join(temp, "card.html");
  await writeFile(page, html);
  await run(chrome, [
    "--headless=new",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    `--window-size=${String(WIDTH)},${String(HEIGHT)}`,
    `--screenshot=${out}`,
    pathToFileURL(page).href,
  ]);
} finally {
  await rm(temp, { recursive: true, force: true });
}
console.log(
  `${path.relative(root, out)}: ${String(events.length)} events, 1700 to ${String(to - 1)}`,
);
