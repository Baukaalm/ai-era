// Opens the source URLs of events and fails when one is dead.
//   node scripts/check-links.ts --all                  every event
//   node scripts/check-links.ts --changed origin/main  events added or edited since that ref
//   node scripts/check-links.ts events/1843/x.yaml     the named files
//   … --report dead.md                                 also write the dead links as Markdown;
//                                                      the file stays empty when there are none
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";

import { parseEventYaml } from "../packages/schema/src/index.ts";
import { loadEvents } from "../packages/schema/src/node.ts";
import { checkUrls } from "./lib/links.ts";

async function filesToCheck(args: string[]): Promise<string[]> {
  if (args[0] === "--all") {
    return (await loadEvents(process.cwd())).events.map(({ file }) => file);
  }
  if (args[0] === "--changed") {
    const base = args[1];
    if (base === undefined) throw new Error("--changed needs a git ref, e.g. origin/main");
    const output = execFileSync(
      "git",
      // R: a renamed file is listed under its new name, and its links are as new as any other
      ["diff", "--name-only", "--diff-filter=AMR", `${base}...HEAD`, "--", "events/"],
      { encoding: "utf8" },
    );
    return output.split("\n").filter((line) => line.endsWith(".yaml"));
  }
  return args;
}

const args = process.argv.slice(2);
const reportAt = args.indexOf("--report");
const reportFile = reportAt === -1 ? undefined : args[reportAt + 1];
if (reportAt !== -1) {
  if (reportFile === undefined) throw new Error("--report needs a file name");
  args.splice(reportAt, 2);
}
const files = await filesToCheck(args);
const urlsByFile = new Map<string, string[]>();
for (const file of files) {
  const parsed = parseEventYaml(await readFile(file, "utf8"));
  // a file that does not parse is the validator's business, not ours
  if (!parsed.ok) continue;
  urlsByFile.set(
    file,
    parsed.event.sources.flatMap((source) => [source.url, source.archive_url ?? []].flat()),
  );
}

const results = await checkUrls([...urlsByFile.values()].flat());
const byUrl = new Map(results.map((result) => [result.url, result]));
const annotate = process.env.GITHUB_ACTIONS === "true";
let dead = 0;
let blocked = 0;
const deadLines: string[] = [];
const viaRegistry = results.filter((result) => result.detail.endsWith("DOI registered")).length;

for (const [file, urls] of urlsByFile) {
  for (const url of urls) {
    const result = byUrl.get(url);
    if (!result || result.verdict === "ok") continue;
    if (result.verdict === "dead") {
      dead += 1;
      deadLines.push(`- \`${file}\`: ${url} (${result.detail})`);
      console.error(`${file}: dead source ${url} (${result.detail})`);
      if (annotate) console.error(`::error file=${file}::dead source ${url} (${result.detail})`);
    } else {
      blocked += 1;
      console.warn(`${file}: could not check ${url} (${result.detail}): open it by hand`);
      if (annotate) {
        console.warn(`::warning file=${file}::could not check ${url} (${result.detail})`);
      }
    }
  }
}

console.log(
  `${String(urlsByFile.size)} event(s), ${String(results.length)} link(s): ` +
    `${String(results.length - dead - blocked)} open ` +
    `(${String(viaRegistry)} of them confirmed through the DOI registry), ` +
    `${String(blocked)} to check by hand, ${String(dead)} dead`,
);
if (reportFile !== undefined) {
  const report =
    dead === 0
      ? ""
      : [
          "The weekly check could not open these sources:",
          "",
          ...deadLines,
          "",
          "For each one: find where the page moved and replace the link, or add an `archive_url` with a copy from the Wayback Machine. The event keeps its `id`.",
          "",
        ].join("\n");
  await writeFile(reportFile, report);
}
process.exit(dead > 0 ? 1 : 0);
