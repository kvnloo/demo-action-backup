// Entry point: the runner starts dist/index.mjs, built from here by `bun run build`.

import { readEvent, setOutput, stdoutLogger } from "./core";
import { run } from "./run";

run({
  env: process.env,
  event: readEvent(process.env),
  fetch: globalThis.fetch,
  log: stdoutLogger,
  setOutput: (name, value) => setOutput(process.env, name, value),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
}).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    stdoutLogger.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  },
);
