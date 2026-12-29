import { existsSync } from "node:fs";
import { taskProvider } from "../bridge.ts";
import { app, dialog, type BrowserWindow } from "electron";
import { createInterface } from "node:readline";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";

export const launchRequest = z.strictObject({
  task: z.string().trim().min(1).max(2200),
  provider: taskProvider,
  recentRunId: z.uuid().optional(),
  issue: z.strictObject({ repository: z.string().max(256).regex(/^[\w-]+\/[\w.-]+$/), number: z.int().positive() }).optional(),
});
const execute = promisify(execFile);

export async function launchTask(window: BrowserWindow, request: z.infer<typeof launchRequest>, current: () => boolean,
  onRun: (id: string, cancel: () => boolean) => void, recentPath?: string) {
  let repository = recentPath;
  if (!repository) {
    const folder = await dialog.showOpenDialog(window, {
      title: "Select the trusted Git repository for this run", properties: ["openDirectory"],
    });
    if (folder.canceled) return "Run canceled.";
    repository = folder.filePaths[0];
  }
  if (!repository || !current()) return "Run canceled.";
  if (recentPath && !existsSync(recentPath)) throw new Error("This recent repository has moved. Choose its folder again.");

  const issue = request.issue;
  const task = issue ? `${request.task}\n\nGitHub issue: https://github.com/${issue.repository}/issues/${issue.number}` : request.task;

  async function run(approvedPlan?: string) {
    const entry = app.isPackaged ? "dist/src/cli/index.js" : "src/cli/index.ts";
    const args = [join(app.getAppPath(), entry), "run", "--repo", repository!,
      ...(request.provider === "auto" ? [] : ["--provider", request.provider]),
      ...(issue ? ["--github-origin", issue.repository] : []),
      ...(approvedPlan ? ["--expect-plan", approvedPlan] : ["--dry-run"]), "--", task];
    try {
      const execution = execute(app.isPackaged ? process.execPath : "node", args, {
        cwd: app.getAppPath(), maxBuffer: 1024 * 1024,
        env: app.isPackaged ? { ...process.env, ELECTRON_RUN_AS_NODE: "1" } : process.env,
      });
      const child = execution.child;
      if (approvedPlan && child.stdout) {
        const lines = createInterface({ input: child.stdout });
        lines.on("line", line => {
          if (!line.startsWith("Run ID: ")) return;
          const id = z.uuid().safeParse(line.slice(8));
          if (id.success) onRun(id.data, () => child.kill("SIGINT"));
          lines.close();
        });
      }
      return (await execution).stdout.trim();
    } catch (error) {
      const diagnostic = error instanceof Error && "stderr" in error ? String(error.stderr) : "";
      throw new Error(diagnostic.split("\n").findLast(line => line.startsWith("orvia:")) ??
        "Could not run Orvia. Check the Node.js installation and local CLI access.");
    }
  }

  const preview = await run();
  const ids = preview.split("\n").filter(line => line.startsWith("Plan ID: "));
  const planId = ids[0]?.slice("Plan ID: ".length);
  if (ids.length !== 1 || !planId || !/^[a-f0-9]{64}$/.test(planId)) {
    throw new Error("Could not identify the routing plan. Preview again.");
  }
  const plan = preview.replace("Plan ID: " + planId + "\n", "");
  if (!current()) return "Run canceled.";
  const choice = await dialog.showMessageBox(window, {
    type: "question", message: "Launch this coding task?", buttons: ["Cancel", "Launch task"],
    defaultId: 0, cancelId: 0,
    detail: [repository, task, plan, "This live run can use your coding agent allowance."].join("\n\n"),
  });
  if (choice.response !== 1 || !current()) return "Run canceled.";
  return run(planId);
}
