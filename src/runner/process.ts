import { spawn } from "node:child_process";

export class AgentStop extends Error {
  readonly state: "timeout" | "cancelled" | "quota";
  constructor(state: AgentStop["state"], message: string) {
    super(message);
    this.state = state;
  }
}

type Command = {
  executable: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  cwd: string;
  input: string;
  timeoutMs: number;
};

// One detached Linux process group lets Ctrl+C stop the CLI and its subprocesses together.
export function runCommand(command: Command): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command.executable, command.args, {
      cwd: command.cwd, env: command.env, detached: true, stdio: ["pipe", "pipe", "pipe"],
    });
    let failure: Error | undefined;
    let bytes = 0;
    let diagnostics = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (part: string) => { diagnostics = (diagnostics + part).slice(-8192); });
    child.stderr.on("error", () => stop("Could not read agent diagnostics."));
    const output: Buffer[] = [];

    function stop(message: string, state?: AgentStop["state"]) {
      if (failure) return;
      failure = state ? new AgentStop(state, message) : new Error(message);
      if (!child.pid) return;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") {
          failure = new Error("Could not stop the agent process group.");
          child.kill("SIGKILL");
        }
      }
    }

    const cancel = () => stop("Agent run cancelled.", "cancelled");
    process.on("SIGINT", cancel);
    process.on("SIGTERM", cancel);
    const timer = setTimeout(() => stop("Agent timed out.", "timeout"), command.timeoutMs);
    child.on("error", () => stop("Could not start the agent."));
    child.stdin.on("error", () => stop("Could not deliver the task to the agent."));
    child.stdout.on("error", () => stop("Could not read agent output."));
    child.stdout.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > 16 * 1024 * 1024) return stop("Agent output exceeds 16 MiB.");
      output.push(chunk);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      process.off("SIGINT", cancel);
      process.off("SIGTERM", cancel);
      if (failure) return reject(failure);
      const stream = Buffer.concat(output).toString("utf8");
      if (code !== 0) {
        return reject(quotaError(diagnostics + "\n" + stream) ??
          new Error("Agent exited unsuccessfully. Check CLI access and quota."));
      }
      resolve(stream);
    });
    child.stdin.end(command.input);
  });
}

export function quotaError(message: string) {
  if (/quota[_ -]?(exhausted|exceeded)|rate[_ -]?limit|usage[_ -]?limit|resource_exhausted|insufficient_quota/i.test(message)) {
    return new AgentStop("quota", "Provider quota or rate limit reached. No retry or fallback.");
  }
}
