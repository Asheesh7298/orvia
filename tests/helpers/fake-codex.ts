#!/usr/bin/env node
import { spawn } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const home = homedir();
const scenario = readFileSync(join(home, "scenario"), "utf8");
if (process.argv[2] === "login") {
  console.error(scenario === "blocked" ? "Logged in using API key SECRET" : "Logged in using ChatGPT");
  process.exit(0);
}

if (process.argv[2] !== "exec" || process.env.OPENAI_API_KEY || process.env.CODEX_API_KEY) {
  process.exit(2);
}
const input = readFileSync(0, "utf8");
const args = process.argv.slice(2);
appendFileSync(join(home, "calls"), JSON.stringify({ args, cwd: process.cwd(), input }) + "\n");
writeFileSync("value.txt", "updated\n");
console.error("SECRET diagnostic");
console.log(JSON.stringify({ type: "item.completed", text: "SECRET transcript" }));

if (scenario === "wait") {
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  writeFileSync(join(home, "pids"), [process.pid, child.pid].join(","));
} else {
  console.log(JSON.stringify({ type: scenario === "fail" ? "turn.failed" : "turn.completed" }));
}
