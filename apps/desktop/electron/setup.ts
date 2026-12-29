import { spawnSync } from "node:child_process";
import { parentPort, workerData } from "node:worker_threads";
import { probe, providerId } from "../../../src/providers/adapter.ts";
import { adapters } from "../../../src/providers/index.ts";
import { taskProvider, type SetupReport } from "../bridge.ts";

const provider = taskProvider.parse(workerData);
const git = probe("git", ["--version"]);
const docker = probe("docker", ["--version"]);
const server = docker.ok ? spawnSync("docker", ["info", "--format", "{{.ServerVersion}}"], {
  stdio: "ignore", timeout: 3000, killSignal: "SIGKILL",
}) : undefined;

const report: SetupReport = {
  git: git.ok ? "ready" : git.missing ? "missing" : "unavailable",
  docker: server?.status === 0 ? "ready" : docker.missing ? "missing" : "unavailable",
  agents: [],
};

const providers = provider === "auto" ? providerId.options : [provider];
for (const id of providers) {
  const { eligible, reason } = adapters[id].detect();
  report.agents.push({ id, eligible, reason });
}

parentPort!.postMessage(report);
