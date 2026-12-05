// tday.com's demo request API, as this action calls it.

/** A demo request as tday.com answers it (`POST /api/v1/demos/requests`, `GET /api/v1/demos/requests/<id>`). */
export interface DemoRun {
  id: string;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  statusText: string;
  finished: boolean;
  error: string | null;
  repo: string;
  pullRequest: number;
  sha: string;
  device: string;
  deviceOnline: boolean;
  agent: string;
  runUrl: string;
  studioUrl: string | null;
  shareUrl: string | null;
  videoStatus: string | null;
}

export interface DemoRequest {
  repo: string;
  pullRequest: number;
  sha: string;
  title: string;
  body: string | null;
  agent?: string;
  device?: string;
  brandId?: string;
}

export class TdayError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

export type Fetch = typeof fetch;

const USER_AGENT = "tday-demo-action";

async function call<T>(fetchImpl: Fetch, url: string, apiKey: string, init: { method: string; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: init.method,
      headers: {
        authorization: `Bearer ${apiKey}`,
        accept: "application/json",
        "user-agent": USER_AGENT,
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch (error) {
    throw new TdayError(`Could not reach tday.com: ${error instanceof Error ? error.message : String(error)}`, 0);
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: string; code?: string }) | null;
  if (!res.ok) {
    const why = json?.error ?? `tday.com answered ${res.status}.`;
    const hint = res.status === 401 ? " Check the api-key input: create a key in tday.com under Settings > Integrations > GitHub Action." : "";
    throw new TdayError(`${why}${hint}`, res.status, json?.code);
  }
  if (!json) throw new TdayError("tday.com sent an answer this action could not read.", res.status);
  return json;
}

export function createClient(fetchImpl: Fetch, baseUrl: string, apiKey: string) {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    request: (body: DemoRequest) => call<{ run: DemoRun; existing: boolean }>(fetchImpl, `${base}/api/v1/demos/requests`, apiKey, { method: "POST", body }),
    get: async (id: string) => (await call<{ run: DemoRun }>(fetchImpl, `${base}/api/v1/demos/requests/${encodeURIComponent(id)}`, apiKey, { method: "GET" })).run,
  };
}

export type TdayClient = ReturnType<typeof createClient>;
