import path from "node:path";

import { eventSchema } from "@ai-era/schema";
import { formatProblem, loadEvents } from "@ai-era/schema/node";
import { defineCollection } from "astro:content";
import { z } from "astro/zod";

/** The repository root; tests point the build at a folder of fixtures instead. */
export function eventsRoot(): string {
  return process.env.AI_ERA_EVENTS_ROOT ?? path.resolve(process.cwd(), "..");
}

// The site reads events with the same loader and schema as CI, so a file that passes
// `pnpm validate` cannot fail here and a file that fails there never reaches the site.
const events = defineCollection({
  loader: async () => {
    const { events: loaded, problems } = await loadEvents(eventsRoot());
    if (problems.length > 0) {
      throw new Error(`events/ has problems:\n${problems.map(formatProblem).join("\n")}`);
    }
    return loaded.map(({ file, event }) => ({ id: event.id, file, event }));
  },
  schema: z.object({ file: z.string(), event: eventSchema }),
});

export const collections = { events };
