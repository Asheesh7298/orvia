import { app, BrowserWindow, dialog, session, shell, type IpcMainInvokeEvent } from "electron";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { accountRequest, type DesktopBridge, type ProviderReport } from "../bridge.ts";
import { createAccount } from "./account.ts";
import { githubRequest } from "../github.ts";
import { githubSession } from "./github.ts";

import { launchRequest, launchTask } from "./launch.ts";

const renderer = join(app.getAppPath(), "apps/desktop/dist/index.html");
const workspaceUrl = pathToFileURL(renderer).href;

// The CLI adapters use bounded synchronous probes. Keep them off the UI thread.
function probeProviders() {
  return new Promise<ProviderReport>((resolve, reject) => {
    const worker = new Worker(new URL("./providers.js", import.meta.url));
    worker.once("message", report => {
      worker.off("exit", stopped);
      resolve(report);
    });
    function stopped() {
      reject(new Error("Provider check stopped before reporting."));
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
  const github = githubSession(url => shell.openExternal(url));
  contents.on("did-start-navigation", details => {
    if (details.isMainFrame && !details.isSameDocument) {
      generation++;
      github.disconnect();
    }
  });
  const account = createAccount(url => shell.openExternal(url), () => {
    generation++;
    github.disconnect();
    if (!contents.isDestroyed()) contents.send("orvia:signedOut");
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
      return await launchTask(window, parsed.data, current);
    } finally {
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
      pending ??= probeProviders().finally(() => { pending = undefined; });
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
