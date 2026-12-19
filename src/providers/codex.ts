import { spawnSync } from "node:child_process";

// Use the CLI's own login. Never inherit API keys or provider overrides.
function codexEnv() {
  const env: NodeJS.ProcessEnv = {};
  for (const key of ["PATH", "HOME", "CODEX_HOME", "LANG", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}

export function codexAccess() {
  const result = spawnSync("codex", ["login", "status"], {
    env: codexEnv(), encoding: "utf8", timeout: 3000, killSignal: "SIGKILL",
    maxBuffer: 16 * 1024, stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error && "code" in result.error && result.error.code === "ENOENT") return "missing";
  const output = [result.stdout, result.stderr].join("\n").trim();
  if (result.status === 0 && /^Logged in using ChatGPT$/im.test(output)) {
    return "ChatGPT login detected, quota unverified";
  }
  if (/not logged in/i.test(output)) return "signed out";
  if (/api key/i.test(output)) return "API key login blocked";
  return "access unverified";
}
