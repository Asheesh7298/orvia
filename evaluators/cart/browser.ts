import { spawnSync } from "node:child_process";
import { existsSync, globSync, readFileSync } from "node:fs";

type Result = {
  status: string;
  attempts: { error?: { code: string; message: string } }[];
};

const child = spawnSync("node_modules/.bin/e2e", ["run", "--trace", "on", "--no-cache"], {
  stdio: "ignore",
});

// Only export the fixed checks' verdict, failures and screenshots. Never export a raw trace.
if (!existsSync(".e2e/report.json") || (child.status !== 0 && child.status !== 1)) {
  console.log(JSON.stringify({ status: "unavailable", detail: "Browser or e2e runner unavailable." }));
} else {
  const { run } = JSON.parse(readFileSync(".e2e/report.json", "utf8"));
  const results: Result[] = run.results;
  const failed = results.filter(result => result.status === "failed");
  const passed = results.length === 2 && results.every(result => result.status === "passed");
  const status = child.status === 0 && passed ? "passed" :
    child.status === 1 && failed.length ? "failed" : "unavailable";
  const detail = failed.map(result => {
    const error = result.attempts[0]?.error;
    return error ? `${error.code}: ${error.message}` : "Browser test failed.";
  }).join("\n");
  const screenshots = globSync(".e2e/results/**/screenshots/*.png").sort().map(file => ({
    name: file.endsWith("-after-reload.png") ? "after-reload" :
      file.endsWith("-last-item.png") ? "last-item" : "failure",
    png: readFileSync(file, "base64"),
  }));
  console.log(JSON.stringify({
    status, detail, screenshots,
    tokens: run.usage.modelTokens, maxCalls: run.usage.maxModelCallsInStep,
  }));
}
