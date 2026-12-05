// The few pieces of the GitHub Actions runtime this action needs, without @actions/core, so the
// bundle has no dependencies: inputs, outputs, log annotations and the event payload.

import { appendFileSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

export type Env = Record<string, string | undefined>;

/** An input as the runner passes it (`INPUT_<NAME>`, upper-cased, spaces as underscores). */
export function getInput(env: Env, name: string): string {
  return (env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] ?? "").trim();
}

export function getBooleanInput(env: Env, name: string, fallback: boolean): boolean {
  const raw = getInput(env, name).toLowerCase();
  if (!raw) return fallback;
  if (["true", "yes", "1", "on"].includes(raw)) return true;
  if (["false", "no", "0", "off"].includes(raw)) return false;
  throw new Error(`Input ${name} must be true or false, not "${raw}".`);
}

/** Escapes a workflow-command message (the runner reads %, CR and LF specially). */
function escapeData(text: string): string {
  return text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}

export interface Logger {
  info(message: string): void;
  notice(message: string): void;
  warning(message: string): void;
  error(message: string): void;
  mask(secret: string): void;
}

/**
 * A plain log line that text from tday.com (and so from the coding agent) cannot turn into a workflow command:
 * one line, and never starting with "::".
 */
export function plainLine(text: string): string {
  const line = text.replace(/[\r\n]+/g, " ");
  return /^\s*::/.test(line) ? `> ${line}` : line;
}

export const stdoutLogger: Logger = {
  info: (message) => console.log(plainLine(message)),
  notice: (message) => console.log(`::notice::${escapeData(message)}`),
  warning: (message) => console.log(`::warning::${escapeData(message)}`),
  error: (message) => console.log(`::error::${escapeData(message)}`),
  mask: (secret) => {
    if (secret) console.log(`::add-mask::${escapeData(secret)}`);
  },
};

/** Writes a step output to the file the runner names (`GITHUB_OUTPUT`), with a random delimiter. */
export function setOutput(env: Env, name: string, value: string): void {
  const file = env.GITHUB_OUTPUT;
  if (!file) return;
  const delimiter = `tday_${randomBytes(8).toString("hex")}`;
  appendFileSync(file, `${name}<<${delimiter}\n${value}\n${delimiter}\n`);
}

/** The webhook payload of the event that started the workflow. */
export function readEvent(env: Env): Record<string, unknown> {
  const path = env.GITHUB_EVENT_PATH;
  if (!path) return {};
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}
