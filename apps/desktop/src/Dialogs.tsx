import { ResetWorkspace, SearchPanel, Shortcuts } from "./Commands";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, X } from "lucide-react";
import { agents, type Agent, type Work } from "./data";
import { AgentIcon } from "./Icons";
import { itemUrl, projectUrl, useOverlay, useSession } from "./store";
import "./dialogs.css";

function NewProject() {
  const { projects, update } = useSession();
  const [value, setValue] = useState("");
  const [color, setColor] = useState("green");
  const name = value.trim();
  const duplicate = projects.some(p => p.name.toLowerCase() === name.toLowerCase());
  return <form onSubmit={e => {
    e.preventDefault();
    if (!name || duplicate) return;
    const project = { id: "project-" + projects.length, name, color };
    update({ projects: [...projects, project] });
    location.hash = projectUrl(project);
  }}>
    <label>Project name<input required maxLength={32} value={value} placeholder="My project" onChange={e => setValue(e.target.value)}/></label>
    {duplicate && <p className="red" role="alert">This project already exists.</p>}
    <div className="flex gap-3">
      {["green", "purple", "blue", "red", "yellow"].map(tone =>
        <button key={tone} type="button" className={`swatch ${tone}`} aria-label={tone} aria-pressed={tone === color} onClick={() => setColor(tone)}>
          {color === tone && <Check size={16} color="#111"/>}
        </button>)}
    </div>
    <div className="dialog-foot"><small>Demo project in this tab only</small>
      <button className="primary" disabled={!name || duplicate}>Create project</button>
    </div>
  </form>;
}

function NewTask({ project }: { project: string }) {
  const { projects, work, update, defaultAgent } = useSession();
  const [id, setId] = useState(project);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [agent, setAgent] = useState<Agent>(defaultAgent);
  return <form onSubmit={e => {
    e.preventDefault();
    if (!title.trim()) return;
    const branch = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-|-$/g, "");
    const task: Work = {
      id: "task-" + work.length, title: title.trim(), description: description.trim(), stage: "Queued",
      branch: "task/" + (branch || work.length), project: id, agent,
    };
    update({ work: [task, ...work] });
    location.hash = itemUrl(task);
  }}>
    <label>Task title<input maxLength={96} required placeholder="What do you want to build?" value={title} onChange={e => setTitle(e.target.value)}/></label>
    <label>Instructions <span className="muted">(optional)</span>
      <textarea rows={3} maxLength={2048} placeholder="Describe the expected behavior…" value={description}
        onChange={e => setDescription(e.target.value)}/>
    </label>
    <label>Project<select value={id} onChange={e => setId(e.target.value)}>
      {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select></label>
    <fieldset><legend>Agent</legend><div className="flex gap-2 flex-wrap mt-2">{agents.map(a =>
      <button key={a} type="button" className="secondary" onClick={() => setAgent(a)} aria-pressed={a === agent}>
        <AgentIcon name={a}/>{a}
      </button>)}</div></fieldset>
    <div className="dialog-foot"><small>Demo only. No agent will run.</small>
      <button className="primary" disabled={!title.trim()}>Create task <ArrowRight size={16}/></button>
    </div>
  </form>;
}

export function Dialogs({ project }: { project: string }) {
  const { dialog, show } = useOverlay();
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
      {dialog === "Reset workspace" && <ResetWorkspace/>}
      {dialog === "New project" && <NewProject/>}
      {dialog === "New task" && <NewTask project={project}/>}
    </div>
  </dialog>;
}
