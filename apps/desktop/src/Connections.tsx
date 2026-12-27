import { useState } from "react";
import { Bot, GitBranch, LockKeyhole, RefreshCw, Search } from "lucide-react";
import { manageGitHub, useGitHub } from "./githubStore";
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

export function RepositoryPicker() {
  const { login, busy, repos, selected, more, error } = useGitHub();
  const [filter, setFilter] = useState("");
  const visible = repos.filter(repo => repo.nameWithOwner.toLowerCase().includes(filter.trim().toLowerCase()));
  return <section className="repo-picker">
    <h2><GitBranch size={18}/>GitHub repositories</h2>
    {!login ? <>
      <p>Use your local GitHub CLI account to list repositories. Choose one to read its issues and pull requests.</p>
      <button className="primary mt-4" disabled={busy} onClick={() => manageGitHub("connect")}>
        {busy ? "Connecting…" : "Connect GitHub"}
      </button>
    </> : <>
      <div className="flex items-center justify-between mt-3 gap-3 flex-wrap">
        <span className="muted break-all">@{login} · Read only</span>
        <button className="orange" disabled={busy} onClick={() => {
          setFilter("");
          void manageGitHub("disconnect");
        }}>Disconnect</button>
      </div>
      <label className="filter-input mt-4">
        <Search size={16}/><input type="search" aria-label="Find a repository" placeholder="Find a repository"
          value={filter} onChange={e => setFilter(e.target.value)}/>
      </label>
      <div className="repo-options">
        {visible.map(repo => <button key={repo.id} disabled={busy} aria-pressed={selected?.id === repo.id}
          onClick={() => useGitHub.setState({ selected: repo })}>
          {repo.isPrivate && <LockKeyhole size={14} aria-label="Private"/>}{repo.nameWithOwner}
        </button>)}
        {!visible.length && <p>{filter ? "No matches in the loaded repositories." : "No repositories available."}</p>}
      </div>
      {more && <button className="secondary" disabled={busy} onClick={() => manageGitHub("moreRepos")}>
        {busy ? "Loading…" : "Load more repositories"}
      </button>}
    </>}
    {error && <p role="alert" className="red">{error}</p>}
  </section>;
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
    <RepositoryPicker/>
  </div>;
}
