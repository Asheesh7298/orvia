import { useEffect, useState } from "react";
import { ArrowRight, Bookmark, Check, ChevronRight, CircleCheck, CircleDashed, CircleDot, CircleX,
  Clock3, Ellipsis, Eye, GitBranch, GitMerge, GitPullRequest, List, Columns3, LoaderCircle,
  MessageSquare, Search, SquareCheckBig } from "lucide-react";
import { Hero } from "./Hero";
import { AgentIcon, Avatar, ProjectIcon, ProjectLabel } from "./Icons";
import { isActive, stages, type Work, type Stage, type Project } from "./data";
import { itemUrl, pageUrl, useSession, type Page } from "./store";
import "./work.css";

const states = {
  "Running": [LoaderCircle, "orange"],
  "Queued": [Clock3, "muted"],
  "In review": [Eye, "purple"],
  "Done": [CircleCheck, "green"],
  "Want to work": [CircleDashed, "blue"],
} as const;
export function Status({ stage }: { stage: Stage }) {
  const [Icon, color] = states[stage];
  return <span className={`status ${color}`}><Icon size={14} className={stage === "Running" ? "spin" : ""}/>{stage}</span>;
}

export function Move({ item }: { item: Work }) {
  const edit = useSession(s => s.edit);
  return <label className="move icon-btn" title="Move task">
    <Ellipsis size={18}/>
    <select aria-label={`Move ${item.title}`} value={item.stage}
      onChange={e => edit(item.id, { stage: e.target.value as Stage })}>
      {stages.map(s => <option key={s}>{s}</option>)}
    </select>
  </label>;
}

function Card({ item }: { item: Work }) {
  return <article className="task-card">
    <div className="flex items-center justify-between gap-2">
      <ProjectLabel id={item.project} />
      <Move item={item} />
    </div>
    <a className="card-link" href={itemUrl(item)}>{item.title}</a>
    <span className="branch"><GitBranch size={14}/><span className="truncate">{item.branch}</span></span>
    <div className="card-foot">
      <Status stage={item.stage} />
      {item.agent ? <span className="agent"><AgentIcon name={item.agent} />{item.agent}</span>
        : <span className="muted">#{item.pr?.number ?? item.issue}</span>}
    </div>
  </article>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function CheckState({ checks }: { checks: NonNullable<Work["pr"]>["checks"] }) {
  const Icon = checks === "Passed" ? CircleCheck : checks === "Failed" ? CircleX : Clock3;
  return <span className="checks"><Icon size={16} className={checks === "Passed" ? "green" : checks === "Failed" ? "red" : "yellow"}/>
    <span>{checks === "Passed" ? "Checks passed" : checks === "Failed" ? "Checks failed" : "Pending"}</span></span>;
}

export function Save({ item }: { item: Work }) {
  const edit = useSession(s => s.edit);
  return <button title={item.saved ? "Remove bookmark" : "Bookmark"} className="icon-btn"
    aria-label={`Bookmark ${item.title}`} aria-pressed={!!item.saved} onClick={() => edit(item.id, { saved: !item.saved })}>
    <Bookmark size={17} fill={item.saved ? "currentColor" : "none"}/>
  </button>;
}

function Row({ item, compact }: { item: Work; compact: boolean }) {
  const { pr } = item;
  const Icon = pr ? pr.review === "Merged" ? GitMerge : GitPullRequest : item.issue ? CircleDot : SquareCheckBig;
  return <div className="work-row">
    <Icon size={19} className={pr?.review === "Merged" ? "purple" : pr ? "green" : "muted"}/>
    <div className="min-w-0">
      <a className="row-link" href={itemUrl(item)}>{item.title}</a>
      <div className="subline">
        <ProjectLabel id={item.project} />
        {pr || item.issue ? <span>#{pr?.number ?? item.issue}</span> : <span className="truncate">{item.branch}</span>}
      </div>
    </div>
    {pr ? <>
      <span className="review">
        {pr.review === "Changes requested" ? <MessageSquare size={15} className="orange"/> :
          pr.review === "Approved" ? <Check size={16} className="green"/> :
            pr.review === "Merged" ? <GitMerge size={15} className="purple"/> : <Eye size={16} className="purple"/>}
        {pr.review}
      </span>
      <CheckState checks={pr.checks} />
      <Avatar name={pr.author}/>
      <span className="row-time">{pr.time}</span>
    </> : <>
      <Status stage={item.stage} />
      <span className="agent">{item.agent && <><AgentIcon name={item.agent} />{item.agent}</>}</span>
    </>}
    {compact ? <ChevronRight size={16} className="row-arrow" /> : <Save item={item}/>}
  </div>;
}

function Rows({ items, compact = false }: { items: Work[]; compact?: boolean }) {
  return <div className="rows">
    {items.map(item => <Row item={item} key={item.id} compact={compact}/>)}
  </div>;
}

function Heading({ title, page, count }: { title: string; page: Page; count: number }) {
  return <div className="section-heading">
    <h2>{title} <span className="count">{count}</span></h2>
    <a href={pageUrl(page)}>View all <ArrowRight size={15}/></a>
  </div>;
}

export function Overview() {
  const { work, name } = useSession();
  const active = work.filter(isActive);
  const pulls = work.filter(w => w.pr && w.pr.review !== "Merged");
  const reviews = pulls.filter(w => w.pr?.review === "Review requested");
  return <>
    <Hero name={name.split(" ")[0]!} active={active.length} reviews={reviews.length}/>
    <Heading title="Active tasks" page="My tasks" count={active.length}/>
    {active.length ? <div className="task-grid">
      {active.slice(0, 3).map(w => <Card key={w.id} item={w}/>)}
    </div> : <Empty>No active tasks. Start one with New task.</Empty>}
    <Heading title="Pull requests" page="Pull requests" count={pulls.length}/>
    {pulls.length ? <Rows items={pulls.slice(0, 4)} compact/> : <Empty>All pull requests are closed.</Empty>}
  </>;
}

function Board({ items }: { items: Work[] }) {
  return <div className="board">{stages.filter(s => s !== "Queued").map(s => {
    const column = items.filter(w => w.stage === s || (s === "Running" && w.stage === "Queued"));
    return <div key={s}>
      <div className="flex items-center gap-2 mb-4">{s === "Running" ? <span className="status orange">In progress</span> : <Status stage={s}/>}<span className="count">{column.length}</span></div>
      {column.map(w => <Card key={w.id} item={w}/>)}
      {!column.length && <Empty>Nothing here</Empty>}
    </div>;
  })}</div>;
}

export function WorkList({ project, page }: { project?: Project; page: Page }) {
  const { projects, work } = useSession();
  // Keep each navigation entry independent so Back restores the original board.
  const saved = history.state?.workList;
  const [search, setSearch] = useState<string>(saved?.search ?? "");
  const [view, setView] = useState<string>(saved?.view ?? "List");
  const [filter, setFilter] = useState<string>(saved?.filter ?? "All");
  const [scope, setScope] = useState<string>(saved?.scope ?? "");
  useEffect(() => {
    history.replaceState({ workList: { search, view, filter, scope } }, "");
  }, [search, view, filter, scope]);
  const pulls = page === "Pull requests";
  const filters = project ? ["All", "Tasks", "Pull requests", "Issues", "Saved"] :
    pulls ? ["All", "Review requested", "Changes requested", "Approved", "Merged", "Saved"] :
      ["All", ...stages, "Saved"];
  const items = work.filter(w => {
    if (project ? w.project !== project.id : pulls ? !w.pr : w.pr || w.issue) return false;
    if (scope && w.project !== scope) return false;
    const text = [w.title, w.branch, w.pr?.author, w.pr?.number, w.issue].join(" ");
    if (!text.toLowerCase().includes(search.trim().toLowerCase())) return false;
    if (filter === "Saved") return w.saved;
    if (filter === "Tasks") return !w.pr && !w.issue;
    if (filter === "Issues") return w.issue;
    if (filter === "Pull requests") return w.pr;
    return filter === "All" || filter === w.stage || filter === w.pr?.review;
  });
  return <>
    <h1 className="flex items-center gap-3">{project && <ProjectIcon id={project.id} size={28}/>}{project?.name ?? page}</h1>
    {project?.folder && <p className="muted mt-2 font-mono text-sm break-all">{project.folder}</p>}
    <div className="tools">
      <label className="filter-input"><Search size={16}/><input aria-label="Filter work" placeholder="Filter by title, branch, or number" type="search" value={search} onChange={e => setSearch(e.target.value)}/></label>
      {!project && <select aria-label="Project" value={scope} onChange={e => setScope(e.target.value)}>
        <option value="">All projects</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>}
      <div className="switch">
        <button aria-label="List view" aria-pressed={view === "List"} onClick={() => setView("List")}><List size={17}/></button>
        <button aria-label="Board view" aria-pressed={view === "Board"} onClick={() => setView("Board")}><Columns3 size={17}/></button>
      </div>
    </div>
    <div className="tabs">{filters.map(f => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</button>)}</div>
    {!items.length ? <Empty>No matches. Try another filter or add a task.</Empty> :
      view === "List" ? <Rows items={items}/> : <Board items={items}/>}
  </>;
}
