import { useState } from "react";
import type { SetupReport, TaskProvider } from "../bridge";

const clients = {
  codex: { label: "Codex", command: "codex login" },
  claude: { label: "Claude Code", command: "claude auth login" },
  gemini: { label: "Gemini via Antigravity", command: "agy" },
};

export function TaskSetup({ provider, disabled }: { provider: TaskProvider; disabled: boolean }) {
  const [report, setReport] = useState<SetupReport>();
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);

  async function check() {
    setChecking(true);
    setFailed(false);
    setReport(undefined);
    try {
      setReport(await window.orvia!.checkSetup(provider));
    } catch {
      setFailed(true);
    } finally {
      setChecking(false);
    }
  }

  return <section aria-label="Local setup">
    <button className="secondary" type="button" disabled={disabled || checking} onClick={check}>
      {checking ? "Checking setup…" : report ? "Check setup again" : "Check setup"}
    </button>
    {report && <ul aria-live="polite" className="mt-3 grid gap-2 text-sm">
      <li><strong>Git</strong> · {report.git === "ready" ? "Ready" : report.git === "missing"
        ? "Install Git, then reopen Orvia." : <>Run <code>git --version</code> in a terminal to check your installation.</>}</li>
      <li><strong>Docker</strong> · {report.docker === "ready" ? "Ready" : <>
        {report.docker === "missing" ? "Install Docker" : "Start Docker and check access with docker info"}. Required for patch verification.
      </>}</li>
      {report.agents.map(({ id, eligible, reason }) => <li key={id}>
        <strong>{clients[id].label}</strong> · {reason}
        {!eligible && <div className="muted">
          {reason === "quota exhausted" ? "Wait for your allowance to reset or choose another agent."
            : <>Install the CLI if needed and sign in from a terminal with <code>{clients[id].command}</code>.</>}
        </div>}
      </li>)}
    </ul>}
    {failed && <p role="alert" className="red mt-2 text-sm">Couldn’t check local setup. Try again.</p>}
  </section>;
}
