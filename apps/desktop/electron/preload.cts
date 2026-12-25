import type { DesktopBridge } from "../bridge.ts";

// A sandboxed preload can require Electron, but cannot load local modules.
const { contextBridge, ipcRenderer }: typeof import("electron") = require("electron");

const bridge: DesktopBridge = {
  chooseFolder: () => ipcRenderer.invoke("orvia:chooseFolder"),
  checkProviders: () => ipcRenderer.invoke("orvia:checkProviders"),
};

contextBridge.exposeInMainWorld("orvia", bridge);
