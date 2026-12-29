import { ResetWorkspace, SearchPanel, Shortcuts } from "./Commands";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Shuffle, Check, FolderOpen, X } from "lucide-react";
import type { IssueDraft } from "../github";
import { TaskSetup } from "./TaskSetup";
import type { Folder, RecentRepository } from "../bridge";
import { agents, type Agent, type Work } from "./data";
import { providerIds } from "./Connections";
import { AgentIcon } from "./Icons";
import { itemUrl, projectUrl, useOverlay, useSession } from "./store";
import "./dialogs.css";

function NewProject() {
  const { projects, update } = useSession();
  const [value, setValue] = useState("");
  const [color, setColor] = useState("green");
  const [folder, setFolder] = useState<Folder | null>(null);
  const [picking, setPicking] = useState(false);
  const [failed, setFailed] = useState(false);
  const name = value.trim();
  const duplicate = projects.some(p => p.name.toLowerCase() === name.toLowerCase());
  const existing = folder && projects.find(p => p.folder === folder.path);
  const canCreate = name && !duplicate && !existing && !picking;

  async function chooseFolder() {
    if (!window.orvia || picking) return;
    setPicking(true);
    setFailed(false);
    try {
      const selected = await window.orvia.chooseFolder();
      if (!selected) return;
      if (!name || value === folder?.name.slice(0, 32)) setValue(selected.name.slice(0, 32));
      setFolder(selected);
    } catch {
      setFailed(true);
    } finally {
      setPicking(false);
    }
  }

  return <form onSubmit={e => {
    e.preventDefault();
    if (!canCreate) return;
    const project = { id: "project-" + projects.length, name, color, ...(folder && { folder: folder.path }) };
    update({ projects: [...projects, project] });
    location.hash = projectUrl(project);
  }}>
    {window.orvia && <div className="min-w-0">
      <div className="flex items-center gap-2">
        <button className="secondary" type="button" onClick={chooseFolder} disabled={picking}>
          <FolderOpen size={16}/>{folder ? "Change folder" : "Choose folder"}
        </button>
        {folder && <button type="button" className="icon-btn" aria-label="Remove folder"
          onClick={() => { setFolder(null); setFailed(false); }}><X size={16}/></button>}
      </div>
      {folder && <p className="muted mt-2 break-all font-mono text-sm">{folder.path}</p>}
      {failed && <p role="alert" className="red mt-2">Couldn’t open the folder picker. Try again.</p>}
      {existing && <p role="alert" className="red mt-2">This folder belongs to {existing.name}.</p>}
    </div>}
    <label>Project name<input required maxLength={32} value={value} placeholder="My project" onChange={e => setValue(e.target.value)}/></label>
    {duplicate && !existing && <p className="red" role="alert">Choose a different project name.</p>}
    <div className="flex gap-3">
      {["green", "purple", "blue", "red", "yellow"].map(tone =>
        <button key={tone} type="button" className={`swatch ${tone}`} aria-label={tone} aria-pressed={tone === color} onClick={() => setColor(tone)}>
          {color === tone && <Check size={16} color="#111"/>}
        </button>)}
    </div>
    <div className="dialog-foot"><small>{folder ? "Demo only. Files stay untouched." : "Demo project for this session"}</small>
      <button className="primary" disabled={!canCreate}>Create project</button>
    </div>
  </form>;
}

function NewTask({ project, issue }: { project: string; issue: IssueDraft | null }) {
  const { projects, work, update, defaultAgent } = useSession();
  const [id, setId] = useState(project);
  const [title, setTitle] = useState(issue?.title.trim().slice(0, 96) ?? "");
  const [description, setDescription] = useState(issue?.body.trim().slice(0, 2048) ?? "");
  const [agent, setAgent] = useState<Agent>(defaultAgent);
  const [automatic, setAutomatic] = useState(false);
  const [live, setLive] = useState(issue !== null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [recent, setRecent] = useState<RecentRepository[]>([]);
  const [recentId, setRecentId] = useState("");
  const [recentError, setRecentError] = useState(false);
  const provider = automatic ? "auto" : providerIds[agent];

  useEffect(() => {
    if (!live || !window.orvia || busy) return;
    let active = true;
    window.orvia.recentRepositories().then(items => {
      if (!active) return;
      setRecent(items);
      setRecentId(id => items.some(item => item.id === id) ? id : "");
      setRecentError(false);
    }, () => {
      if (!active) return;
      setRecent([]);
      setRecentId("");
      setRecentError(true);
    });
    return () => { active = false; };
  }, [live, busy]);

  return <form onSubmit={async e => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    if (live && window.orvia) {
      setBusy(true);
      setResult("");
      try {
        const task = [title.trim(), description.trim()].filter(Boolean).join("\n\n");
        setResult(await window.orvia.launchTask({
          task, provider, ...(recentId ? { recentRunId: recentId } : {}),
          ...(issue ? { issue: { repository: issue.repository, number: issue.number } } : {}),
        }));
      } catch (error) {
        setResult(error instanceof Error ? error.message : "Could not launch this task.");
      } finally {
        setBusy(false);
      }
      return;
    }
    const branch = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-|-$/g, "");
    const task: Work = {
      id: "task-" + work.length, title: title.trim(), description: description.trim(), stage: "Queued",
      branch: "task/" + (branch || work.length), project: id, agent,
    };
    update({ work: [task, ...work] });
    location.hash = itemUrl(task);
  }}>
    {issue && <p className="muted text-sm break-all">GitHub issue · {issue.repository} #{issue.number}
      {issue.body.trim().length > 2048 && <small className="block">Showing the first 2,048 characters. Review and edit before launch.</small>}
    </p>}
    {window.orvia && !issue && <label>Task mode<select disabled={busy} value={live ? "live" : "sample"}
      onChange={e => { setLive(e.target.value === "live"); setAutomatic(false); setResult(""); }}>
      <option value="sample">Sample preview</option><option value="live">Run on repository</option>
    </select></label>}
    <label>Task title<input disabled={busy} maxLength={96} required placeholder="What do you want to build?" value={title} onChange={e => setTitle(e.target.value)}/></label>
    <label>Instructions <span className="muted">(optional)</span>
      <textarea disabled={busy} rows={3} maxLength={2048} placeholder="Describe the expected behavior…" value={description}
        onChange={e => setDescription(e.target.value)}/>
    </label>
    {!live && <label>Project<select value={id} onChange={e => setId(e.target.value)}>
      {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select></label>}
    <fieldset disabled={busy}><legend>Agent</legend><div className="flex gap-2 flex-wrap mt-2">
      {live && <button type="button" className="secondary" aria-pressed={automatic} onClick={() => setAutomatic(true)}>
        <Shuffle size={16}/>Auto
      </button>}
      {agents.map(a =>
        <button key={a} type="button" className="secondary" onClick={() => { setAutomatic(false); setAgent(a); }} aria-pressed={!automatic && a === agent}>
          <AgentIcon name={a}/>{a}
        </button>)}</div></fieldset>
    {live && automatic && <small>Orvia uses your local routing settings to pick one available agent. Review the choice before launch.</small>}
    {live && <>
      <TaskSetup key={provider} provider={provider} disabled={busy}/>
      {recent.length > 0 && <label>Recent repository
        <select disabled={busy} value={recentId} onChange={e => setRecentId(e.target.value)}>
          <option value="">Browse for a folder</option>
          {recent.map(repo => <option value={repo.id} key={repo.id}>{repo.path}</option>)}
        </select>
      </label>}
      {recentError && <small className="muted">Couldn’t load recent repositories. You can still choose a folder.</small>}
    </>}
    {live && busy && <button type="button" className="secondary" onClick={() => {
      useOverlay.getState().show(null);
      location.hash = "#/runs";
    }}>View runs</button>}
    {result && <pre role="status" className="max-h-48 overflow-auto whitespace-pre-wrap break-all text-sm">{result}</pre>}
    <div className="dialog-foot"><small>{live ? "Choose a trusted repository and review the CLI plan before launch." : "Demo only. No agent will run."}</small>
      <button className="primary" disabled={!title.trim() || busy}>{live ? (busy ? "Working…" : recentId ? "Review task plan" : "Choose repository") : "Create task"} <ArrowRight size={16}/></button>
    </div>
  </form>;
}

export function Dialogs({ project, name }: { project: string; name: string | undefined }) {
  const { dialog, issueDraft, show } = useOverlay();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog) return;
    const modal = ref.current!;
    modal.showModal();
    modal.querySelector("input")?.focus();
    return () => modal.close();
  }, [dialog]);
  if (!dialog) return null;
  return <dialog ref={ref} aria-labelledby="dialog-label" onCancel={() => show(null)}
    onClick={e => { if (e.target === ref.current) show(null); }}>
    <div className="modal-body">
      <div className="flex items-center justify-between">
        <h2 id="dialog-label">{dialog}</h2>
        <button className="icon-btn" aria-label="Close dialog" onClick={() => show(null)}><X size={18}/></button>
      </div>
      {dialog === "Search" && <SearchPanel/>}
      {dialog === "Keyboard shortcuts" && <Shortcuts/>}
      {dialog === "Reset workspace" && <ResetWorkspace name={name}/>}
      {dialog === "New project" && <NewProject/>}
      {dialog === "New task" && <NewTask project={project} issue={issueDraft}/>}
    </div>
  </dialog>;
}
