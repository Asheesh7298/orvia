import { expect, it } from "vitest";
import { choose, classify, type Candidate } from "../src/router/route.ts";

const available = { eligible: true, reason: "signed in" };
const providers: Candidate[] = [
  { id: "codex", access: available },
  { id: "gemini", access: available },
  { id: "claude", access: { eligible: false, reason: "quota exhausted" } },
];

it.each([
  ["Style the checkout button", "ui"],
  ["Fix cart removals after reload", "logic"],
  ["Update README.md", "docs"],
  ["Edit the button and save state in storage", "mixed"],
])("classifies %s locally", (task, category) => {
  expect(classify(task)).toBe(category);
});

it("applies explicit choice, category preference, project default and stable order", () => {
  expect(choose(providers, "codex", "gemini", "gemini").id).toBe("codex");
  expect(choose(providers, undefined, "gemini", "codex").id).toBe("gemini");
  expect(choose(providers, undefined, "claude", "gemini").id).toBe("gemini");
  expect(choose(providers).id).toBe("codex");
});

it("never replaces an unavailable explicit choice", () => {
  expect(() => choose(providers, "claude", "codex")).toThrow("quota exhausted");
  expect(() => choose(providers.slice(2))).toThrow("No eligible provider");
});
