// Entry point of `ai-era-mcp`: the timeline server over stdio.
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";

import { createTimelineServer } from "./server.ts";
import { createEventStore } from "./store.ts";

const store = createEventStore({ source: process.env.AI_ERA_EVENTS_URL });
const server = createTimelineServer({ store });
await server.connect(new StdioServerTransport());
// stdout carries the protocol, so anything for a human goes to stderr
console.error(`ai-era-mcp is reading ${store.source}`);
