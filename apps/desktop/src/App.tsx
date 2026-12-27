import { RunsPage } from "./RunsPage";
import { AgentsPage, Analytics, InboxPage, SettingsPage } from "./Pages";
import { useShortcuts, shortcut } from "./Commands";
import { needsAttention } from "./data";
import { Dialogs } from "./Dialogs";
import { Workspace } from "./Workspace";
import { GitHubPage } from "./GitHubPage";
import { useEffect, useState, useRef } from "react";
import { Activity, Bell, Bot, ChartColumn, ChevronRight, ChevronsUpDown, GitBranch, GitPullRequest, Inbox, Keyboard,
  LayoutGrid, Menu, PanelLeft, Plus, Search, Settings2, SquareCheckBig, X } from "lucide-react";
import { Avatar, ProjectLabel } from "./Icons";
import { Overview, WorkList } from "./WorkList";
import { pageUrl, projectUrl, route, useOverlay, useSession, type Page } from "./store";
import mark from "./mark.svg";
import "./shell.css";
import type { Profile } from "../bridge";

const primary = [
  ["Overview", LayoutGrid], ["Inbox", Inbox], ["My tasks", SquareCheckBig],
  ["Pull requests", GitPullRequest], ["Analytics", ChartColumn],
  ...(window.orvia ? [["Runs", Activity], ["GitHub", GitBranch]] as const : []),
] as const;

export function App({ profile }: { profile: Profile | null }) {
  const [current, setCurrent] = useState(route);
  const { projects, work, collapsed, update, name, theme, read } = useSession();
  const { show, dialog } = useOverlay();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const wide = matchMedia("(min-width: 881px)");
    function close() { setOpen(false); }
    wide.addEventListener("change", close);
    return () => wide.removeEventListener("change", close);
  }, []);
  useEffect(() => { if (open) menu.current?.focus(); }, [open]);
  useShortcuts(() => setOpen(false));
  useEffect(() => { if (dialog) setOpen(false); }, [dialog]);
  const project = projects.find(p => p.id === current.id && current.kind === "project");
  const item = work.find(w => w.id === current.id && current.kind === "work");
  const page: Page = item ? (item.pr ? "Pull requests" : "My tasks") : current.page;
  const unread = work.filter(w => needsAttention(w) && !read.includes(w.id)).length;
  const title = project?.name ?? page;
  const missing = (current.kind === "project" && !project) || (current.kind === "work" && !item);

  useEffect(() => {
    function navigate() {
      setCurrent(route());
      setOpen(false);
      show(null);
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, [show]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.title = (item?.title ?? title) + " · Orvia";
  }, [theme, title, item]);

  return <div className={`shell ${collapsed ? "collapsed" : ""} ${open ? "menu-open" : ""}`}>
    {open && <button className="scrim" aria-label="Dismiss navigation" onClick={() => setOpen(false)}/>}
    <aside className="sidebar" aria-label="Workspace navigation" onClick={e => {
      if ((e.target as Element).closest("a")) setOpen(false);
    }}>
      <div className="brand-row">
        <a className="brand" href={pageUrl("Overview")} aria-label="Orvia home">
          <img src={mark} alt=""/><span>Orvia</span>
        </a>
        <button className="icon-btn collapse-btn" onClick={() => update({ collapsed: !collapsed })}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}><PanelLeft size={17}/></button>
        <button ref={menu} className="icon-btn mobile" aria-label="Close navigation" onClick={() => setOpen(false)}><X size={19}/></button>
      </div>
      <nav>
        {primary.map(([label, Icon]) => <a key={label} className="nav-link" href={pageUrl(label)} title={label}
          aria-current={!project && page === label ? "page" : undefined}>
          <Icon size={18}/><span>{label}</span>
          {label === "Inbox" && unread > 0 && <span className="count ml-auto">{unread}</span>}
        </a>)}
      </nav>
      <div className="project-heading">
        <span>Projects</span>
        <button className="icon-btn" aria-label="New project" onClick={() => show("New project")}><Plus size={16}/></button>
      </div>
      <nav aria-label="Projects">
        {projects.map(p => <a key={p.id} href={projectUrl(p)} className="nav-link"
          aria-label={p.name} title={p.name} aria-current={p.id === project?.id ? "page" : undefined}>
          <ProjectLabel id={p.id}/><ChevronRight size={14} className="ml-auto"/>
        </a>)}
      </nav>
      <nav className="mt-auto pt-12">
        <a className="nav-link" href={pageUrl("Agents")} title="Agents" aria-current={page === "Agents" ? "page" : undefined}>
          <Bot size={18}/><span>Agents</span>
        </a>
        <button className="nav-link" onClick={() => show("Keyboard shortcuts")} title="Keyboard shortcuts">
          <Keyboard size={18}/><span>Shortcuts</span>
        </button>
        <a className="nav-link" href={pageUrl("Settings")} title="Settings" aria-current={page === "Settings" ? "page" : undefined}>
          <Settings2 size={18}/><span>Settings</span>
        </a>
      </nav>
      <a href={pageUrl("Settings")} className="profile" title="Workspace preferences">
        <Avatar name={name} size={33}/>
        <div className="min-w-0"><b className="block truncate">{name}</b><div>Demo workspace</div></div>
        <ChevronsUpDown size={16} className="ml-auto"/>
      </a>
    </aside>
    <Dialogs name={profile?.name} project={project?.id ?? item?.project ?? projects[0]!.id}/>
    <div className="surface" inert={open}>
      <header className="topbar">
        <button className="mobile icon-btn" aria-label="Open navigation" onClick={() => setOpen(true)}><Menu size={20}/></button>
        <a href={pageUrl("Overview")} className="root-link">Workspace</a><ChevronRight size={14} className="divider-icon"/>
        <a href={project ? projectUrl(project) : pageUrl(page)} className="truncate">{title}</a>
        <span className="flex-1"/>
        <button className="search-trigger" title="Search workspace" onClick={() => show("Search")}>
          <Search size={16}/><span>Search</span><kbd>{shortcut} K</kbd>
        </button>
        <a href={pageUrl("Inbox")} className="icon-btn bell" aria-label="Notifications">
          <Bell size={18}/>{unread > 0 && <span/>}
        </a>
        {page !== "GitHub" && <button className="primary" onClick={() => show("New task")}><Plus size={17}/>New task</button>}
      </header>
      <main className="page" key={location.hash}>
        {missing ? <div className="empty">This item is unavailable in this session. <a className="orange" href={pageUrl("Overview")}>Back to overview</a></div> :
          item ? <Workspace item={item}/> :
          project ? <WorkList project={project} page={page}/> :
          page === "Runs" ? <RunsPage/> :
          page === "GitHub" ? <GitHubPage/> :
          page === "Overview" ? <Overview/> :
          page === "My tasks" || page === "Pull requests" ? <WorkList page={page}/> :
          page === "Agents" ? <AgentsPage/> : page === "Analytics" ? <Analytics/> :
          page === "Inbox" ? <InboxPage/> : <SettingsPage profile={profile}/>}
      </main>
    </div>
  </div>;
}
