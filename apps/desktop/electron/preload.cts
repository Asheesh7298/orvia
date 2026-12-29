import type { DesktopBridge } from "../bridge.ts";

// A sandboxed preload can require Electron, but cannot load local modules.
const { contextBridge, ipcRenderer }: typeof import("electron") = require("electron");

const bridge: DesktopBridge = {
  publishPatch: (id, digest, title) => ipcRenderer.invoke("orvia:publishPatch", id, digest, title),
  changePatch: (id, digest, action) => ipcRenderer.invoke("orvia:changePatch", id, digest, action),
  exportPatch: (id, digest) => ipcRenderer.invoke("orvia:exportPatch", id, digest),
  verifyPatch: (id, digest) => ipcRenderer.invoke("orvia:verifyPatch", id, digest),
  reviewRun: id => ipcRenderer.invoke("orvia:reviewRun", id),
  usage: () => ipcRenderer.invoke("orvia:usage"),
  recentRuns: () => ipcRenderer.invoke("orvia:recentRuns"),
  cancelRun: id => ipcRenderer.invoke("orvia:cancelRun", id),
  recentRepositories: () => ipcRenderer.invoke("orvia:recentRepositories"),
  checkSetup: provider => ipcRenderer.invoke("orvia:checkSetup", provider),
  launchTask: request => ipcRenderer.invoke("orvia:launchTask", request),
  github: request => ipcRenderer.invoke("orvia:github", request),
  account: request => ipcRenderer.invoke("orvia:account", request),
  onSignedOut(callback) {
    const listener = () => callback();
    ipcRenderer.on("orvia:signedOut", listener);
    return () => { ipcRenderer.off("orvia:signedOut", listener); };
  },
  chooseFolder: () => ipcRenderer.invoke("orvia:chooseFolder"),
  checkProviders: () => ipcRenderer.invoke("orvia:checkProviders"),
};

contextBridge.exposeInMainWorld("orvia", bridge);
