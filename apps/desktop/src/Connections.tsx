import { useState } from "react";
import { Bot, GitBranch, RefreshCw } from "lucide-react";
import type { ProviderReport } from "../bridge";
import { agents, type Agent } from "./data";
import { AgentIcon } from "./Icons";

export const providerIds = {
  Codex: "codex", Claude: "claude", Gemini: "gemini",
} as const satisfies Record<Agent, keyof ProviderReport>;

export function useAccess() {
  const [report, setReport] = useState<ProviderReport>();
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  async function refresh() {
    if (!window.orvia) return;
    setChecking(true);
    setFailed(false);
    try {
      setReport(await window.orvia.checkProviders());
    } catch {
      setReport(undefined);
      setFailed(true);
    } finally {
      setChecking(false);
    }
  }
  return { report, checking, failed, refresh };
}

export function Connections() {
  const { report, checking, failed, refresh } = useAccess();
  return <div className="connections rows">
    <section>
      <h2><Bot size={19}/>Coding agents</h2>
      <p>Sign in through each agent’s CLI, then check access on this computer.</p>
      {report && agents.map(agent => <div className="access-row" key={agent}>
        <AgentIcon name={agent}/>{agent}
        <span className={report[providerIds[agent]].eligible ? "green" : "muted"}>
          {report[providerIds[agent]].reason}
        </span>
      </div>)}
      {failed && <p role="alert">Couldn’t check access. Try again.</p>}
      <button className="secondary" disabled={checking} onClick={refresh}>
        <RefreshCw size={15} className={checking ? "animate-spin" : ""}/>
        {checking ? "Checking…" : report ? "Refresh access" : "Check access"}
      </button>
    </section>
    <section>
      <h2><GitBranch size={18}/>GitHub repositories</h2>
      <p>GitHub sign-in only verifies your identity. You’ll be able to choose repositories in a future update.</p>
    </section>
  </div>;
}
