import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import type { TimelineEvent } from "./event.ts";
import { parseEventYaml } from "./yaml.ts";

/** One thing wrong in the events folder: which file, which field, what to fix. */
export interface FileProblem {
  /** Path relative to the repository root, with forward slashes. */
  file: string;
  field: string;
  message: string;
}

export interface LoadedEvent {
  file: string;
  event: TimelineEvent;
}

export interface LoadResult {
  /** Events that passed every check, oldest first. */
  events: LoadedEvent[];
  problems: FileProblem[];
}

async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) return listFiles(full);
      // editor and OS droppings are not events, but a hidden event file must not slip past review
      const isHiddenJunk = entry.name.startsWith(".") && !/\.ya?ml$/.test(entry.name);
      return isHiddenJunk ? [] : [full];
    }),
  );
  return nested.flat().sort();
}

function byDateThenId(a: LoadedEvent, b: LoadedEvent): number {
  return a.event.date.localeCompare(b.event.date) || a.event.id.localeCompare(b.event.id);
}

/**
 * Reads every event under `<root>/events` and checks what a single file cannot know about itself:
 * its place in the tree, that its id is unique and that the events it links to exist.
 */
export async function loadEvents(root: string): Promise<LoadResult> {
  const problems: FileProblem[] = [];
  const loaded: LoadedEvent[] = [];
  const files = await listFiles(path.join(root, "events"));

  for (const full of files) {
    const file = path.relative(root, full).split(path.sep).join("/");
    if (!file.endsWith(".yaml")) {
      problems.push({ file, field: "(file)", message: "event files must end with .yaml" });
      continue;
    }
    if (path.basename(file).startsWith(".")) {
      problems.push({ file, field: "(file)", message: "event files must not be hidden" });
      continue;
    }
    const result = parseEventYaml(await readFile(full, "utf8"));
    if (!result.ok) {
      problems.push(...result.problems.map((problem) => ({ file, ...problem })));
      continue;
    }
    const { event } = result;
    const expected = `events/${event.id.slice(0, 4)}/${event.id}.yaml`;
    if (file !== expected) {
      problems.push({
        file,
        field: "id",
        message: `must match the file path: an event with id "${event.id}" belongs in ${expected}`,
      });
    }
    loaded.push({ file, event });
  }

  const filesById = new Map<string, string[]>();
  for (const { file, event } of loaded) {
    filesById.set(event.id, [...(filesById.get(event.id) ?? []), file]);
  }
  for (const { file, event } of loaded) {
    const sameId = filesById.get(event.id) ?? [];
    if (sameId.length > 1) {
      const others = sameId.filter((other) => other !== file).join(", ");
      problems.push({ file, field: "id", message: `"${event.id}" is already used by ${others}` });
    }
    event.related.forEach((relatedId, index) => {
      if (!filesById.has(relatedId)) {
        problems.push({
          file,
          field: `related.${String(index)}`,
          message: `no event with id "${relatedId}" exists`,
        });
      }
    });
  }

  const broken = new Set(problems.map((problem) => problem.file));
  return {
    events: loaded.filter(({ file }) => !broken.has(file)).sort(byDateThenId),
    problems,
  };
}

export function formatProblem(problem: FileProblem): string {
  return `${problem.file}: ${problem.field}: ${problem.message}`;
}
