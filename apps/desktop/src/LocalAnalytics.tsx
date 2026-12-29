import { TokenBars } from "./TokenBars";
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { DesktopBridge } from "../bridge";
import { providerIds } from "./Connections";
import { agents } from "./data";
import { AgentIcon } from "./Icons";

type Groups = Awaited<ReturnType<DesktopBridge["usage"]>>;

function metric(value: number | null, missing: number, unit = "") {
  if (value === null) return <span className="muted">Unknown</span>;
  return <>{value.toLocaleString()}{unit}
    {missing > 0 && <small className="block muted">{missing} missing</small>}
  </>;
}

function reported(groups: Groups) {
  if (groups.every(g => g.inputs === null && g.outputs === null)) return null;
  return groups.reduce((sum, g) => sum + (g.inputs ?? 0) + (g.outputs ?? 0), 0);
}

function Breakdown({ groups }: { groups: Groups }) {
  const total = reported(groups);
  const runs = groups.reduce((sum, g) => sum + g.runs, 0);
  const verified = groups.reduce((sum, g) => sum + g.passed, 0);
  const attempts = groups.reduce((sum, g) => sum + g.attempts, 0);
  const repairs = groups.reduce((sum, g) => sum + g.repairs, 0);
  return <>
    <div className="task-grid">
      <div className="info-box"><span className="muted">Verified runs</span>
        <div className="metric">{verified} <span className="muted">/ {runs}</span></div>
        <progress aria-label="Verified runs" className="w-full h-2 accent-[var(--green)]" value={verified} max={runs}/>
      </div>
      <div className="info-box"><span className="muted">Agent attempts</span>
        <div className="metric">{attempts}</div>
        <small className="muted">Includes {repairs} {repairs === 1 ? "repair" : "repairs"}</small>
      </div>
      <div className="info-box"><span className="muted">Reported tokens</span>
        <div className="metric break-all">{total?.toLocaleString() ?? "Unknown"}</div>
        <small className="muted">{groups.some(g => g.missing_input || g.missing_output)
          ? "Incomplete reporting" : "Input + output"}</small>
      </div>
    </div>
    <section className="info-box mt-6">
      <h2>Reported tokens by agent</h2>
      <TokenBars total={total ?? 0} values={agents.flatMap(agent => {
        const rows = groups.filter(g => g.provider === providerIds[agent]);
        return rows.length ? [{ agent, tokens: reported(rows), partial: rows.some(g => g.missing_input || g.missing_output) }] : [];
      })}/>
      <p className="muted text-sm">* Partial total · — No token report</p>
    </section>
    <section className="info-box mt-6">
      <h2>Usage by agent and task type</h2>
      <div className="overflow-x-auto">
        <table className="usage-table">
          <thead><tr>{["Agent", "Task type", "Verified", "Attempts", "Repairs", "Input tokens", "Output tokens", "Time"]
            .map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
          <tbody>{groups.map(g => {
            const agent = agents.find(name => providerIds[name] === g.provider);
            return <tr key={g.provider + "/" + g.kind}>
              <th scope="row"><span className="flex gap-2 items-center">
                {agent && <AgentIcon name={agent}/>}{agent ?? g.provider}
              </span></th>
              <td className="capitalize">{g.kind}</td><td>{g.passed} / {g.runs}</td>
              <td>{g.attempts}</td><td>{g.repairs}</td>
              <td>{metric(g.inputs, g.missing_input)}</td><td>{metric(g.outputs, g.missing_output)}</td>
              <td>{metric(g.elapsed, g.missing_time, " ms")}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <p className="muted text-sm mt-4">Time covers agent attempts.
        Billing and remaining quota are unknown.</p>
    </section>
  </>;
}

export function LocalAnalytics() {
  const [groups, setGroups] = useState<Groups>();
  const [kind, setKind] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    let active = true;
    setStatus("loading");
    window.orvia!.usage().then(rows => {
      if (!active) return;
      setGroups(rows);
      setKind(value => rows.some(row => row.kind === value) ? value : "");
      setStatus("ready");
    }, () => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, [refresh]);

  return <>
    <div className="page-head">
      <div><h1>Analytics</h1>
        <p className="muted mt-2">All live runs for this computer’s local user. Simulations excluded.</p>
      </div>
      <div className="flex gap-2 flex-wrap">
        {!!groups?.length && <select className="secondary" aria-label="Filter by task type" value={kind}
          onChange={e => setKind(e.target.value)}>
          <option value="">All task types</option>
          {[...new Set(groups.map(g => g.kind))].sort().map(k => <option key={k} value={k}>{k}</option>)}
        </select>}
        <button className="secondary" disabled={status === "loading"} onClick={() => setRefresh(n => n + 1)}>
          <RefreshCw size={15} className={status === "loading" ? "animate-spin" : ""}/>Refresh
        </button>
      </div>
    </div>
    {status === "loading" && <p role="status">Loading usage…</p>}
    {status === "error" && <p role="alert" className="red mb-4">Couldn’t load usage. {groups && "Showing the last snapshot. "}Try Refresh.</p>}
    {groups?.length === 0 && <p className="empty">No live attempts yet. Choose New task → Run on repository to get started.</p>}
    {!!groups?.length && <Breakdown groups={groups.filter(g => !kind || g.kind === kind)}/>}
  </>;
}
