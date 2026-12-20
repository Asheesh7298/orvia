import { expect, it } from "vitest";
import { claude } from "../src/providers/claude.ts";
import { gemini } from "../src/providers/gemini.ts";

it("parses a Claude final result without returning its transcript", () => {
  const result = { type: "result", subtype: "success", is_error: false, result: "SECRET" };
  expect(claude.parse(JSON.stringify(result))).toEqual({ input: null, output: null });
  expect(claude.parse(JSON.stringify({ ...result, usage: { input_tokens: 7, output_tokens: 0 } })))
    .toEqual({ input: 7, output: 0 });
  expect(() => claude.parse(JSON.stringify({ ...result, is_error: true }))).toThrow("failed turn");
});

it("takes Antigravity usage from the result without double counting steps", () => {
  const partial = '{"event":"step_update","step_update":{"usage":{"input_tokens":32}}}\n';
  expect(gemini.parse(partial + '{"event":"result","result":{"status":"SUCCESS"}}'))
    .toEqual({ input: null, output: null });
  expect(gemini.parse(partial + '{"event":"result","result":{"status":"SUCCESS","usage":{"input_tokens":40}}}'))
    .toEqual({ input: 40, output: null });
  expect(() => gemini.parse(partial)).toThrow("Missing");
});

it.each([claude, gemini])("rejects malformed $id responses", (adapter) => {
  for (const stream of ["", "invalid", "null", "{}", "[]"]) {
    expect(() => adapter.parse(stream)).toThrow();
  }
});

it("stops on explicit provider quota errors", () => {
  expect(() => gemini.parse('{"event":"result","result":{"status":"ERROR","error":"quota exhausted"}}'))
    .toThrow("quota");
  expect(() => claude.parse('{"type":"result","is_error":true,"error":"rate_limit"}')).toThrow("quota");
});
