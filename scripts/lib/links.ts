/** What one request to a source URL told us. */
export interface LinkResult {
  url: string;
  /** `ok`: opens. `blocked`: the site refuses automated requests, a person must look. `dead`: does not open. */
  verdict: "ok" | "blocked" | "dead";
  detail: string;
}

export interface CheckOptions {
  timeoutMs?: number;
  retries?: number;
  fetch?: typeof fetch;
}

const USER_AGENT = "ai-era-link-check/1.0 (+https://github.com/Baukaalm/ai-era)";

export function classifyStatus(status: number): LinkResult["verdict"] {
  if (status >= 200 && status < 400) return "ok";
  if (status === 401 || status === 403 || status === 429) return "blocked";
  return "dead";
}

/** The DOI inside a doi.org link, or undefined for any other URL. */
export function doiOf(url: string): string | undefined {
  const match = /^https?:\/\/(?:dx\.)?doi\.org\/(10\.[^?#]+)/.exec(url);
  return match?.[1];
}

/**
 * Publishers often refuse automated requests, so a doi.org link ends in 403 although the paper
 * exists. The DOI registry answers anyone: a registered DOI is a source that opens for a reader.
 */
async function isRegisteredDoi(doi: string, options: CheckOptions): Promise<boolean> {
  const { timeoutMs = 15_000, fetch: doFetch = fetch } = options;
  try {
    const response = await doFetch(`https://doi.org/api/handles/${doi}`, {
      headers: { "user-agent": USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
    await response.body?.cancel();
    return response.status === 200;
  } catch {
    return false;
  }
}

export async function checkUrl(url: string, options: CheckOptions = {}): Promise<LinkResult> {
  const result = await requestUrl(url, options);
  const doi = doiOf(url);
  if (result.verdict === "blocked" && doi !== undefined && (await isRegisteredDoi(doi, options))) {
    return { url, verdict: "ok", detail: `${result.detail}, DOI registered` };
  }
  return result;
}

async function requestUrl(url: string, options: CheckOptions): Promise<LinkResult> {
  const { timeoutMs = 15_000, retries = 1, fetch: doFetch = fetch } = options;
  let detail = "";
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await doFetch(url, {
        redirect: "follow",
        headers: { "user-agent": USER_AGENT, accept: "text/html,application/pdf,*/*" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      await response.body?.cancel();
      const verdict = classifyStatus(response.status);
      detail = `HTTP ${String(response.status)}`;
      // a dead answer may be a hiccup: ask once more before believing it
      if (verdict !== "dead" || attempt === retries) return { url, verdict, detail };
    } catch (error) {
      detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    }
  }
  return { url, verdict: "dead", detail };
}

/** Checks many URLs with a small pool, so one slow site does not hold up the rest. */
export async function checkUrls(
  urls: readonly string[],
  options: CheckOptions & { concurrency?: number } = {},
): Promise<LinkResult[]> {
  const { concurrency = 8, ...checkOptions } = options;
  const unique = [...new Set(urls)];
  const results = new Map<string, LinkResult>();
  let next = 0;
  async function worker(): Promise<void> {
    while (next < unique.length) {
      const url = unique[next];
      next += 1;
      if (url !== undefined) results.set(url, await checkUrl(url, checkOptions));
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, unique.length) }, worker));
  return unique.flatMap((url) => results.get(url) ?? []);
}
