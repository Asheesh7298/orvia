import { useEffect, useRef, useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { pages, itemUrl, pageUrl, projectUrl, useOverlay, useSession } from "./store";

export const shortcut = navigator.platform.includes("Mac") ? "⌘" : "Ctrl";

export function useShortcuts(closeMenu: () => void) {
  const { dialog, show } = useOverlay();
  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (dialog || event.defaultPrevented) return;
      if (event.key === "Escape") return closeMenu();
      if (event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        return show("Search");
      }
      if (event.altKey || event.ctrlKey || event.metaKey ||
        (event.target as HTMLElement).closest("input,textarea,select,[contenteditable]")) return;
      if (event.key === "n" || event.key === "?") {
        event.preventDefault();
        show(event.key === "n" ? "New task" : "Keyboard shortcuts");
      }
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [dialog, show, closeMenu]);
}

export function Shortcuts() {
  return <div className="shortcut-list">{[
    ["Search workspace", shortcut + " K"], ["New task", "N"], ["Keyboard shortcuts", "?"],
    ["Close dialog or menu", "Esc"], ["Move through search results", "↑ ↓"], ["Open search result", "Enter"],
  ].map(([label, key]) => <div key={label}><span>{label}</span><kbd>{key}</kbd></div>)}</div>;
}

export function SearchPanel() {
  const { projects, work } = useSession();
  const { show } = useOverlay();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const selected = useRef<HTMLAnchorElement>(null);
  const results = [
    ...pages.map(label => ({ label, url: pageUrl(label), hint: "Page", tags: "" })),
    ...projects.map(p => ({ label: p.name, url: projectUrl(p), hint: "Project", tags: "" })),
    ...work.map(w => ({
      label: w.title, url: itemUrl(w), hint: w.pr ? "PR #" + w.pr.number : w.issue ? "Issue #" + w.issue : "Task",
      tags: w.branch + " " + projects.find(p => p.id === w.project)?.name,
    })),
  ].filter(r => [r.label, r.hint, r.tags].join(" ").toLowerCase().includes(query.toLowerCase().trim()));
  useEffect(() => { selected.current?.scrollIntoView({ block: "nearest" }); }, [index, query]);

  return <div className="search-panel">
    <label><Search size={18}/><input aria-label="Search workspace" type="search"
      placeholder="Search projects, tasks, PRs, or pages…" value={query}
      onChange={e => { setQuery(e.target.value); setIndex(0); }}
      onKeyDown={e => {
        if (!results.length) return;
        if (e.key === "Enter") selected.current?.click();
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          setIndex((index + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
        }
      }}/>
    </label>
    <div className="results">{results.length ? results.map((r, i) =>
      <a key={r.url} href={r.url} ref={i === index ? selected : null} data-selected={i === index}
        onClick={() => show(null)}>
        <span className="truncate">{r.label}</span><small>{r.hint}</small><ArrowRight size={14}/>
      </a>) : <p className="muted py-5" role="status">No results. Try a project name, branch or PR number.</p>}
    </div>
  </div>;
}

export function ResetWorkspace({ name }: { name: string | undefined }) {
  const reset = useSession(s => s.reset);
  const { show } = useOverlay();
  return <>
    <p className="my-5 muted">Reset this workspace to the original sample data? Your demo tasks, projects, notes and preferences will be lost.</p>
    <div className="dialog-foot">
      <button className="secondary" onClick={() => show(null)}>Cancel</button>
      <button className="primary" onClick={() => { reset(name); show(null); location.hash = pageUrl("Overview"); }}>Reset demo</button>
    </div>
  </>;
}
