import { app, BrowserWindow, dialog, session, shell, type IpcMainInvokeEvent } from "electron";
import { realpath, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { Worker } from "node:worker_threads";
import { accountRequest, taskProvider, type TaskProvider, type SetupReport, type RecentRepository, type DesktopBridge, type ExportResult, type RunSummary, type RunReview, type ProviderReport } from "../bridge.ts";
import { createAccount } from "./account.ts";
import { githubRequest } from "../github.ts";
import { githubSession } from "./github.ts";

import { pullTitle, type PublicationPlan } from "../../../src/runner/publish.ts";
import { launchRequest, launchTask } from "./launch.ts";

const renderer = join(app.getAppPath(), "apps/desktop/dist/index.html");
const workspaceUrl = pathToFileURL(renderer).href;

// The CLI adapters use bounded synchronous probes. Keep them off the UI thread.
function workerResult<T>(script: URL, workerData?: TaskProvider | {
  id: string; digest?: string; action?: "apply" | "rollback";
  publication?: { title: string; approved?: PublicationPlan };
}) {
  return new Promise<T>((resolve, reject) => {
    const worker = new Worker(script, { workerData });
    worker.once("message", report => {
      worker.off("exit", stopped);
      resolve(report);
    });
    function stopped() {
      reject(new Error("Workspace worker stopped before reporting."));
    }
    worker.once("error", reject);
    worker.once("exit", stopped);
  });
}

function connectWorkspace(window: BrowserWindow) {
  const contents = window.webContents;
  let pending: Promise<ProviderReport> | undefined;
  function validate(event: IpcMainInvokeEvent) {
    const frame = event.senderFrame;
    if (!frame || frame !== contents.mainFrame || frame.url.split("#")[0] !== workspaceUrl) {
      throw new Error("Invalid workspace request.");
    }
  }
  let generation = 0;
  let launching = false;
  let exporting = false;
  let changing = false;
  let active: { id: string; cancel: () => boolean } | undefined;
  let reading: Promise<RunSummary[]> | undefined;
  const github = githubSession(url => shell.openExternal(url));
  contents.on("did-start-navigation", details => {
    if (details.isMainFrame && !details.isSameDocument) {
      generation++;
      github.disconnect();
    }
  });
  const account = createAccount(url => shell.openExternal(url), () => {
    generation++;
    active = undefined;
    github.disconnect();
    if (!contents.isDestroyed()) contents.send("orvia:signedOut");
  });
  async function requireSession(event: IpcMainInvokeEvent) {
    validate(event);
    const started = generation;
    const state = await account({ action: "status" });
    if (started !== generation || (!state.profile && state.mode !== "demo")) throw new Error("Session expired.");
  }
  type Usage = Awaited<ReturnType<DesktopBridge["usage"]>>;
  let usage: Promise<Usage> | undefined;
  contents.ipc.handle("orvia:usage", async (event, ...args) => {
    await requireSession(event);
    if (args.length) throw new Error("Invalid usage request.");
    const started = generation;
    usage ??= workerResult<Usage>(new URL("./usage.js", import.meta.url))
      .finally(() => { usage = undefined; });
    const groups = await usage;
    await requireSession(event);
    if (started !== generation) throw new Error("Session expired.");
    return groups;
  });
  contents.ipc.handle("orvia:recentRuns", async (event, ...args) => {
    await requireSession(event);
    if (args.length) throw new Error("Invalid history request.");
    reading ??= workerResult<RunSummary[]>(new URL("./runs.js", import.meta.url))
      .finally(() => { reading = undefined; });
    const runs = await reading;
    await requireSession(event);
    return { runs, cancellable: active?.id ?? null };
  });
  async function readReview(event: IpcMainInvokeEvent, args: unknown[], verify: boolean) {
    await requireSession(event);
    const id = z.uuid().safeParse(args[0]);
    if (args.length !== (verify ? 2 : 1) || !id.success) throw new Error("Invalid run ID.");
    const request = verify
      ? { id: id.data, digest: z.string().regex(/^[a-f0-9]{64}$/).parse(args[1]) }
      : { id: id.data };
    const started = generation;
    const review = await workerResult<RunReview>(new URL("./review.js", import.meta.url), request);
    await requireSession(event);
    if (started !== generation) throw new Error("Session expired.");
    return review;
  }
  contents.ipc.handle("orvia:reviewRun", (event, ...args) => readReview(event, args, false));
  contents.ipc.handle("orvia:verifyPatch", (event, ...args) => readReview(event, args, true));
  contents.ipc.handle("orvia:publishPatch", async (event, ...args) => {
    await requireSession(event);
    if (changing || args.length !== 3) throw new Error("Invalid publication request.");
    const id = z.uuid().parse(args[0]);
    const digest = z.string().regex(/^[a-f0-9]{64}$/).parse(args[1]);
    const title = pullTitle.parse(args[2]);
    const started = generation;
    const script = new URL("./review.js", import.meta.url);
    async function ensureCurrent() {
      await requireSession(event);
      if (started !== generation) throw new Error("Session expired.");
    }
    changing = true;
    try {
      const plan = await workerResult<PublicationPlan>(script, { id, digest, publication: { title } });
      await ensureCurrent();
      const choice = await dialog.showMessageBox(window, {
        type: "warning", defaultId: 0, cancelId: 0,
        buttons: ["Cancel", "Push and create draft PR"],
        message: "Publish to " + plan.repo + " (" + (plan.private ? "private" : "public") + ")?",
        detail: ["GitHub account @" + plan.login, plan.branch + " → " + plan.base, "Base " + plan.sha,
          "Staged tree " + plan.tree, "Commit and PR title", title,
          "Signed-off-by: " + plan.name + " <" + plan.email + ">",
          "This publishes your staged patch and sign-off. Local changes stay staged."].join("\n"),
      });
      if (choice.response !== 1) return null;
      await ensureCurrent();
      const result = await workerResult<RunReview>(script, { id, digest, publication: { title, approved: plan } });
      await ensureCurrent();
      return result;
    } finally {
      changing = false;
    }
  });
  contents.ipc.handle("orvia:changePatch", async (event, ...args) => {
    await requireSession(event);
    if (changing || args.length !== 3) throw new Error("Invalid patch request.");
    const id = z.uuid().parse(args[0]);
    const digest = z.string().regex(/^[a-f0-9]{64}$/).parse(args[1]);
    const action = z.enum(["apply", "rollback"]).parse(args[2]);
    const started = generation;
    changing = true;
    try {
      const review = await readReview(event, [id], false);
      if (review.digest !== digest || review.change !== action || !review.source) {
        throw new Error("Reload and review the patch.");
      }
      const { repository, branch, base } = review.source;
      const undo = action === "rollback";
      const choice = await dialog.showMessageBox(window, {
        type: "warning", defaultId: 0, cancelId: 0,
        buttons: ["Cancel", undo ? "Roll back patch" : "Apply and stage"],
        message: undo ? "Reverse the staged changes?" : "Apply and stage the verified changes?",
        detail: [repository, branch || "Detached HEAD", base, "Run " + id + " · Attempt " + review.attempt,
          undo ? "Only the unchanged staged patch can be reversed." : "No commit or push will be made."].join("\n"),
      });
      if (choice.response !== 1) return null;
      await requireSession(event);
      if (started !== generation) throw new Error("Session expired.");
      const updated = await workerResult<RunReview>(new URL("./review.js", import.meta.url), { id, digest, action });
      await requireSession(event);
      if (started !== generation) throw new Error("Session expired.");
      return updated;
    } finally {
      changing = false;
    }
  });
  contents.ipc.handle("orvia:exportPatch", async (event, ...args): Promise<ExportResult> => {
    await requireSession(event);
    if (exporting || args.length !== 2) throw new Error("Invalid export request.");
    const id = z.uuid().parse(args[0]);
    const digest = z.string().regex(/^[a-f0-9]{64}$/).parse(args[1]);
    const started = generation;
    exporting = true;
    try {
      const choice = await dialog.showSaveDialog(window, {
        title: "Export reviewed patch",
        defaultPath: join(app.getPath("downloads"), "orvia-" + id.slice(0, 8) + ".patch"),
        filters: [{ name: "Git patch", extensions: ["patch"] }],
      });
      if (choice.canceled || !choice.filePath) return "cancelled";
      if (extname(choice.filePath) !== ".patch") return "destination";
      const folder = await realpath(dirname(choice.filePath));
      // Reload after the dialog closes. Only write the exact preview the user saw.
      const review = await readReview(event, [id], false);
      if (started !== generation || review.digest !== digest) return "changed";
      const source = review.source?.repository;
      if (source && (folder === source || folder.startsWith(source + sep))) return "destination";
      await writeFile(join(folder, basename(choice.filePath)), review.diff, { flag: "wx", mode: 0o600 });
      return "saved";
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "EEXIST") return "exists";
      throw error;
    } finally {
      exporting = false;
    }
  });
  contents.ipc.handle("orvia:cancelRun", async (event, ...args) => {
    await requireSession(event);
    if (args.length !== 1 || !active || active.id !== args[0]) return false;
    const sent = active.cancel();
    if (sent) active = undefined;
    return sent;
  });
  const readRepositories = () => workerResult<RecentRepository[]>(new URL("./repositories.js", import.meta.url));
  contents.ipc.handle("orvia:recentRepositories", async (event, ...args) => {
    await requireSession(event);
    if (args.length) throw new Error("Invalid recent repository request.");
    const started = generation;
    const repositories = await readRepositories();
    if (started !== generation) throw new Error("Session expired.");
    return repositories;
  });
  contents.ipc.handle("orvia:checkSetup", async (event, ...args) => {
    await requireSession(event);
    const provider = taskProvider.safeParse(args[0]);
    if (args.length !== 1 || !provider.success) throw new Error("Invalid setup request.");
    const started = generation;
    const report = await workerResult<SetupReport>(new URL("./setup.js", import.meta.url), provider.data);
    if (started !== generation) throw new Error("Session expired.");
    return report;
  });
  contents.ipc.handle("orvia:launchTask", async (event, ...args) => {
    validate(event);
    const parsed = launchRequest.safeParse(args[0]);
    if (args.length !== 1 || !parsed.success) throw new Error("Invalid task request.");
    if (launching) throw new Error("A task launch is already in progress.");
    const started = generation;
    launching = true;
    try {
      const state = await account({ action: "status" });
      const current = () => !contents.isDestroyed() && generation === started;
      if (!current() || (!state.profile && state.mode !== "demo")) throw new Error("Sign in to start a task.");
      const recentId = parsed.data.recentRunId;
      const recent = recentId ? (await readRepositories()).find(repo => repo.id === recentId) : undefined;
      if (recentId && !recent) throw new Error("That recent repository is no longer listed. Choose its folder again.");
      if (!current()) return "Run canceled.";
      return await launchTask(window, parsed.data, current, (id, cancel) => {
        if (current()) active = { id, cancel };
      }, recent?.path);
    } finally {
      active = undefined;
      launching = false;
    }
  });
  contents.ipc.handle("orvia:github", async (event, ...args) => {
    validate(event);
    const parsed = githubRequest.safeParse(args[0]);
    if (!parsed.success || args.length !== 1) throw new Error("Invalid GitHub request.");
    const state = await account({ action: "status" });
    if (!state.profile && state.mode !== "demo") return { type: "disconnected" };
    return github.request(parsed.data);
  });
  contents.ipc.handle("orvia:account", (event, ...args) => {
    validate(event);
    const parsed = accountRequest.safeParse(args[0]);
    if (!parsed.success || args.length !== 1) throw new Error("Invalid account request.");
    return account(parsed.data);
  });
  const handlers: Pick<DesktopBridge, "chooseFolder" | "checkProviders"> = {
    async chooseFolder() {
      const result = await dialog.showOpenDialog(window, {
        title: "Choose project folder",
        properties: ["openDirectory"],
      });
      const path = result.filePaths[0];
      if (result.canceled || !path) return null;
      return { name: basename(path) || path, path };
    },
    checkProviders() {
      pending ??= workerResult<ProviderReport>(new URL("./providers.js", import.meta.url)).finally(() => { pending = undefined; });
      return pending;
    },
  };

  for (const [method, handle] of Object.entries(handlers)) {
    contents.ipc.handle("orvia:" + method, async (event, ...args) => {
      validate(event);
      if (args.length) throw new Error("Invalid workspace request.");
      try {
        return await handle();
      } catch {
        throw new Error("Workspace request failed.");
      }
    });
  }
}

async function openWorkspace() {
  const window = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 760,
    minHeight: 560,
    backgroundColor: "#101012",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(import.meta.dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  connectWorkspace(window);
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", event => event.preventDefault());
  window.once("ready-to-show", () => window.show());
  await window.loadFile(renderer);
}

app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, reply) => reply(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  await openWorkspace();
}).catch(error => {
  console.error("Could not open the Orvia workspace.", error);
  app.exit(1);
});

app.on("window-all-closed", () => app.quit());
