import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const report = "/tmp/vitest.json";
const child = spawnSync("node_modules/.bin/vitest", [
  "run", "cart.test.ts", "--no-cache", "--reporter=json", `--outputFile=${report}`,
], { stdio: "ignore" });
const result = JSON.parse(readFileSync(report, "utf8"));
if (child.status === 0 && result.success && result.numPassedTests === 2 && result.numTotalTests === 2) {
  console.log(JSON.stringify({ status: "passed" }));
} else if (child.status === 1 && result.numFailedTests > 0) {
  const failed = result.testResults[0].assertionResults.find((test: { status: string }) => test.status === "failed");
  console.log(JSON.stringify({ status: "failed", detail: failed?.failureMessages?.[0] ?? "Cart logic failed." }));
} else {
  console.log(JSON.stringify({ status: "unavailable", detail: "Incomplete Vitest run." }));
}
