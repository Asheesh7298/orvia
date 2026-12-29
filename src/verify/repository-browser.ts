// Runs inside the offline browser container. Only a small summary and PNGs leave it.
export const repositoryBrowser = String.raw`
  import { spawnSync } from "node:child_process";
  import { closeSync, constants, fstatSync, globSync, openSync, readFileSync, realpathSync, rmSync } from "node:fs";
  import { resolve } from "node:path";

  rmSync(".e2e", { recursive: true, force: true });
  const processResult = spawnSync("node", ["--run", "test:e2e"], { stdio: "ignore" });
  if (![0, 1].includes(processResult.status)) process.exit(2);
  function readArtifact(file, limit) {
    const path = resolve(file);
    if (realpathSync(path) !== path) return;
    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = fstatSync(fd);
      if (stat.isFile() && stat.size <= limit) return readFileSync(fd);
    } finally {
      closeSync(fd);
    }
  }

  const document = readArtifact(".e2e/report.json", 4 * 1024 * 1024);
  if (!document) process.exit(2);
  const run = JSON.parse(document.toString("utf8")).run;
  const results = run.results;
  if (run.usage.modelTokens !== 0 || run.usage.maxModelCallsInStep !== 0) process.exit(2);
  const failed = results.filter(test => test.status === "failed");
  const passed = results.length > 0 && results.every(test => test.status === "passed");
  const status = processResult.status === 0 && passed ? "passed" :
    processResult.status === 1 && failed.length ? "failed" : "unavailable";
  const detail = failed.length
    ? failed.map(test => test.attempts?.at(-1)?.error?.message ?? "Browser assertion failed.").join("\n").slice(0, 1600)
    : "";
  const screenshots = [];
  for (const file of globSync(".e2e/results/**/screenshots/*.png")) {
    if (screenshots.length === 2) break;
    try {
      const png = readArtifact(file, 512 * 1024);
      if (png?.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") continue;
      const encoded = png.toString("base64");
      if (!screenshots.includes(encoded)) screenshots.push(encoded);
    } catch {
      // A missing image does not affect the test verdict.
    }
  }
  console.log(JSON.stringify({ status, detail, screenshots }));
`;
