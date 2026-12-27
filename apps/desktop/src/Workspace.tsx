import { useEffect, useRef, useState } from "react";
import { ArrowUp, Check, ChevronLeft, CircleCheck, CircleX, Clock3, FileCode, Files, GitBranch,
  Play, Square, Terminal, X } from "lucide-react";
import { agents, type Work, type Stage } from "./data";
import { AgentIcon, Avatar, ProjectLabel } from "./Icons";
import { changes, checkResult, reply } from "./samples";
import { projectUrl, useSession } from "./store";
import { CheckState, Move, Save, Status } from "./WorkList";
import "./workspace.css";

function Conversation({ item }: { item: Work }) {
  const { edit, name } = useSession();
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (end.current) end.current.scrollTop = end.current.scrollHeight;
  }, [item.messages]);
  const agent = item.agent ?? agents[0];
  return <section className="pane chat">
    <div className="pane-head"><AgentIcon name={agent} size={19}/>{agent} <span className="ml-auto muted text-sm">Demo session</span></div>
    <div className="chat-log" ref={end} aria-live="polite">
      <div className="byline"><Avatar name={item.pr?.author ?? name} size={22}/>{item.pr?.author ?? name}</div>
      <p>{item.description || item.title}</p>
      <div className="byline"><AgentIcon name={agent}/>{agent}</div>
      <p>{item.stage === "Running" ? "Preparing the sample patch for review." :
        item.stage === "Queued" || item.stage === "Want to work" ? "Ready for a preview. You can explore the sample files before starting." :
          "The sample patch is ready to review. Compare the files and inspect the checks before deciding."}</p>
      <div className="progress-list">
        <span><CircleCheck size={15} className="green"/>Branch selected</span>
        <span><CircleCheck size={15} className="green"/>{changes(item).length} sample {changes(item).length === 1 ? "file" : "files"}</span>
        <CheckState checks={checkResult(item)}/>
      </div>
      {item.messages?.map(({ text, answer }, i) => <div key={i}>
        <div className="byline"><Avatar name={name} size={22}/>You</div><p>{text}</p>
        <div className="byline"><AgentIcon name={agent}/>{agent}</div><p>{answer}</p>
      </div>)}
    </div>
    <form className="composer" onSubmit={e => {
      e.preventDefault();
      if (!text.trim()) return;
      edit(item.id, { messages: [...item.messages ?? [], { text: text.trim(), answer: reply(item, text) }] });
      setText("");
    }}>
      <input aria-label="Demo message" maxLength={512} value={text} placeholder="Ask about files or checks…"
        onChange={e => setText(e.target.value)} />
      <button className="primary" aria-label="Send message" disabled={!text.trim()}><ArrowUp size={18}/></button>
    </form>
  </section>;
}

function Review({ item, projectName }: { item: Work; projectName: string }) {
  const [tab, setTab] = useState("Changes");
  const [selected, setSelected] = useState(0);
  const { edit } = useSession();
  const files = changes(item);
  const [path, before, after] = files[selected]!;
  const result = checkResult(item);
  return <section className="pane review-pane">
    <div className="tabs pane-head">
      {(["Changes", "Checks", "Terminal"] as const).map((label, i) => {
        const Icon = [Files, CircleCheck, Terminal][i]!;
        return <button key={label} aria-pressed={tab === label} onClick={() => setTab(label)}>
          <Icon size={16}/>{label}</button>;
      })}
    </div>
    {tab === "Changes" && <>
      <div className="file-list">{files.map(([name, old], i) =>
        <button key={name} aria-pressed={selected === i} onClick={() => setSelected(i)}>
          <FileCode size={16}/>{name}<span className={`ml-auto ${old ? "yellow" : "green"}`}>{old ? "M" : "A"}</span>
        </button>)}</div>
      <div className="patch" aria-label={`Diff for ${path}`}>
        <pre>@@ -1,{before ? 1 : 0} +1,{after.split("\n").length} @@</pre>
        {before && <pre className="minus">- {before}</pre>}
        {after.split("\n").map((line, i) => <pre key={i} className="added">+ {line}</pre>)}
      </div>
      <div className="review-actions" role="group" aria-label="Patch review" aria-describedby="review-target">
        <div id="review-target" className="review-target">
          <strong>{projectName}</strong>
          <code><GitBranch size={14} aria-hidden="true"/>{item.branch}</code>
        </div>
        {item.decision ? <><span>{item.decision} in preview</span>
          <button className="secondary" onClick={() => edit(item.id, { decision: undefined })}>Undo</button></> : <>
          <span className="muted">Sample patch</span>
          <button className="secondary ml-auto" aria-describedby="review-target" onClick={() => edit(item.id, { decision: "Rejected" })}><X size={15}/>Reject</button>
          <button className="primary" aria-describedby="review-target" onClick={() => edit(item.id, { decision: "Accepted" })}><Check size={15}/>Accept</button>
        </>}
      </div>
    </>}
    {tab === "Checks" && <div className="check-list">{["Type check", "Unit tests", "Build"].map((label, i) => {
      const status = result === "Failed" ? (i === 0 ? "Passed" : i === 1 ? "Failed" : "Skipped") : result;
      const Icon = status === "Passed" ? CircleCheck : status === "Failed" ? CircleX : Clock3;
      return <div key={label}>
        <span className="flex items-center gap-3"><Icon className={status === "Passed" ? "green" : status === "Failed" ? "red" : "muted"} size={17}/>{label}
          <span className="ml-auto muted">{status}</span></span>
        {status === "Failed" && <p className="red mt-3">Compact button expected 14px. Received 18px.</p>}
      </div>;
    })}</div>}
    {tab === "Terminal" && <pre className="terminal-log">
      <span className="muted"># Read-only demo output</span>{"\n\n"}$ git branch --show-current{"\n"}{item.branch}{"\n\n"}
      $ git diff --name-only{"\n"}{files.map(([path]) => path).join("\n")}{"\n\n"}
      $ pnpm test{"\n"}<span className={result === "Failed" ? "red" : "green"}>{result}</span>
    </pre>}
  </section>;
}

export function Workspace({ item }: { item: Work }) {
  const { projects, edit } = useSession();
  const [split, setSplit] = useState(40);
  const project = projects.find(p => p.id === item.project)!;
  const move = (stage: Stage) => edit(item.id, { stage });
  const running = item.stage === "Running";
  const ready = item.stage === "In review" || item.stage === "Done";
  const resize = (value: number) => setSplit(Math.max(30, Math.min(60, Math.round(value))));
  return <>
    <a className="inline-flex items-center gap-2 muted mb-4" href={projectUrl(project)}>
      <ChevronLeft size={16}/><ProjectLabel id={item.project}/>{item.pr && ` / #${item.pr.number}`}{item.issue && ` / Issue #${item.issue}`}
    </a>
    <div className="flex items-center gap-3 flex-wrap">
      <h1 className="mr-auto">{item.title}</h1>
      <Save item={item}/>
      {running ? <>
        <button className="secondary" onClick={() => move("Queued")}><Square size={14}/>Stop</button>
        <button className="primary" onClick={() => move("In review")}>Finish preview</button>
      </> : ready ? <button className="secondary" onClick={() => move(item.stage === "Done" ? "In review" : "Done")}>
        <Check size={15}/>{item.stage === "Done" ? "Reopen task" : "Mark done"}</button> :
        <button className="primary" onClick={() => move("Running")}><Play size={14}/>Start preview</button>}
    </div>
    <div className="flex flex-wrap items-center gap-4 my-5">
      <Status stage={item.stage}/><Move item={item}/>
      <span className="branch mb-0! min-w-0"><GitBranch size={15}/><span className="truncate">{item.branch}</span></span>
      {item.pr && <span className="muted">{item.pr.review}</span>}
      {item.tokens && <span className="muted text-sm ml-auto">{item.tokens.toLocaleString()} tokens</span>}
    </div>
    <div className="panels" style={{ gridTemplateColumns: `minmax(0, ${split}fr) 18px minmax(0, ${100 - split}fr)` }}>
      <Conversation item={item}/>
      <div className="resize" role="separator" aria-label="Conversation width" aria-orientation="vertical"
        aria-valuemin={30} aria-valuemax={60} aria-valuenow={split} tabIndex={0}
        onKeyDown={e => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            resize(split + (e.key === "ArrowLeft" ? -2 : 2));
          }
        }}
        onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const bounds = e.currentTarget.parentElement!.getBoundingClientRect();
          resize(100 * (e.clientX - bounds.left) / bounds.width);
        }}/>
      <Review item={item} projectName={project.name}/>
    </div>
  </>;
}
