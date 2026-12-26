import { useEffect, useState } from "react";
import { ArrowRight, Check, CheckCheck, Circle, GitPullRequest, MessageSquare, Moon, RefreshCw, Sun } from "lucide-react";
import type { Profile, ProviderReport } from "../bridge";
import { agents, isActive, needsAttention, type Agent } from "./data";
import { AgentIcon, Avatar, ProjectLabel } from "./Icons";
import { itemUrl, useOverlay, useSession } from "./store";
import { Empty } from "./WorkList";
import "./pages.css";

export function InboxPage() {
  const { work, read, update } = useSession();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const notifications = work.filter(needsAttention);
  const unread = notifications.filter(w => !read.includes(w.id));
  const items = unreadOnly ? unread : notifications;
  return <>
    <div className="page-head">
      <h1>Inbox</h1>
      <button className="secondary" disabled={!unread.length}
        onClick={() => update({ read: notifications.map(w => w.id) })}><CheckCheck size={17}/>Mark all read</button>
    </div>
    <div className="tabs">
      <button aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>All</button>
      <button aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>Unread ({unread.length})</button>
    </div>
    {items.length ? <div className="rows">{items.map(item => {
      const { id, pr } = item;
      const seen = read.includes(id);
      const next = { read: [...read, id] };
      const Icon = pr?.review === "Changes requested" ? MessageSquare : GitPullRequest;
      return <div key={id} className="notification">
        <Icon size={18} className={seen ? "muted" : "orange"}/>
        <a href={itemUrl(item)} onClick={() => !seen && update(next)}>
          <span className="block muted text-sm">{pr?.review} · {pr?.time}</span>
          <strong>{item.title}</strong>
        </a>
        <ProjectLabel id={item.project}/>
        <button className="icon-btn" aria-label={seen ? "Mark unread" : "Mark read"} title={seen ? "Mark unread" : "Mark read"}
          onClick={() => update(seen ? { read: read.filter(key => key !== id) } : next)}>
          <Circle size={11} className={seen ? "muted" : "orange"} fill={seen ? "none" : "currentColor"}/>
        </button>
      </div>;
    })}</div> : <Empty>You're all caught up.</Empty>}
  </>;
}

export function Analytics() {
  const { work, projects } = useSession();
  const [project, setProject] = useState("");
  const tasks = work.filter(w => !w.issue && !w.pr && (!project || w.project === project));
  const total = tasks.reduce((n, t) => n + (t.tokens ?? 0), 0);
  const unreported = tasks.filter(t => t.tokens == null).length;
  return <>
    <div className="page-head">
      <h1>Analytics</h1>
      <select className="secondary" aria-label="Filter analytics by project" value={project} onChange={e => setProject(e.target.value)}>
        <option value="">All projects</option>
        {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </div>
    <div className="task-grid">
      {[
        ["Total tasks", tasks.length],
        ["Active tasks", tasks.filter(isActive).length],
        ["Reported tokens", total ? total.toLocaleString() : "Unknown"],
      ].map(([key, value]) => <div key={key} className="info-box">
        <span className="muted">{key}</span><div className="metric">{value}</div>
      </div>)}
    </div>
    <section className="info-box mt-6">
      <h2>Token usage by agent</h2>
      {agents.map((agent, i) => {
        const group = tasks.filter(t => t.agent === agent && t.tokens != null);
        const sum = group.reduce((n, t) => n + t.tokens!, 0);
        return <div key={agent} className="bars">
          <span className="flex items-center gap-2"><AgentIcon name={agent}/>{agent}</span>
          <div><span className={["orange", "purple", "blue"][i]} style={{ width: total ? sum / total * 100 + "%" : 0 }}/></div>
          <span>{group.length ? sum.toLocaleString() : "—"}</span>
        </div>;
      })}
      <p className="muted text-sm">Sample data · {unreported} of {tasks.length} tasks have no token report. Spend is unknown.</p>
    </section>
  </>;
}

const providerIds = { Codex: "codex", Claude: "claude", Gemini: "gemini" } as const satisfies Record<Agent, keyof ProviderReport>;

export function AgentsPage() {
  const { defaultAgent, work, update } = useSession();
  const show = useOverlay(s => s.show);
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
  useEffect(() => { void refresh(); }, []);

  return <>
    <div className="page-head">
      <h1>Agents</h1>
      {window.orvia && <button className="secondary" disabled={checking} onClick={refresh}>
        <RefreshCw size={15} className={checking ? "animate-spin" : ""}/>
        {checking ? "Checking access…" : "Refresh access"}
      </button>}
    </div>
    {failed && <p className="red mb-5" role="alert">Couldn’t check CLI access. Use Refresh access to retry.</p>}
    <div className="task-grid">
      {agents.map(agent => {
        const items = work.filter(w => w.agent === agent);
        const access = report?.[providerIds[agent]];
        return <section key={agent} className="info-box flex flex-col gap-5">
          <h2 className="flex items-center gap-3"><AgentIcon name={agent} size={24}/>{agent}</h2>
          {window.orvia && <div role="status" className="grow">
            <p className="muted text-sm mb-1">Local CLI access</p>
            {access ? <p className={access.eligible ? "green" : "yellow"}>{access.reason}</p>
              : <p className="muted">{failed ? "Unknown" : "Checking…"}</p>}
          </div>}
          <p className="muted">{items.filter(isActive).length} active · {items.length} demo tasks</p>
          <button className="secondary self-start" aria-pressed={defaultAgent === agent} onClick={() => update({defaultAgent: agent})}>
            {agent === defaultAgent ? <><Check size={15}/>Default agent</> : "Set as default"}
          </button>
        </section>;
      })}
    </div>
    <div className="info-box mt-6 flex items-center justify-between gap-5 flex-wrap">
      <div><h2>Preview a session</h2><p className="muted mt-2">New demo tasks use your default agent and run with sample data.</p></div>
      <button className="secondary" onClick={() => show("New task")}>Try {defaultAgent}<ArrowRight size={16}/></button>
    </div>
  </>;
}

export function SettingsPage({ profile }: { profile: Profile | null }) {
  const { name, theme, update } = useSession();
  const { show } = useOverlay();
  const [value, setValue] = useState(name);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");
  async function signOut() {
    setSigningOut(true);
    try {
      const result = await window.orvia!.account({ action: "signOut" });
      setError(result.error ?? "");
    } catch {
      setError("Couldn’t sign out. Try again.");
    } finally {
      setSigningOut(false);
    }
  }
  return <>
    <div className="page-head"><h1>Settings</h1></div>
    <div className="preferences rows">
      {profile && <div>
        <div className="mr-auto">Orvia account<p className="muted mt-1 break-all">{profile.email}</p></div>
        <button className="secondary" disabled={signingOut} onClick={signOut}>Sign out</button>
        {error && <p className="red" role="alert">{error}</p>}
      </div>}
      <form onSubmit={e => {
        e.preventDefault();
        if (value.trim()) update({ name: value.trim() });
      }}>
        <Avatar name={name} size={40}/>
        <label className="mr-auto min-w-0">Display name
          <input className="field" required maxLength={28} value={value} onChange={e => setValue(e.target.value)}/>
        </label>
        <button className="secondary" disabled={!value.trim() || name === value.trim()}>Save</button>
      </form>
      <div>
        <div className="mr-auto">Appearance</div>
        <button className="secondary" aria-pressed={theme === "dark"} onClick={() => update({theme: "dark"})}><Moon size={16}/>Dark</button>
        <button className="secondary" aria-pressed={theme === "light"} onClick={() => update({theme: "light"})}><Sun size={16}/>Light</button>
      </div>
      <div>
        <div className="mr-auto">Keyboard shortcuts</div><button className="secondary" onClick={() => show("Keyboard shortcuts")}>View shortcuts</button>
      </div>
      <div>
        <div className="mr-auto">Demo workspace
          <p className="muted mt-1 text-sm">Changes last until you reset the demo or close this workspace.</p>
        </div>
        <button className="secondary" onClick={() => show("Reset workspace")}>Reset workspace</button>
      </div>
    </div>
  </>;
}
