import { execFile, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const commands = {
  typecheck: ["node_modules/.bin/tsc", "--pretty", "false"],
  logic: ["node", "logic.ts"],
  browser: ["node", "browser.ts"],
};

type Stage = keyof typeof commands;
const outcome = z.object({
  status: z.enum(["passed", "failed", "unavailable"]),
  detail: z.string().optional(),
  screenshots: z.array(z.object({
    name: z.enum(["after-reload", "last-item", "failure"]),
    png: z.base64(),
  })).max(6).default([]),
  tokens: z.number().optional(),
  maxCalls: z.number().optional(),
});

export type Check = {
  name: Stage | "patch" | "test";
  status: "passed" | "failed" | "unavailable" | "skipped";
  detail: string;
  modelCalls?: number;
};

export function containerArgs(name: string) {
  return [
    "run", "--name", name, "--rm", "--init", "--pull", "never",
    "--network", "none", "--read-only", "--user", "node", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges", "--cpus", "2", "--memory", "1g",
    "--memory-swap", "1g", "--pids-limit", "256", "--tmpfs", "/tmp:rw,size=256m",
  ];
}

export function dockerArgs(stage: Stage, file: string, name: string) {
  return [
    ...containerArgs(name),
    "--tmpfs", "/opt/evaluators/cart/.e2e:rw,uid=1000,size=32m",
    "--mount", `type=bind,src=${file},dst=/opt/fixtures/cart/cart.ts,readonly`,
    "orvia-cart:1", ...commands[stage],
  ];
}

export function execute(signal: AbortSignal, args: (name: string) => string[]) {
  const name = "orvia-check-" + randomUUID();
  return new Promise<{ code: number; output: string }>((resolve, reject) => {
    execFile("docker", args(name), {
      signal, killSignal: "SIGKILL", maxBuffer: 8 * 1024 * 1024, encoding: "utf8",
    }, (error, stdout) => {
      if (signal.aborted || (error && typeof error.code !== "number")) {
        // Killing the Docker client alone does not stop a running container.
        if (error?.code !== "ENOENT") {
          spawnSync("docker", ["rm", "--force", name], { timeout: 5000, stdio: "ignore" });
        }
        return reject(new Error("Docker could not complete the check."));
      }
      resolve({ code: Number(error?.code ?? 0), output: stdout });
    });
  });
}

function detail(value: string) {
  return value.replace(/[\x00-\x09\x0b-\x1f\x7f]/g, " ").slice(0, 1600);
}

export async function runCheck(
  name: Stage, file: string, directory: string, signal: AbortSignal,
): Promise<Check> {
  try {
    signal.throwIfAborted();
    const { code, output } = await execute(signal, container => dockerArgs(name, file, container));
    if (name === "typecheck" && code === 0) return { name, status: "passed", detail: "" };
    if (name === "typecheck" && (code === 1 || code === 2) && /error TS\d+/.test(output)) {
      return { name, status: "failed", detail: detail(output) };
    }
    if (code !== 0) throw new Error("Container failed");

    const report = outcome.parse(JSON.parse(output));
    if (name === "browser" && report.status !== "unavailable") {
      if (report.tokens !== 0 || report.maxCalls !== 0) throw new Error("Unexpected model usage");
      const labels = new Set(report.screenshots.map(image => image.name));
      if (report.status === "passed" && (!labels.has("after-reload") || !labels.has("last-item"))) {
        throw new Error("Missing browser evidence");
      }
      for (const [i, image] of report.screenshots.entries()) {
        const bytes = Buffer.from(image.png, "base64");
        if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error("Invalid PNG");
        writeFileSync(join(directory, `${i + 1}-${image.name}.png`), bytes, { flag: "wx", mode: 0o600 });
      }
      return { name, status: report.status, detail: detail(report.detail ?? ""), modelCalls: 0 };
    }
    return { name, status: report.status, detail: detail(report.detail ?? "") };
  } catch {
    return {
      name, status: "unavailable",
      detail: signal.aborted ? "Verification interrupted or timed out." :
        "Check could not complete. Check Docker and rebuild the image with pnpm prepare:cart.",
    };
  }
}
