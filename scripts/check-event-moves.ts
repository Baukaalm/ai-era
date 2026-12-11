// Fails when a change deletes or renames an event file: the id is the URL and the key other
// events link to. A maintainer lifts the ban for one pull request with ALLOW_EVENT_MOVES=true.
//   node scripts/check-event-moves.ts origin/main
import { execFileSync } from "node:child_process";

import { findMovedEvents } from "./lib/moves.ts";

const base = process.argv[2];
if (base === undefined) {
  console.error("usage: node scripts/check-event-moves.ts <base-ref>");
  process.exit(2);
}

const output = execFileSync(
  "git",
  [
    "diff",
    "--name-status",
    "--find-renames",
    "--diff-filter=DR",
    `${base}...HEAD`,
    "--",
    "events/",
  ],
  { encoding: "utf8" },
);
const moved = findMovedEvents(output);

if (moved.length === 0) {
  console.log("no event file was deleted or renamed");
  process.exit(0);
}

for (const move of moved) {
  const what = move.kind === "deleted" ? "deleted" : `renamed to ${move.to ?? "?"}`;
  console.error(`${move.file}: ${what}`);
}
if (process.env.ALLOW_EVENT_MOVES === "true") {
  console.log("allowed by a maintainer for this pull request");
  process.exit(0);
}
console.error(
  "\nAn event id never changes: fix the event by editing its file in place. " +
    "A maintainer can allow the move with the label maintainer-approved.",
);
process.exit(1);
