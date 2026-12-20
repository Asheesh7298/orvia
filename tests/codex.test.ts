import { expect, it } from "vitest";
import { checkTurn } from "../src/providers/codex.ts";
import { runCommand } from "../src/runner/process.ts";

it("accepts a completed JSONL turn with or without usage", () => {
  const start = '{"type":"turn.started"}\n';
  checkTurn(start + '{"type":"turn.completed","usage":{"input_tokens":1}}\n');
  checkTurn(start + '{"type":"turn.completed"}');
});

it.each([
  "", '{"type":"turn.started"}', "not JSON", "null", "{}",
  '{"type":"turn.failed"}', '{"type":"error"}\n{"type":"turn.completed"}',
])("rejects incomplete, failed or malformed output (case %#)", (output) => {
  expect(() => checkTurn(output)).toThrow();
});

const command = {
  executable: process.execPath, cwd: process.cwd(), env: {}, input: "test", timeoutMs: 2000,
};

it("stops an unresponsive command on timeout", async () => {
  await expect(runCommand({
    ...command, args: ["-e", "setInterval(() => {}, 1000)"], timeoutMs: 150,
  })).rejects.toThrow("timed out");
});

it("discards diagnostics and output on failure", async () => {
  await expect(runCommand({
    ...command, args: ["-e", 'console.error("SECRET"); console.log("SECRET"); process.exitCode = 1'],
  })).rejects.toThrow(/^Agent exited unsuccessfully\. Check CLI access and quota\.$/);
});

it("preserves reported zeroes and distinguishes missing counts", () => {
  expect(checkTurn('{"type":"turn.completed","usage":{"input_tokens":0}}'))
    .toEqual({ input: 0, output: null });
  expect(() => checkTurn('{"type":"turn.completed","usage":{"output_tokens":-1}}')).toThrow("token");
});

it("classifies quota errors even when the CLI exits nonzero", async () => {
  await expect(runCommand({
    ...command, args: ["-e", 'console.error("SECRET insufficient_quota"); process.exitCode = 1'],
  })).rejects.toThrow(/^Provider quota or rate limit reached. No retry or fallback\.$/);
});
