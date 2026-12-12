import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { checkUrl, checkUrls, classifyStatus, doiOf } from "./links.ts";

let server: Server;
let base: string;
let flakyHits = 0;

beforeAll(async () => {
  server = createServer((request, response) => {
    const routes: Record<string, number> = {
      "/ok": 200,
      "/moved": 302,
      "/landing": 200,
      "/forbidden": 403,
      "/busy": 429,
      "/gone": 404,
      "/broken": 500,
    };
    if (request.url === "/flaky") {
      flakyHits += 1;
      response.writeHead(flakyHits === 1 ? 503 : 200).end();
      return;
    }
    const status = routes[request.url ?? ""] ?? 404;
    response.writeHead(status, status === 302 ? { location: "/landing" } : {}).end("body");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

describe("classifyStatus", () => {
  it("treats 2xx and 3xx as open, bot refusals as blocked, the rest as dead", () => {
    expect([200, 204, 301, 399].map(classifyStatus)).toEqual(["ok", "ok", "ok", "ok"]);
    expect([403, 429].map(classifyStatus)).toEqual(["blocked", "blocked"]);
    expect([400, 401, 404, 410, 500, 503].map(classifyStatus)).toEqual([
      "dead",
      "dead",
      "dead",
      "dead",
      "dead",
      "dead",
    ]);
  });
});

describe("checkUrl against a real server", () => {
  it.each([
    ["/ok", "ok", "HTTP 200"],
    ["/moved", "ok", "HTTP 200"],
    ["/forbidden", "blocked", "HTTP 403"],
    ["/busy", "blocked", "HTTP 429"],
    ["/gone", "dead", "HTTP 404"],
    ["/broken", "dead", "HTTP 500"],
  ])("%s is %s", async (route, verdict, detail) => {
    expect(await checkUrl(base + route)).toEqual({ url: base + route, verdict, detail });
  });

  it("asks a second time before calling a link dead", async () => {
    expect(await checkUrl(`${base}/flaky`)).toMatchObject({ verdict: "ok" });
    expect(flakyHits).toBe(2);
  });

  it("leaves a host that does not answer for a person to open", async () => {
    // a site may drop the checker's connection and still open for a reader
    const result = await checkUrl("http://127.0.0.1:1/nothing", { retries: 0, timeoutMs: 2000 });
    expect(result.verdict).toBe("blocked");
    expect(result.detail).toMatch(/^no answer \(\w+\)$/);
  });

  it("reports a domain that does not exist as dead", async () => {
    const result = await checkUrl("https://no-such-host.invalid/page", { retries: 0 });
    expect(result).toMatchObject({ verdict: "dead", detail: "the domain does not exist" });
  });
});

describe("checkUrls", () => {
  it("checks each distinct URL once and keeps the order", async () => {
    const results = await checkUrls([`${base}/ok`, `${base}/gone`, `${base}/ok`]);
    expect(results.map((result) => result.verdict)).toEqual(["ok", "dead"]);
  });
});

describe("a doi.org link that the publisher blocks", () => {
  const fakeFetch = (registryStatus: number): typeof fetch =>
    ((input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : String(input);
      const status = url.startsWith("https://doi.org/api/handles/") ? registryStatus : 403;
      return Promise.resolve(new Response(null, { status }));
    }) as typeof fetch;

  it("extracts the DOI", () => {
    expect(doiOf("https://doi.org/10.1038/323533a0")).toBe("10.1038/323533a0");
    expect(doiOf("http://dx.doi.org/10.1162/neco.1997.9.8.1735")).toBe(
      "10.1162/neco.1997.9.8.1735",
    );
    expect(doiOf("https://example.org/10.1038/323533a0")).toBeUndefined();
  });

  it("counts as open when the DOI is registered", async () => {
    const result = await checkUrl("https://doi.org/10.1038/323533a0", { fetch: fakeFetch(200) });
    expect(result).toEqual({
      url: "https://doi.org/10.1038/323533a0",
      verdict: "ok",
      detail: "HTTP 403, DOI registered",
    });
  });

  it("stays blocked when the registry does not know the DOI", async () => {
    const result = await checkUrl("https://doi.org/10.9999/unknown", { fetch: fakeFetch(404) });
    expect(result.verdict).toBe("blocked");
  });

  it("does not consult the registry for other sites", async () => {
    const result = await checkUrl("https://example.org/page", { fetch: fakeFetch(200) });
    expect(result.verdict).toBe("blocked");
  });
});
