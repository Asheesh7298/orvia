import { useEffect, useRef, useState } from "react";
import { CircleDot, ExternalLink, GitMerge, GitPullRequest, RefreshCw } from "lucide-react";
import type { GitHubItem, Repository } from "../github";
import { clearGitHub, github, useGitHub } from "./githubStore";
import { RepositoryPicker } from "./Connections";
import { useOverlay } from "./store";
import "./github.css";

function label(value: string) {
  return value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ");
}

function GitHubRow({ repo, item }: { repo: Repository; item: GitHubItem }) {
  const [error, setError] = useState("");
  const [loadingIssue, setLoadingIssue] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const pull = item.__typename === "PullRequest" ? item : null;
  const Icon = pull ? item.state === "MERGED" ? GitMerge : GitPullRequest : CircleDot;
  const state = item.state === "OPEN" && pull?.isDraft ? "DRAFT" : item.state;
  const color = { DRAFT: "muted", OPEN: "green", MERGED: "purple", CLOSED: "red" }[state];

  async function open(destination: "issue" | "pull" | "files") {
    const result = await github({ action: "open", id: repo.id, number: item.number, destination });
    setError(result.type === "done" ? "" : "Couldn’t open this item. Refresh the list and try again.");
  }

  async function startTask() {
    setLoadingIssue(true);
    setError("");
    const result = await github({ action: "issueDraft", id: repo.id, number: item.number });
    if (!mounted.current || useGitHub.getState().selected?.id !== repo.id) return;
    setLoadingIssue(false);
    if (result.type === "disconnected") return clearGitHub("Reconnect GitHub to continue.");
    if (result.type === "issueDraft") {
      const overlay = useOverlay.getState();
      if (!overlay.dialog) overlay.startIssue(result.draft);
    }
    else setError(result.type === "error" ? result.message : "Couldn’t load this issue. Try again.");
  }

  return <li className="github-row">
    <Icon className={color} size={19}/>
    <div className="min-w-0">
      <button className="github-title" onClick={() => open(pull ? "pull" : "issue")}>
        {item.title} <ExternalLink size={13}/>
      </button>
      <p className="muted break-all mt-1 text-sm">
        {repo.nameWithOwner} #{item.number} · {item.author?.login ?? "Deleted account"} · Updated {new Date(item.updatedAt).toLocaleDateString()}
      </p>
      {!pull && item.state === "OPEN" && <button className="secondary mt-2" disabled={loadingIssue}
        aria-label={`Start task for issue #${item.number}`} onClick={startTask}>
        {loadingIssue ? "Loading issue…" : "Start task"}
      </button>}
      {pull && <div className="github-detail">
        <code>{pull.headRefName} → {pull.baseRefName}</code>
        {pull.state === "OPEN" && !pull.isDraft && pull.reviewDecision && <span>{label(pull.reviewDecision)}</span>}
        <span>{pull.checks ? "Checks · " + label(pull.checks) : "No checks reported"}</span>
        <button onClick={() => open("files")} className="orange inline-flex items-center gap-1">View diff <ExternalLink size={13}/></button>
      </div>}
      {error && <p role="alert" className="red">{error}</p>}
    </div>
    <span className={`status ${color}`}>{label(state)}</span>
  </li>;
}

type Kind = "issues" | "pullRequests";

function Feed({ repo, kind, openOnly }: { repo: Repository; kind: Kind; openOnly: boolean }) {
  const [items, setItems] = useState<GitHubItem[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [request, setRequest] = useState<{ cursor: string | null }>({ cursor: null });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    github({ action: "list", id: repo.id, kind, openOnly, cursor: request.cursor }).then(result => {
      if (!active) return;
      setLoading(false);
      if (result.type === "disconnected") return clearGitHub("Reconnect GitHub to continue.");
      if (result.type === "error") return setError(result.message);
      if (result.type !== "items") return;
      setNext(result.next);
      setItems(previous => {
        if (!request.cursor) return result.items;
        // A recently updated item may move between pages while browsing.
        const combined = new Map(previous.map(item => [item.number, item]));
        for (const item of result.items) combined.set(item.number, item);
        return [...combined.values()];
      });
    });
    return () => { active = false; };
  }, [repo.id, kind, openOnly, request]);

  return <>
    <div className="github-summary">
      <span>Recently updated</span>
      <button className="secondary" disabled={loading} onClick={() => setRequest({ cursor: null })}>
        <RefreshCw size={14} className={loading ? "animate-spin" : ""}/>Refresh
      </button>
    </div>
    {error && <div className="flex flex-wrap items-center gap-3 mb-4">
      <p role="alert" className="red">{error}</p>
      {request.cursor !== null && <button className="secondary" disabled={loading}
        onClick={() => setRequest({ cursor: request.cursor })}>Retry</button>}
    </div>}
    {items.length > 0 && <ul className="rows">
      {items.map(item => <GitHubRow key={item.number} repo={repo} item={item}/>)}
    </ul>}
    {loading && <p className="muted my-6" role="status">Loading GitHub activity…</p>}
    {!loading && !error && !items.length && <p className="empty">
      No {openOnly ? "open " : ""}{kind === "issues" ? "issues" : "pull requests"} in {repo.nameWithOwner}.
    </p>}
    {next && !error && <button className="secondary mt-4" disabled={loading} onClick={() => setRequest({ cursor: next })}>Load more</button>}
  </>;
}

export function GitHubPage() {
  const { login, selected } = useGitHub();
  const [kind, setKind] = useState<Kind>("pullRequests");
  const [openOnly, setOpenOnly] = useState(false);
  if (!selected) return <>
    <div className="page-head"><h1>GitHub</h1></div>
    <div className="connections rows max-w-2xl"><RepositoryPicker/></div>
  </>;
  return <>
    <div className="page-head">
      <div className="min-w-0">
        <h1>{selected.nameWithOwner}</h1>
        <p className="muted mt-2">@{login} · Read only</p>
      </div>
      <button className="secondary" onClick={() => useGitHub.setState({ selected: null })}>Change repository</button>
    </div>
    <div className="tabs github-tabs">
      <button aria-pressed={kind === "pullRequests"} onClick={() => setKind("pullRequests")}>Pull requests</button>
      <button aria-pressed={kind === "issues"} onClick={() => setKind("issues")}>Issues</button>
      <label className="ml-auto flex items-center gap-2 whitespace-nowrap">
        <input type="checkbox" checked={openOnly} onChange={e => setOpenOnly(e.target.checked)}/>Open only
      </label>
    </div>
    <Feed key={selected.id + kind + openOnly} repo={selected} kind={kind} openOnly={openOnly}/>
  </>;
}
