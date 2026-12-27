import { app, dialog, type BrowserWindow } from "electron";
import { createInterface } from "node:readline";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";

export const launchRequest = z.strictObject({
  task: z.string().trim().min(1).max(2200),
  provider: z.enum(["codex", "claude", "gemini"]),
});
const execute = promisify(execFile);

export async function launchTask(window: BrowserWindow, request: z.infer<typeof launchRequest>, current: () => boolean,
  onRun: (id: string, cancel: () => boolean) => void) {
  const folder = await dialog.showOpenDialog(window, {
    title: "Select the trusted Git repository for this run", properties: ["openDirectory"],
  });
  const repository = folder.filePaths[0];
  if (folder.canceled || !repository || !current()) return "Run canceled.";

  async function run(preview: boolean) {
    const entry = app.isPackaged ? "dist/src/cli/index.js" : "src/cli/index.ts";
    const args = [join(app.getAppPath(), entry), "run", "--repo", repository!,
      "--provider", request.provider, ...(preview ? ["--dry-run"] : []), "--", request.task];
    try {
      const execution = execute(app.isPackaged ? process.execPath : "node", args, {
        cwd: app.getAppPath(), maxBuffer: 1024 * 1024,
        env: app.isPackaged ? { ...process.env, ELECTRON_RUN_AS_NODE: "1" } : process.env,
      });
      const child = execution.child;
      if (!preview && child.stdout) {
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

  const plan = await run(true);
  if (!current()) return "Run canceled.";
  const choice = await dialog.showMessageBox(window, {
    type: "question", message: "Launch this coding task?", buttons: ["Cancel", "Launch task"],
    defaultId: 0, cancelId: 0,
    detail: [repository, request.task, plan, "This live run can use your coding agent allowance."].join("\n\n"),
  });
  if (choice.response !== 1 || !current()) return "Run canceled.";
  return run(false);
}
