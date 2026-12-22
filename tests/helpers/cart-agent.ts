#!/usr/bin/env node
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const file = (name: string) => join(homedir(), name);
if (process.argv[2] === "login") {
  console.error("Logged in using ChatGPT");
  process.exit(0);
}
if (process.argv[2] !== "exec") process.exit(2);
const scenario = readFileSync(file("scenario"), "utf8");
const input = readFileSync(0, "utf8");
const source = readFileSync("cart.ts", "utf8");
const second = existsSync(file("calls"));
appendFileSync(file("calls"), JSON.stringify({ input, source }) + "\n");
if (scenario === "timeout") {
  setTimeout(() => process.exit(1), 30_000);
} else {
  if (scenario === "blocked") {
    writeFileSync(file(".orvia/config.json"), JSON.stringify({ quotaBlocked: ["codex"] }));
  }
  if (scenario === "outside") writeFileSync("outside.ts", "// unexpected");
  if (second && scenario === "quota") {
    console.log(JSON.stringify({ type: "turn.failed", error: "quota exceeded" }));
    process.exit(0);
  }
  const candidate = second
    ? source.replace("  return remaining;", '  storage.setItem("cart", JSON.stringify(remaining));\n  return remaining;')
    : source.replace(/^  storage.setItem.*\n/m, "");
  if (scenario !== "unchanged") writeFileSync("cart.ts", candidate);
  console.log(JSON.stringify({ type: "turn.completed", usage: { input_tokens: 20, output_tokens: 0 } }));
}
