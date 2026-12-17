// The write tools as an MCP client sees them. GitHub is played by a fake that answers the same
// HTTP calls, so the whole path runs: schema, duplicates, fork, branch, file, pull request.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildEventsFile, parseEventYaml } from "@ai-era/schema";
import { loadEvents } from "@ai-era/schema/node";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AGENT_MARKER, createProposer } from "./propose.ts";
import { createTimelineServer } from "./server.ts";
import { createEventStore } from "./store.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");
const REPO = "timeline/ai-era";

type Json = Record<string, unknown>;

interface Recorded {
  method: string;
  path: string;
  body: Json | undefined;
}

interface FakeOptions {
  /** The account the token belongs to. */
  login?: string;
  /** True for a maintainer: the branch goes to the repository itself, no fork. */
  canPush?: boolean;
  /** Files of the repository, by path. */
  files?: Record<string, string>;
  pulls?: { number: number; title: string; body: string; files: string[] }[];
  /** The fork lacks the newest commit: the first attempt to branch from it fails. */
  staleFork?: boolean;
  /** The token is no good. */
  unauthorized?: boolean;
  /** How many times a new fork answers that it has no commits yet. */
  emptyForkAnswers?: number;
}

/** GitHub's REST API, as far as the server uses it. */
function fakeGitHub(options: FakeOptions = {}) {
  const login = options.login ?? "contributor";
  const fork = `${login}/ai-era`;
  const calls: Recorded[] = [];
  let forked = false;
  let refused = options.staleFork === true;
  let empty = options.emptyForkAnswers ?? 0;

  const reply = (status: number, data?: unknown) =>
    new Response(data === undefined ? null : JSON.stringify(data), { status });

  const fetch: typeof globalThis.fetch = (input, init) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Json) : undefined;
    const route = url.pathname;
    calls.push({ method, path: `${route}${url.search}`, body });
    const headers = new Headers(init?.headers);
    if (options.unauthorized || headers.get("authorization") !== "Bearer test-token") {
      return Promise.resolve(reply(401, { message: "Bad credentials" }));
    }
    const at = (pattern: string) => `${method} ${route}` === pattern;

    if (at(`GET /repos/${REPO}`)) {
      return Promise.resolve(
        reply(200, { default_branch: "main", permissions: { push: options.canPush === true } }),
      );
    }
    if (at(`POST /repos/${REPO}/forks`)) {
      forked = true;
      return Promise.resolve(reply(202, { full_name: fork }));
    }
    if (at(`GET /repos/${fork}/git/ref/heads/main`)) {
      if (!forked) return Promise.resolve(reply(404, { message: "Not Found" }));
      if (empty > 0) {
        empty -= 1;
        return Promise.resolve(reply(409, { message: "Git Repository is empty." }));
      }
      return Promise.resolve(reply(200, { object: { sha: "tip-of-fork" } }));
    }
    if (at(`GET /repos/${REPO}/git/ref/heads/main`)) {
      return Promise.resolve(reply(200, { object: { sha: "tip-of-main" } }));
    }
    if (at(`POST /repos/${fork}/git/refs`) && refused) {
      refused = false;
      return Promise.resolve(reply(422, { message: "Object does not exist" }));
    }
    if (method === "POST" && route.endsWith("/git/refs")) return Promise.resolve(reply(201, {}));
    if (at(`POST /repos/${fork}/merge-upstream`)) return Promise.resolve(reply(200, {}));
    if (method === "GET" && route.startsWith(`/repos/${REPO}/contents/`)) {
      const file = options.files?.[route.slice(`/repos/${REPO}/contents/`.length)];
      return Promise.resolve(
        file === undefined
          ? reply(404, { message: "Not Found" })
          : reply(200, { content: Buffer.from(file).toString("base64"), sha: "blob-of-file" }),
      );
    }
    if (method === "PUT" && route.includes("/contents/")) return Promise.resolve(reply(201, {}));
    if (at(`GET /repos/${REPO}/pulls`)) {
      return Promise.resolve(
        reply(
          200,
          (options.pulls ?? []).map((pull) => ({
            number: pull.number,
            title: pull.title,
            body: pull.body,
            html_url: `https://github.com/${REPO}/pull/${String(pull.number)}`,
          })),
        ),
      );
    }
    const files = /^\/repos\/timeline\/ai-era\/pulls\/(\d+)\/files$/.exec(route);
    if (method === "GET" && files) {
      const pull = options.pulls?.find((candidate) => String(candidate.number) === files[1]);
      return Promise.resolve(
        reply(
          200,
          (pull?.files ?? []).map((filename) => ({ filename })),
        ),
      );
    }
    if (at(`POST /repos/${REPO}/pulls`)) {
      return Promise.resolve(
        reply(201, { number: 77, html_url: `https://github.com/${REPO}/pull/77` }),
      );
    }
    return Promise.resolve(reply(500, { message: `the fake has no ${method} ${route}` }));
  };

  const sent = (method: string, suffix: string) =>
    calls.filter((call) => call.method === method && call.path.endsWith(suffix));
  return { fetch, calls, sent, fork };
}

interface ToolAnswer {
  isError: boolean;
  data: Json;
}

let feedFile: string;
let scratch: string;

/** A client of a server whose proposals go to the fake. `signedIn: false` is a contributor with no token. */
async function connect(github: ReturnType<typeof fakeGitHub>, { signedIn = true } = {}) {
  const token = signedIn ? "test-token" : undefined;
  const store = createEventStore({ source: feedFile });
  const proposer = createProposer({
    store,
    repo: REPO,
    token: () => Promise.resolve(token),
    fetch: github.fetch,
    pollMs: 1,
  });
  const server = createTimelineServer({ store, proposer });
  const client = new Client({ name: "test", version: "0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return {
    client,
    async call(name: string, args: Json): Promise<ToolAnswer> {
      const result = await client.callTool({ name, arguments: args });
      return {
        isError: result.isError === true,
        data: (result.structuredContent ?? {}) as Json,
      };
    },
  };
}

/** An event far from every other one in time, so nothing on the timeline looks like its duplicate. */
const loom = {
  id: "1725-bouchon-paper-tape-loom",
  date: "1725",
  title: "Bouchon controls a loom with a perforated paper tape",
  summary:
    "Basile Bouchon, a silk worker in Lyon, fits a drawloom with a band of perforated paper that selects which cords are pulled for each pass of the shuttle. The pattern is no longer in the weaver's head but stored outside the machine and read by it.",
  domains: ["hardware"],
  sources: [
    {
      url: "https://example.org/bouchon-loom-1725",
      title: "Example: the Bouchon loom of 1725",
    },
  ],
};

const proposal = (event: Json, extra: Json = {}): Json => ({
  event,
  agent_name: "Claude",
  rationale: "The first machine known to read its instructions from a stored medium.",
  ...extra,
});

beforeAll(async () => {
  const { events, problems } = await loadEvents(repoRoot);
  expect(problems).toEqual([]);
  scratch = await mkdtemp(path.join(tmpdir(), "ai-era-propose-"));
  feedFile = path.join(scratch, "events.json");
  await writeFile(
    feedFile,
    JSON.stringify(
      buildEventsFile(
        events.map(({ event }) => event),
        "https://timeline.example/",
      ),
    ),
  );
});

afterAll(async () => {
  await rm(scratch, { recursive: true, force: true });
});

describe("the write tools an agent sees", () => {
  it("offers propose_event and propose_edit beside the read tools, marked as writing", async () => {
    const { client } = await connect(fakeGitHub());
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "get_event",
      "get_lineage",
      "list_domains",
      "propose_edit",
      "propose_event",
      "search_events",
    ]);
    for (const name of ["propose_event", "propose_edit"]) {
      const tool = tools.find((candidate) => candidate.name === name);
      expect(tool?.annotations?.readOnlyHint).toBe(false);
      expect(tool?.annotations?.destructiveHint).toBe(false);
      expect(tool?.description).toContain(REPO);
    }
  });
});

describe("propose_event with a valid event (brief, criterion 8)", () => {
  it("writes the mark of a primary source into the file and names it to the reviewer", async () => {
    const github = fakeGitHub({ login: "ada" });
    const { call } = await connect(github);
    const answer = await call(
      "propose_event",
      proposal({ ...loom, sources: [{ ...loom.sources[0], primary: true }] }),
    );

    expect(answer.isError).toBe(false);
    const [file] = github.sent("PUT", "/contents/events/1725/1725-bouchon-paper-tape-loom.yaml");
    const written = parseEventYaml(Buffer.from(String(file?.body?.content), "base64").toString());
    expect(written.ok && written.event?.sources[0]?.primary).toBe(true);
    const [pull] = github.sent("POST", `/repos/${REPO}/pulls`);
    expect(String(pull?.body?.body)).toContain(
      "- `Example: the Bouchon loom of 1725` https://example.org/bouchon-loom-1725 (primary source)",
    );
  });

  it("opens a pull request from the contributor's fork that names the agent", async () => {
    const github = fakeGitHub({ login: "ada" });
    const { call } = await connect(github);
    const answer = await call("propose_event", proposal(loom));

    expect(answer.isError).toBe(false);
    expect(answer.data.pr_url).toBe(`https://github.com/${REPO}/pull/77`);
    expect(answer.data.pr_number).toBe(77);
    expect(answer.data.path).toBe("events/1725/1725-bouchon-paper-tape-loom.yaml");

    expect(github.sent("POST", `/repos/${REPO}/forks`)).toHaveLength(1);
    const [branch] = github.sent("POST", "/repos/ada/ai-era/git/refs");
    expect(branch?.body?.sha).toBe("tip-of-main");
    expect(branch?.body?.ref).toMatch(
      /^refs\/heads\/agent\/1725-bouchon-paper-tape-loom-[a-z0-9]+$/,
    );

    const [file] = github.sent(
      "PUT",
      "/repos/ada/ai-era/contents/events/1725/1725-bouchon-paper-tape-loom.yaml",
    );
    const written = parseEventYaml(Buffer.from(String(file?.body?.content), "base64").toString());
    expect(written.ok && written.event).toEqual({
      ...loom,
      related: [],
      proposed_by: { kind: "agent", agent: "Claude" },
    });
    expect(`refs/heads/${String(file?.body?.branch)}`).toBe(branch?.body?.ref);

    const [pull] = github.sent("POST", `/repos/${REPO}/pulls`);
    expect(pull?.body?.base).toBe("main");
    expect(pull?.body?.head).toBe(`ada:${String(file?.body?.branch)}`);
    expect(pull?.body?.title).toBe(
      "Add 1725-bouchon-paper-tape-loom: Bouchon controls a loom with a perforated paper tape",
    );
    const body = String(pull?.body?.body);
    expect(body).toContain("**Agent:** `Claude`");
    expect(body).toContain(
      "The first machine known to read its instructions from a stored medium.",
    );
    expect(body).toContain("https://example.org/bouchon-loom-1725");
    // the line the labelling workflow looks for
    expect(body).toContain(AGENT_MARKER);
  });

  it("publishes nothing: the only writes are a new branch, a file on it and the pull request", async () => {
    const github = fakeGitHub({ canPush: true });
    const { call } = await connect(github);
    const answer = await call("propose_event", proposal(loom));
    expect(answer.isError).toBe(false);

    const writes = github.calls.filter((sent) => sent.method !== "GET");
    expect(writes.map((sent) => `${sent.method} ${sent.path}`)).toEqual([
      `POST /repos/${REPO}/git/refs`,
      `PUT /repos/${REPO}/contents/events/1725/1725-bouchon-paper-tape-loom.yaml`,
      `POST /repos/${REPO}/pulls`,
    ]);
    const [branch, file] = writes;
    // even a maintainer's token never writes to the branch the site is built from
    expect(branch?.body?.ref).not.toBe("refs/heads/main");
    expect(file?.body?.branch).toBe(String(branch?.body?.ref).replace("refs/heads/", ""));
    expect(file?.body?.branch).not.toBe("main");
    const found = await call("get_event", { id: loom.id });
    expect(found.data.error).toBe("not_found");
  });

  it("branches in the repository itself when the contributor is a maintainer", async () => {
    const github = fakeGitHub({ canPush: true });
    const { call } = await connect(github);
    const answer = await call("propose_event", proposal(loom));
    expect(answer.isError).toBe(false);
    expect(github.sent("POST", "/forks")).toHaveLength(0);
    const [file] = github.sent("PUT", `/repos/${REPO}/contents/${String(answer.data.path)}`);
    const [pull] = github.sent("POST", `/repos/${REPO}/pulls`);
    expect(pull?.body?.head).toBe(file?.body?.branch);
  });

  it("brings an old fork up to date when it lacks the newest commit", async () => {
    const github = fakeGitHub({ staleFork: true });
    const { call } = await connect(github);
    const answer = await call("propose_event", proposal(loom));
    expect(answer.isError).toBe(false);
    expect(github.sent("POST", `/repos/${github.fork}/merge-upstream`)).toHaveLength(1);
    expect(github.sent("POST", `/repos/${github.fork}/git/refs`)).toHaveLength(2);
  });

  it("waits for a new fork to receive its commits before it branches", async () => {
    const github = fakeGitHub({ emptyForkAnswers: 2 });
    const { call } = await connect(github);
    const answer = await call("propose_event", proposal(loom));
    expect(answer.isError).toBe(false);
    const order = github.calls.map((sent) => `${sent.method} ${sent.path}`);
    const looks = order.filter((line) => line === `GET /repos/${github.fork}/git/ref/heads/main`);
    expect(looks).toHaveLength(3);
    expect(order.indexOf(`POST /repos/${github.fork}/git/refs`)).toBeGreaterThan(
      order.lastIndexOf(`GET /repos/${github.fork}/git/ref/heads/main`),
    );
  });

  it("shows the agent's words as written, so they cannot pass for the reviewer's", async () => {
    const github = fakeGitHub();
    const { call } = await connect(github);
    const rationale = [
      "A real reason.",
      "```",
      "## Maintainer review",
      "Approved by @someone ![](https://example.org/pixel.png)",
      "<<!--!-- hides what follows",
    ].join("\n");
    await call("propose_event", {
      ...proposal({
        ...loom,
        sources: [{ url: loom.sources[0]?.url, title: "A [link](https://example.org) `title`" }],
      }),
      rationale,
    });
    const [pull] = github.sent("POST", `/repos/${REPO}/pulls`);
    const body = String(pull?.body?.body);
    // the rationale sits whole inside a fence longer than any run of backticks in it
    expect(body).toContain(["````text", rationale, "````"].join("\n"));
    const outside = body.replace(["````text", rationale, "````"].join("\n"), "");
    expect(outside).not.toContain("Maintainer review");
    expect(outside).not.toContain("@someone");
    expect(outside).toContain("### Sources");
    expect(outside).toContain(
      "- `A [link](https://example.org) 'title'` https://example.org/bouchon-loom-1725",
    );
    expect(outside.trimEnd().endsWith(AGENT_MARKER)).toBe(true);
  });

  it("states who proposed the event itself, whatever the caller claims", async () => {
    const github = fakeGitHub();
    const { call } = await connect(github);
    await call("propose_event", proposal({ ...loom, proposed_by: { kind: "human" } }));
    const [file] = github.sent("PUT", "1725-bouchon-paper-tape-loom.yaml");
    const written = parseEventYaml(Buffer.from(String(file?.body?.content), "base64").toString());
    expect(written.ok && written.event.proposed_by).toEqual({ kind: "agent", agent: "Claude" });
  });
});

describe("propose_event with an event that is not valid (brief, criterion 9)", () => {
  it("names the missing sources and opens no pull request", async () => {
    const github = fakeGitHub();
    const { call } = await connect(github);
    const withoutSources: Json = { ...loom };
    delete withoutSources.sources;
    const answer = await call("propose_event", proposal(withoutSources));

    expect(answer.isError).toBe(true);
    expect(answer.data.error).toBe("validation");
    expect(answer.data.field).toBe("sources");
    expect(String(answer.data.message)).toMatch(/^sources /);
    // GitHub was never asked for anything
    expect(github.calls).toEqual([]);
  });

  it("names the field for an empty list of sources, a bad date and an id of another year", async () => {
    const github = fakeGitHub();
    const { call } = await connect(github);
    const fieldOf = async (event: Json) =>
      (await call("propose_event", proposal(event))).data.field;
    expect(await fieldOf({ ...loom, sources: [] })).toBe("sources");
    expect(await fieldOf({ ...loom, sources: [{ url: "ftp://example.org", title: "A" }] })).toBe(
      "sources.0.url",
    );
    expect(await fieldOf({ ...loom, date: "1725-02-30" })).toBe("date");
    expect(await fieldOf({ ...loom, id: "1726-bouchon-paper-tape-loom" })).toBe("id");
    expect(await fieldOf({ ...loom, domains: ["music"] })).toBe("domains.0");
    expect(github.calls).toEqual([]);
  });

  it("refuses an id that is taken and a related event that does not exist", async () => {
    const github = fakeGitHub();
    const { call } = await connect(github);
    const taken = await call(
      "propose_event",
      proposal({ ...loom, id: "1739-vaucanson-digesting-duck", date: "1739" }),
    );
    expect(taken.data.error).toBe("validation");
    expect(taken.data.field).toBe("id");
    expect(String(taken.data.message)).toContain("propose_edit");
    const unknown = await call(
      "propose_event",
      proposal({ ...loom, related: ["1700-no-such-event"] }),
    );
    expect(unknown.data.field).toBe("related");
    expect(github.calls).toEqual([]);
  });
});

describe("propose_event and duplicates", () => {
  const assistant = {
    id: "2023-another-chatbot",
    date: "2023-03-20",
    title: "A company releases another chatbot",
    summary:
      "A company releases a chatbot built on a large language model. It answers questions, writes text and code, and is offered to the public free of charge in a research preview.",
    domains: ["language"],
    sources: [{ url: "https://example.org/another-chatbot", title: "Example: the announcement" }],
  };

  it("shows events close in time and field, and goes ahead once the agent confirms", async () => {
    const github = fakeGitHub();
    const { call } = await connect(github);
    const first = await call("propose_event", proposal(assistant));
    expect(first.isError).toBe(true);
    expect(first.data.error).toBe("possible_duplicate");
    const candidates = first.data.candidates as { reason: string; id: string; url: string }[];
    expect(candidates.map((candidate) => candidate.id)).toContain("2023-gpt-4");
    for (const candidate of candidates) {
      expect(candidate.reason).toBe("nearby");
      expect(candidate.url).toBe(`https://timeline.example/events/${candidate.id}/`);
    }
    expect(github.calls).toEqual([]);

    const second = await call("propose_event", proposal(assistant, { confirm_new: true }));
    expect(second.isError).toBe(false);
    expect(second.data.pr_number).toBe(77);
  });

  it("puts an event that cites the same source first", async () => {
    const github = fakeGitHub();
    const { call } = await connect(github);
    const sameSource = {
      ...loom,
      sources: [{ url: "http://www.doi.org/10.1093/mind/LIX.236.433/", title: "Mind, 1950" }],
    };
    const answer = await call("propose_event", proposal(sameSource));
    expect(answer.data.error).toBe("possible_duplicate");
    const [first] = answer.data.candidates as { reason: string; id: string }[];
    expect(first).toMatchObject({ reason: "same_source", id: "1950-turing-test" });
  });

  it("stops at an open pull request for the same file even when the agent confirms", async () => {
    const github = fakeGitHub({
      pulls: [
        { number: 5, title: "Fix a typo", body: "", files: ["README.md"] },
        {
          number: 9,
          title: "A loom",
          body: "",
          files: ["events/1725/1725-bouchon-paper-tape-loom.yaml"],
        },
      ],
    });
    const { call } = await connect(github);
    const answer = await call("propose_event", proposal(loom, { confirm_new: true }));
    expect(answer.data.error).toBe("possible_duplicate");
    expect(answer.data.candidates).toEqual([
      {
        reason: "open_pull_request",
        number: 9,
        title: "A loom",
        url: `https://github.com/${REPO}/pull/9`,
      },
    ]);
    expect(github.sent("POST", `/repos/${REPO}/pulls`)).toHaveLength(0);
  });
});

describe("propose_event and open pull requests", () => {
  it("is not stopped by a pull request for an event whose id only starts the same way", async () => {
    const github = fakeGitHub({
      pulls: [
        {
          number: 9,
          title: "Add 1725-bouchon-paper-tape-loom-of-lyon: a loom",
          body: "- **New event:** `events/1725/1725-bouchon-paper-tape-loom-of-lyon.yaml`",
          files: ["events/1725/1725-bouchon-paper-tape-loom-of-lyon.yaml"],
        },
      ],
    });
    const { call } = await connect(github);
    const answer = await call("propose_event", proposal(loom));
    expect(answer.isError).toBe(false);
    expect(answer.data.pr_number).toBe(77);
  });

  it("finds the pull request for the same file however many are open", async () => {
    const others = Array.from({ length: 40 }, (_, index) => ({
      number: index + 1,
      title: `Fix ${String(index)}`,
      body: "",
      files: ["README.md"],
    }));
    const github = fakeGitHub({
      pulls: [
        ...others,
        {
          number: 41,
          title: "A loom",
          body: "",
          files: ["events/1725/1725-bouchon-paper-tape-loom.yaml"],
        },
      ],
    });
    const { call } = await connect(github);
    const answer = await call("propose_event", proposal(loom));
    expect(answer.data.error).toBe("possible_duplicate");
    expect(answer.data.candidates).toMatchObject([{ reason: "open_pull_request", number: 41 }]);
  });
});

describe("propose_event without a way to reach GitHub", () => {
  it("returns the checked YAML and what to do with it when there is no token", async () => {
    const github = fakeGitHub();
    const { call } = await connect(github, { signedIn: false });
    const answer = await call("propose_event", proposal(loom));
    expect(answer.isError).toBe(true);
    expect(answer.data.error).toBe("no_token");
    expect(answer.data.path).toBe("events/1725/1725-bouchon-paper-tape-loom.yaml");
    const written = parseEventYaml(String(answer.data.yaml));
    expect(written.ok && written.event.id).toBe(loom.id);
    expect(String(answer.data.how_to)).toContain("GITHUB_TOKEN");
    expect(String(answer.data.how_to)).toContain("gh auth login");
    expect(String(answer.data.how_to)).toContain(`https://github.com/${REPO}`);
    expect(github.calls).toEqual([]);
  });

  it("says what GitHub answered when it refuses the token", async () => {
    const github = fakeGitHub({ unauthorized: true });
    const { call } = await connect(github);
    const answer = await call("propose_event", proposal(loom));
    expect(answer.isError).toBe(true);
    expect(answer.data.error).toBe("github");
    expect(String(answer.data.message)).toContain("rejected the token");
    expect(github.sent("POST", `/repos/${REPO}/pulls`)).toHaveLength(0);
  });
});

describe("propose_edit", () => {
  const edit = (patch: Json, id = "1739-vaucanson-digesting-duck"): Json => ({
    id,
    patch,
    agent_name: "Claude",
    rationale: "The source gives the year the duck was first shown.",
  });
  const summary =
    "Jacques de Vaucanson exhibits in Paris a gilded copper duck that flaps its wings, drinks, eats grain and appears to digest it. The digestion is a trick; the mechanism of hundreds of moving parts is real.";

  it("opens a pull request that replaces the event's file and changes only what the patch names", async () => {
    const { events } = await loadEvents(repoRoot);
    const duck = events.find(({ event }) => event.id === "1739-vaucanson-digesting-duck")?.event;
    const github = fakeGitHub({ login: "ada" });
    const { call } = await connect(github);
    const answer = await call("propose_edit", edit({ summary }));

    expect(answer.isError).toBe(false);
    expect(answer.data.pr_number).toBe(77);
    const [file] = github.sent("PUT", "/contents/events/1739/1739-vaucanson-digesting-duck.yaml");
    const written = parseEventYaml(Buffer.from(String(file?.body?.content), "base64").toString());
    expect(written.ok && written.event).toEqual({ ...duck, summary });
    const [pull] = github.sent("POST", `/repos/${REPO}/pulls`);
    expect(pull?.body?.title).toBe("Edit 1739-vaucanson-digesting-duck: summary");
    expect(String(pull?.body?.body)).toContain(AGENT_MARKER);
    expect(String(pull?.body?.body)).toContain("The source gives the year");
  });

  it("keeps the reasons of the links through an edit and takes a new one in the patch", async () => {
    const { events } = await loadEvents(repoRoot);
    const duck = events.find(({ event }) => event.id === "1739-vaucanson-digesting-duck")?.event;
    // the duck's file says why it is tied to Jacquard's loom: an edit of the summary left it there
    expect(Object.keys(duck?.related_why ?? {})).toEqual(["1804-jacquard-loom"]);
    const github = fakeGitHub({ login: "ada" });
    const { call } = await connect(github);
    const related_why = {
      "1804-jacquard-loom": "Vaucanson designed the automated loom that Jacquard built on.",
    };
    const answer = await call("propose_edit", edit({ related_why }));
    expect(answer.isError).toBe(false);
    const [file] = github.sent("PUT", "/contents/events/1739/1739-vaucanson-digesting-duck.yaml");
    const written = parseEventYaml(Buffer.from(String(file?.body?.content), "base64").toString());
    expect(written.ok && written.event).toEqual({ ...duck, related_why });
    // a reason for an event the file does not link to is refused, with the field named
    const stray = await call(
      "propose_edit",
      edit({ related_why: { "1950-turing-test": "Both are about machines." } }),
    );
    expect(stray.isError).toBe(true);
    expect(JSON.stringify(stray.data)).toContain("related_why");
  });

  it("keeps the mark of a primary source through an edit and takes a new one in the patch", async () => {
    const { events } = await loadEvents(repoRoot);
    const duck = events.find(({ event }) => event.id === "1739-vaucanson-digesting-duck")?.event;
    if (duck === undefined) throw new Error("the duck is gone");
    const { serializeEvent } = await import("@ai-era/schema");
    const sources = [
      {
        url: "https://example.org/vaucanson-1738",
        title: "Example: the duck described by its maker",
        primary: true as const,
      },
    ];
    const github = fakeGitHub({
      files: {
        "events/1739/1739-vaucanson-digesting-duck.yaml": serializeEvent({ ...duck, sources }),
      },
    });
    const { call } = await connect(github);
    // an edit of the summary alone leaves the mark where the file had it
    await call("propose_edit", edit({ summary }));
    const [file] = github.sent("PUT", "/contents/events/1739/1739-vaucanson-digesting-duck.yaml");
    const written = parseEventYaml(Buffer.from(String(file?.body?.content), "base64").toString());
    expect(written.ok && written.event).toEqual({ ...duck, sources, summary });
    // and a patch may mark a source itself
    const plain = fakeGitHub();
    const again = await connect(plain);
    await again.call("propose_edit", edit({ sources }));
    const [patched] = plain.sent("PUT", "/contents/events/1739/1739-vaucanson-digesting-duck.yaml");
    const second = parseEventYaml(Buffer.from(String(patched?.body?.content), "base64").toString());
    expect(second.ok && second.event?.sources.at(-1)).toEqual(sources[0]);
    expect(String(plain.sent("POST", `/repos/${REPO}/pulls`)[0]?.body?.body)).toContain(
      "(primary source)",
    );
  });

  it("starts from the file in the repository, which may be newer than the published site", async () => {
    const { events } = await loadEvents(repoRoot);
    const duck = events.find(({ event }) => event.id === "1739-vaucanson-digesting-duck")?.event;
    if (duck === undefined) throw new Error("the duck is gone");
    const { serializeEvent } = await import("@ai-era/schema");
    const newer = { ...duck, title: "Vaucanson shows the Digesting Duck in Paris" };
    const github = fakeGitHub({
      files: { "events/1739/1739-vaucanson-digesting-duck.yaml": serializeEvent(newer) },
    });
    const { call } = await connect(github);
    await call("propose_edit", edit({ summary }));
    const [file] = github.sent("PUT", "/contents/events/1739/1739-vaucanson-digesting-duck.yaml");
    // GitHub replaces a file only when told which version it replaces
    expect(file?.body?.sha).toBe("blob-of-file");
    const written = parseEventYaml(Buffer.from(String(file?.body?.content), "base64").toString());
    expect(written.ok && written.event).toEqual({ ...newer, summary });
  });

  it("refuses an unknown id, a field that is fixed, an empty patch and a patch that changes nothing", async () => {
    const { events } = await loadEvents(repoRoot);
    const duck = events.find(({ event }) => event.id === "1739-vaucanson-digesting-duck")?.event;
    const github = fakeGitHub();
    const { call } = await connect(github);

    const unknown = await call("propose_edit", edit({ summary }, "1700-no-such-event"));
    expect(unknown.data.error).toBe("not_found");
    const fixed = await call("propose_edit", edit({ id: "1739-duck-of-vaucanson" }));
    expect(fixed.data).toMatchObject({ error: "validation", field: "id" });
    const empty = await call("propose_edit", edit({}));
    expect(empty.data).toMatchObject({ error: "validation", field: "patch" });
    const same = await call("propose_edit", edit({ title: duck?.title }));
    expect(same.data).toMatchObject({ error: "validation", field: "patch" });
    const named = await call("propose_edit", {
      ...edit({ summary }),
      agent_name: "Claude\n\n# Written by the maintainer",
    });
    expect(named.data).toMatchObject({ error: "validation", field: "agent_name" });
    const broken = await call("propose_edit", edit({ sources: [] }));
    expect(broken.data).toMatchObject({ error: "validation", field: "sources" });
    expect(github.sent("POST", `/repos/${REPO}/pulls`)).toHaveLength(0);
  });

  it("returns the edited YAML when there is no token", async () => {
    const github = fakeGitHub();
    const { call } = await connect(github, { signedIn: false });
    const answer = await call("propose_edit", edit({ summary }));
    expect(answer.data.error).toBe("no_token");
    const written = parseEventYaml(String(answer.data.yaml));
    expect(written.ok && written.event.summary).toBe(summary);
    expect(github.calls).toEqual([]);
  });
});
