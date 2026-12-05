import { describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getBooleanInput, getInput, plainLine, setOutput } from "./core";

describe("core", () => {
  it("reads inputs as the runner names them (dashes kept, upper case)", () => {
    expect(getInput({ "INPUT_API-KEY": " k " }, "api-key")).toBe("k");
    expect(getBooleanInput({ INPUT_WAIT: "TRUE" }, "wait", false)).toBe(true);
    expect(getBooleanInput({}, "wait", true)).toBe(true);
    expect(() => getBooleanInput({ INPUT_WAIT: "maybe" }, "wait", false)).toThrow();
  });

  it("never lets a log line become a workflow command", () => {
    expect(plainLine("::add-mask::x")).toBe("> ::add-mask::x");
    expect(plainLine("ok\n::set-output name=x::y")).toBe("ok ::set-output name=x::y");
    expect(plainLine("  ::error::x")).toBe(">   ::error::x");
    expect(plainLine("Recording the demo")).toBe("Recording the demo");
  });

  it("writes outputs with a delimiter, so a value cannot add outputs of its own", () => {
    const file = join(mkdtempSync(join(tmpdir(), "tday-action-")), "out");
    setOutput({ GITHUB_OUTPUT: file }, "status", "queued\nrun-id=evil");
    const text = readFileSync(file, "utf8");
    expect(text).toMatch(/^status<<(tday_[a-f0-9]{16})\nqueued\nrun-id=evil\n\1\n$/);
  });
});
