import { expect, it } from "vitest";
import { describeSample, recommend } from "../src/router/recommend.ts";
import type { Sample } from "../src/storage/routing.ts";

const a: Sample = { id: "codex", runs: 10, passed: 8, attempts: 10, tokens: 1000, elapsedMs: 8000 };
const b: Sample = { ...a, id: "claude" };
const c: Sample = { ...a, id: "gemini" };

it("does not rank sparse or unavailable data even if one sample looks perfect", () => {
  expect(recommend(null).id).toBeUndefined();
  expect(recommend([a]).id).toBeUndefined();
  expect(recommend([a, { ...b, runs: 9, passed: 9 }, { ...c, passed: 2 }]).id).toBeUndefined();
});

it("requires a 20 percentage point lead over all alternatives", () => {
  const leader = { ...c, passed: 10, tokens: null, attempts: 15 };
  expect(recommend([a, b, leader])).toEqual({ id: "gemini", reason: "higher verified rate" });
  expect(recommend([leader, a, { ...b, passed: 9 }]).id).toBeUndefined();
  expect(recommend([a, b, { ...c, passed: 4 }]).id).toBeUndefined();
});

it("compares rates with unequal sample sizes and uses attempts before tokens", () => {
  const larger = { ...b, runs: 20, passed: 16, attempts: 25, tokens: 10 };
  expect(recommend([larger, a])).toEqual({ id: "codex", reason: "fewer attempts per fix" });
  expect(recommend([a, { ...larger, attempts: 24 }]).id).toBeUndefined();
  expect(recommend([a, { ...larger, attempts: 20, tokens: 1600 }])).toEqual({
    id: "claude", reason: "fewer reported tokens per fix",
  });
});

it("does not infer cheaper usage from missing counts, clock time or zero successes", () => {
  expect(recommend([a, { ...b, tokens: null, elapsedMs: 1 }]).id).toBeUndefined();
  expect(recommend([a, { ...b, tokens: 801 }]).id).toBeUndefined();
  expect(recommend([{ ...a, passed: 0 }, { ...b, passed: 0, tokens: 0 }]).id).toBeUndefined();
  expect(recommend([{ ...a, tokens: 0 }, { ...b, tokens: 0 }]).id).toBeUndefined();
  expect(describeSample({ ...a, tokens: null })).toContain("tokens/fix unknown, ms/fix 1000");
  expect(describeSample({ ...a, passed: 0 })).toContain("tokens/fix unknown, ms/fix unknown");
});
