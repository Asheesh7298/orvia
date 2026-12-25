import { app, BrowserWindow, session } from "electron";
import { join } from "node:path";

const renderer = join(app.getAppPath(), "apps/desktop/dist/index.html");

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
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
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
