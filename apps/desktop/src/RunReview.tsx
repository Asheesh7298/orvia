import { useEffect, useState } from "react";
import { FileDiff, GitBranch, RefreshCw } from "lucide-react";
import type { RunReview } from "../bridge";

function lineStyle(line: string) {
  if (line.startsWith("diff --git ")) return "font-semibold bg-[var(--raised)]";
  if (line.startsWith("@@")) return "purple";
  if (line.startsWith("+")) return "green bg-[var(--green)]/10";
  if (line.startsWith("-")) return "red bg-[var(--red)]/10";
  return "muted";
}

function ReviewContents({ id }: { id: string }) {
  const [review, setReview] = useState<RunReview>();
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    window.orvia!.reviewRun(id).then(result => {
      if (current) setReview(result);
    }).catch(() => {
      if (current) setFailed(true);
    });
    return () => { current = false; };
  }, [id, revision]);

  if (!review && !failed) return <p role="status">Loading saved patch…</p>;
  const source = review?.source;
  return <section aria-label="Saved patch" className="mt-4 border-t pt-4 grid gap-4 min-w-0">
    <div className="flex flex-wrap gap-3 items-center">
      <h2 className="mr-auto">Saved patch {review && <span className="muted">· Attempt {review.attempt}</span>}</h2>
      <button className="secondary" onClick={() => {
        setReview(undefined);
        setFailed(false);
        setRevision(value => value + 1);
      }}><RefreshCw size={14}/>Reload patch</button>
    </div>
    {failed && <p role="alert" className="red">Couldn’t read this saved patch. Check the file and reload.</p>}
    {review && <>
      {source ? <div className="flex flex-wrap gap-3 items-center break-all">
        <strong>{source.repository}</strong>
        <span className="flex gap-2 items-center"><GitBranch size={15}/>{source.branch || "Detached HEAD"}</span>
        <code className="muted" title={source.base}>{source.base.slice(0, 12)}</code>
      </div> : <p className="muted">Repository details unavailable for this run.</p>}
      <div>
        <strong>Latest verification · {review.verification.replaceAll("_", " ")}</strong>
        {review.checks.map(check => <div className="mt-2" key={check.name}>
          <span className={check.status === "passed" ? "green" : check.status === "failed" ? "red" : "muted"}>
            {check.name} · {check.status}
          </span>
          {check.detail && <p className="muted text-sm whitespace-pre-wrap break-words">{check.detail}</p>}
        </div>)}
      </div>
      {review.truncated && <p className="yellow">Partial diff. Open the saved patch file for the full change.</p>}
      <pre tabIndex={0} aria-label="Unified diff"
        className="overflow-auto min-w-0 max-h-[55vh] rounded-lg bg-[var(--bg)] py-3 text-sm leading-6">
        {review.diff.split("\n").map((line, index) =>
          <span className={"block px-4 min-w-full w-fit " + lineStyle(line)} key={index}>{line || " "}</span>)}
      </pre>
    </>}
  </section>;
}

export function PatchReview({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button className="secondary mt-4" aria-expanded={open} onClick={() => setOpen(!open)}>
      <FileDiff size={16}/>{open ? "Hide patch" : "Review patch"}
    </button>
    {open && <ReviewContents id={id}/>}
  </>;
}
