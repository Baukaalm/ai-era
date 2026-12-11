/** An event file that a change deletes or renames, which would break its URL and every link to it. */
export interface MovedEvent {
  kind: "deleted" | "renamed";
  file: string;
  to?: string;
}

/** Reads the output of `git diff --name-status` and keeps deletions and renames of event files. */
export function findMovedEvents(nameStatus: string): MovedEvent[] {
  const moved: MovedEvent[] = [];
  for (const line of nameStatus.split("\n")) {
    const [status, from, to] = line.split("\t");
    if (status === undefined || from === undefined || !from.startsWith("events/")) continue;
    if (status === "D") moved.push({ kind: "deleted", file: from });
    else if (status.startsWith("R") && to !== undefined && to !== from) {
      moved.push({ kind: "renamed", file: from, to });
    }
  }
  return moved;
}
