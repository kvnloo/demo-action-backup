// The action: when a pull request is merged, ask tday.com to record a demo of it on the person's Mac,
// optionally comment the run's link on the pull request, and optionally wait for the video.

import { commentBody, upsertComment, type GitHubContext } from "./comment";
import { getBooleanInput, getInput, type Env, type Logger } from "./core";
import { createClient, TdayError, type DemoRun, type Fetch } from "./tday";

export interface Deps {
  env: Env;
  event: Record<string, unknown>;
  fetch: Fetch;
  log: Logger;
  setOutput: (name: string, value: string) => void;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}

const AGENTS = ["claude", "codex", "custom"];
const POLL_MS = 15_000;

interface PullRequestPayload {
  number?: number;
  merged?: boolean;
  merge_commit_sha?: string | null;
  title?: string;
  body?: string | null;
  head?: { sha?: string };
  base?: { repo?: { full_name?: string } };
}

function writeOutputs(deps: Deps, run: DemoRun, existing?: boolean) {
  deps.setOutput("run-id", run.id);
  deps.setOutput("run-url", run.runUrl);
  deps.setOutput("status", run.status);
  deps.setOutput("studio-url", run.studioUrl ?? "");
  deps.setOutput("share-url", run.shareUrl ?? "");
  deps.setOutput("video-url", run.shareUrl ?? run.studioUrl ?? "");
  if (existing !== undefined) deps.setOutput("existing", String(existing));
}

/** Runs the action. Resolves with the process exit code. */
export async function run(deps: Deps): Promise<number> {
  const { env, log } = deps;
  const failOnError = getBooleanInput(env, "fail-on-error", false);
  const apiKey = getInput(env, "api-key");
  log.mask(apiKey);
  if (!apiKey) {
    // A pull request from a fork gets no secrets on pull_request: a warning, not a red job.
    const why = "The api-key input is empty, so no demo was asked for. Pull requests from forks get no secrets on pull_request (see pull_request_target in the README); otherwise create a key in tday.com (Settings > Integrations > GitHub Action) and pass it from a secret.";
    if (failOnError) log.error(why);
    else log.warning(why);
    deps.setOutput("status", "error");
    return failOnError ? 1 : 0;
  }
  const pr = deps.event.pull_request as PullRequestPayload | undefined;
  if (!pr?.number) {
    log.error("This action runs on pull_request events: on: pull_request: types: [closed].");
    return 1;
  }
  if (!pr.merged) {
    log.notice(`Pull request #${pr.number} was closed without merging: no demo.`);
    deps.setOutput("status", "skipped");
    return 0;
  }
  const agent = getInput(env, "agent").toLowerCase();
  if (agent && !AGENTS.includes(agent)) {
    log.error(`The agent input must be one of ${AGENTS.join(", ")}, not "${agent}".`);
    return 1;
  }
  const repo = pr.base?.repo?.full_name ?? (deps.event.repository as { full_name?: string } | undefined)?.full_name ?? env.GITHUB_REPOSITORY ?? "";
  const sha = pr.merge_commit_sha || pr.head?.sha || "";
  const client = createClient(deps.fetch, getInput(env, "base-url") || "https://tday.com", apiKey);
  const wait = getBooleanInput(env, "wait", false);
  const comment = getBooleanInput(env, "comment", true);
  const token = getInput(env, "github-token");
  const ctx: GitHubContext = { apiUrl: env.GITHUB_API_URL || "https://api.github.com", token, repo, issueNumber: pr.number };
  let commentId: number | undefined;
  const postComment = async (current: DemoRun, waiting: boolean) => {
    if (!comment) return;
    if (!token) return log.warning("No github-token, so no pull request comment.");
    try {
      commentId = await upsertComment(deps.fetch, ctx, commentBody(current, waiting), commentId);
    } catch (error) {
      log.warning(`Could not comment on the pull request: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  let current: DemoRun;
  try {
    const asked = await client.request({
      repo,
      pullRequest: pr.number,
      sha,
      title: pr.title ?? "",
      body: pr.body ?? null,
      ...(agent ? { agent } : {}),
      ...(getInput(env, "device") ? { device: getInput(env, "device") } : {}),
      ...(getInput(env, "brand-id") ? { brandId: getInput(env, "brand-id") } : {}),
    });
    current = asked.run;
    writeOutputs(deps, current, asked.existing);
    log.info(`${asked.existing ? "Already asked" : "Asked"}: ${current.statusText}. ${current.runUrl}`);
    if (!current.deviceOnline && !current.finished) log.warning("Your Mac has not checked in lately. The demo starts once tday.com for Mac is open (a request waits up to 30 minutes).");
  } catch (error) {
    const message = error instanceof TdayError ? error.message : `Unexpected error: ${String(error)}`;
    deps.setOutput("status", "error");
    if (failOnError) log.error(message);
    else log.warning(`No demo for this pull request: ${message}`);
    return failOnError ? 1 : 0;
  }
  await postComment(current, wait);
  if (!wait || current.finished) return current.status === "failed" && failOnError ? 1 : 0;

  const minutes = Math.min(Math.max(Number(getInput(env, "wait-minutes") || 45) || 45, 1), 340);
  const deadline = deps.now() + minutes * 60_000;
  while (!current.finished && deps.now() < deadline) {
    await deps.sleep(POLL_MS);
    try {
      const next = await client.get(current.id);
      if (next.statusText !== current.statusText) log.info(next.statusText);
      current = next;
    } catch (error) {
      log.warning(`Could not read the demo's state: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  writeOutputs(deps, current);
  await postComment(current, true);
  if (!current.finished) {
    log.notice(`Stopped waiting after ${minutes} minutes. The demo goes on: ${current.runUrl}`);
    return 0;
  }
  if (current.status === "succeeded") {
    log.notice(`Demo ready: ${current.shareUrl ?? current.studioUrl ?? current.runUrl}`);
    return 0;
  }
  const why = `No demo was made: ${current.error ?? current.statusText}`;
  if (failOnError) log.error(why);
  else log.warning(why);
  return failOnError ? 1 : 0;
}
