// The tools as an MCP client sees them: a real client talks to the real server in memory, and
// once more over stdio to the process that `ai-era-mcp` starts.
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { buildEventsFile, DOMAIN_IDS } from "@ai-era/schema";
import { loadEvents } from "@ai-era/schema/node";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTimelineServer } from "./server.ts";
import { createEventStore, DEFAULT_EVENTS_URL } from "./store.ts";
import { VERSION } from "./version.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");
const SITE = "https://timeline.example/";

interface ToolAnswer {
  isError: boolean;
  data: Record<string, unknown>;
  text: string;
}

interface FoundEvent {
  id: string;
  date: string;
  title: string;
  domains: string[];
  summary: string;
  sources: { url: string; title: string }[];
  url: string;
}

let feedFile: string;
let scratch: string;
let eventCount: number;

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const first = result.content[0];
  const answer: ToolAnswer = {
    isError: result.isError === true,
    data: (result.structuredContent ?? {}) as Record<string, unknown>,
    text: first?.type === "text" ? first.text : "",
  };
  return answer;
}

/** A client connected to a server that reads `source` through `fetch`. */
async function connect(source: string, fetchImpl?: typeof globalThis.fetch) {
  const store = createEventStore(fetchImpl ? { source, fetch: fetchImpl } : { source });
  const server = createTimelineServer({ store });
  const client = new Client({ name: "test", version: "0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}

beforeAll(async () => {
  // the same file the site publishes, built from the events of this repository
  const { events, problems } = await loadEvents(repoRoot);
  expect(problems).toEqual([]);
  eventCount = events.length;
  scratch = await mkdtemp(path.join(tmpdir(), "ai-era-mcp-"));
  feedFile = path.join(scratch, "events.json");
  const feed = buildEventsFile(
    events.map(({ event }) => event),
    SITE,
  );
  await writeFile(feedFile, JSON.stringify(feed));
});

afterAll(async () => {
  await rm(scratch, { recursive: true, force: true });
});

describe("the tools an agent sees", () => {
  it("offers search_events, get_event and list_domains, all read-only", async () => {
    const client = await connect(feedFile);
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "get_event",
      "list_domains",
      "search_events",
    ]);
    for (const tool of tools) {
      expect(tool.description).toBeTruthy();
      expect(tool.annotations?.readOnlyHint).toBe(true);
    }
    const search = tools.find((tool) => tool.name === "search_events");
    expect(Object.keys(search?.inputSchema.properties ?? {}).sort()).toEqual([
      "domain",
      "limit",
      "query",
      "year_from",
      "year_to",
    ]);
  });
});

describe("search_events (brief, criterion 7)", () => {
  it("finds events by words, domain and years, each with its id and sources", async () => {
    const client = await connect(feedFile);
    const answer = await call(client, "search_events", {
      query: "transformer",
      domain: "language",
      year_from: 2017,
      year_to: 2020,
    });
    expect(answer.isError).toBe(false);
    const events = answer.data.events as FoundEvent[];
    expect(events[0]?.id).toBe("2017-transformer");
    expect(answer.data.total).toBe(events.length);
    expect(answer.data.returned).toBe(events.length);
    for (const event of events) {
      expect(event.domains).toContain("language");
      const year = Number(event.date.slice(0, 4));
      expect(year).toBeGreaterThanOrEqual(2017);
      expect(year).toBeLessThanOrEqual(2020);
      expect(`${event.title} ${event.summary}`.toLowerCase()).toContain("transformer");
      expect(event.sources.length).toBeGreaterThan(0);
      for (const source of event.sources) expect(source.url).toMatch(/^https?:\/\//);
      expect(event.url).toBe(`${SITE}events/${event.id}/`);
    }
    // the text block carries the same data for clients that ignore structured content
    expect(JSON.parse(answer.text)).toEqual(answer.data);
  });

  it("returns 20 events by default and at most 50", async () => {
    const client = await connect(feedFile);
    const byDefault = await call(client, "search_events");
    expect(byDefault.data.returned).toBe(20);
    expect(byDefault.data.total).toBe(eventCount);
    const most = await call(client, "search_events", { limit: 50 });
    expect(most.data.returned).toBe(50);
    const tooMany = await call(client, "search_events", { limit: 51 });
    expect(tooMany.isError).toBe(true);
    expect(tooMany.text).toContain("limit");
  });

  it("refuses a domain that does not exist and names the field", async () => {
    const client = await connect(feedFile);
    const answer = await call(client, "search_events", { domain: "astrology" });
    expect(answer.isError).toBe(true);
    expect(answer.text).toContain("domain");
  });

  it("answers with an empty list when nothing matches", async () => {
    const client = await connect(feedFile);
    const answer = await call(client, "search_events", { query: "zzzz-no-such-word" });
    expect(answer.isError).toBe(false);
    expect(answer.data).toEqual({ total: 0, returned: 0, events: [] });
  });
});

describe("get_event", () => {
  it("returns the event with its sources and related events", async () => {
    const client = await connect(feedFile);
    const answer = await call(client, "get_event", { id: "1950-turing-test" });
    expect(answer.isError).toBe(false);
    expect(answer.data).toMatchObject({
      id: "1950-turing-test",
      date: "1950-10",
      domains: ["foundations"],
      related: ["1936-turing-machine"],
      proposed_by: { kind: "agent", agent: "Claude" },
      url: `${SITE}events/1950-turing-test/`,
    });
    expect((answer.data.sources as unknown[]).length).toBeGreaterThan(0);
  });

  it("says not_found for an id that does not exist", async () => {
    const client = await connect(feedFile);
    const answer = await call(client, "get_event", { id: "1900-no-such-event" });
    expect(answer.isError).toBe(true);
    expect(answer.data).toMatchObject({ error: "not_found", id: "1900-no-such-event" });
    expect(answer.data.message).toContain("search_events");
  });
});

describe("list_domains", () => {
  it("lists every domain with its description and number of events", async () => {
    const client = await connect(feedFile);
    const answer = await call(client, "list_domains");
    const domains = answer.data.domains as { id: string; description: string; events: number }[];
    expect(domains.map((domain) => domain.id)).toEqual([...DOMAIN_IDS]);
    for (const domain of domains) {
      expect(domain.description).toBeTruthy();
      const found = await call(client, "search_events", { domain: domain.id, limit: 1 });
      expect(found.data.total).toBe(domain.events);
    }
    expect(answer.data.total_events).toBe(eventCount);
  });
});

describe("reading events.json", () => {
  const feed = () => readFile(feedFile, "utf8");

  it("reads the published file once per session", async () => {
    let requests = 0;
    const client = await connect("https://timeline.example/events.json", async () => {
      requests += 1;
      return new Response(await feed(), { headers: { "content-type": "application/json" } });
    });
    await call(client, "search_events", { query: "turing" });
    await call(client, "get_event", { id: "1950-turing-test" });
    await call(client, "list_domains");
    expect(requests).toBe(1);
  });

  it("explains itself when the network is down, and recovers on the next call", async () => {
    let online = false;
    const client = await connect("https://timeline.example/events.json", async () => {
      if (!online)
        throw new TypeError("fetch failed", { cause: new Error("getaddrinfo ENOTFOUND") });
      return new Response(await feed());
    });
    const offline = await call(client, "search_events", { query: "turing" });
    expect(offline.isError).toBe(true);
    expect(offline.data.error).toBe("timeline_unavailable");
    expect(offline.data.message).toContain("https://timeline.example/events.json");
    expect(offline.data.message).toContain("ENOTFOUND");
    expect(offline.data.message).toContain("AI_ERA_EVENTS_URL");
    online = true;
    const back = await call(client, "search_events", { query: "turing" });
    expect(back.isError).toBe(false);
    expect(back.data.total).toBeGreaterThan(0);
  });

  it("reports an HTTP error and a file that is not the timeline", async () => {
    const missing = await connect("https://timeline.example/events.json", () =>
      Promise.resolve(new Response("gone", { status: 404 })),
    );
    expect((await call(missing, "list_domains")).data.message).toContain("HTTP 404");

    const other = await connect("https://timeline.example/events.json", () =>
      Promise.resolve(new Response(JSON.stringify({ hello: "world" }))),
    );
    expect((await call(other, "list_domains")).data.message).toContain("not an AI Era events file");

    const newer = await connect("https://timeline.example/events.json", () =>
      Promise.resolve(
        new Response(JSON.stringify({ schema_version: 2, generated_at: "x", events: [] })),
      ),
    );
    expect((await call(newer, "list_domains")).data.message).toContain("schema_version 2");
  });

  it("reads the published site unless told otherwise", () => {
    expect(createEventStore().source).toBe(DEFAULT_EVENTS_URL);
    expect(createEventStore({ source: "  " }).source).toBe(DEFAULT_EVENTS_URL);
    expect(DEFAULT_EVENTS_URL).toMatch(/^https:\/\/.+\/events\.json$/);
  });
});

/** A client talking over stdio to `node <script>`, the way an MCP host starts the server. */
async function spawnServer(script: string) {
  const client = new Client({ name: "test", version: "0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [script],
      env: { PATH: process.env.PATH ?? "", AI_ERA_EVENTS_URL: feedFile },
      stderr: "ignore",
    }),
  );
  return client;
}

describe("the ai-era-mcp process", () => {
  it("serves the tools over stdio", async () => {
    const client = await spawnServer(path.join(here, "cli.ts"));
    try {
      expect(client.getServerVersion()).toMatchObject({ name: "ai-era", version: VERSION });
      const answer = await call(client, "search_events", { query: "perceptron", year_to: 1960 });
      expect((answer.data.events as FoundEvent[]).map((event) => event.id)).toContain(
        "1958-perceptron",
      );
    } finally {
      await client.close();
    }
  });

  it("works as the single file that goes to npm", async () => {
    const packageDir = path.join(here, "..");
    await promisify(execFile)(process.execPath, ["build.ts"], { cwd: packageDir });
    const bundle = path.join(packageDir, "dist/cli.js");
    expect((await readFile(bundle, "utf8")).startsWith("#!/usr/bin/env node\n")).toBe(true);
    const client = await spawnServer(bundle);
    try {
      const answer = await call(client, "get_event", { id: "2017-transformer" });
      expect(answer.data.id).toBe("2017-transformer");
    } finally {
      await client.close();
    }
  });

  it("carries the version of its package", async () => {
    const manifest = JSON.parse(await readFile(path.join(here, "../package.json"), "utf8")) as {
      version: string;
    };
    expect(VERSION).toBe(manifest.version);
  });

  it("is described to the MCP registry under the name and version the package carries", async () => {
    const read = async (file: string) =>
      JSON.parse(await readFile(path.join(here, "..", file), "utf8")) as Record<string, unknown>;
    const manifest = await read("package.json");
    const listing = await read("server.json");
    expect(listing.name).toBe(manifest.mcpName);
    expect(listing.version).toBe(manifest.version);
    expect(String(listing.description).length).toBeLessThanOrEqual(100);
    expect(listing.packages).toMatchObject([
      { registryType: "npm", identifier: manifest.name, version: manifest.version },
    ]);
  });
});
