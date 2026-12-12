// Entry point of `ai-era-mcp`: the timeline server over stdio.
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";

import { createProposer } from "./propose.ts";
import { createTimelineServer } from "./server.ts";
import { createEventStore } from "./store.ts";
import { createTokenSource } from "./token.ts";

const store = createEventStore({ source: process.env.AI_ERA_EVENTS_URL });
const proposer = createProposer({
  store,
  token: createTokenSource(),
  repo: process.env.AI_ERA_REPO,
});
const server = createTimelineServer({ store, proposer });
await server.connect(new StdioServerTransport());
// stdout carries the protocol, so anything for a human goes to stderr
console.error(`ai-era-mcp is reading ${store.source} and proposing to ${proposer.repo}`);
