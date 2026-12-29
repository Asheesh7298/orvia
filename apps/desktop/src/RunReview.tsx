import { useEffect, useState } from "react";
import { Download, FileDiff, GitBranch, RefreshCw } from "lucide-react";
import type { RunReview, VerificationReport } from "../bridge";

function lineStyle(line: string) {
  if (line.startsWith("diff --git ")) return "font-semibold bg-[var(--raised)]";
  if (line.startsWith("@@")) return "purple";
  if (line.startsWith("+")) return "green bg-[var(--green)]/10";
  if (line.startsWith("-")) return "red bg-[var(--red)]/10";
  return "muted";
}

function Checks({ report }: { report: VerificationReport }) {
  return <>
    <p className="muted text-sm mt-1">
      {report.target ?? "Earlier report"} · {report.elapsed} ms
      {report.checkedAt && " · " + report.checkedAt + " UTC"}
    </p>
    {report.checks.map(check => <div className="mt-2" key={check.name}>
      <span className={check.status === "passed" ? "green" : check.status === "failed" ? "red" : "muted"}>
        {check.name} · {check.status}
      </span>
      {check.detail && <p className="muted text-sm whitespace-pre-wrap break-words">{check.detail}</p>}
    </div>)}
    {!!report.screenshots?.length && <details className="mt-2">
      <summary className="cursor-pointer text-sm">Browser screenshots ({report.screenshots.length})</summary>
      <div className="grid gap-2 mt-2">
        {report.screenshots.map((src, index) => <img key={index} src={src} loading="lazy"
          alt={`Browser screenshot ${index + 1}`} className="rounded-lg max-w-full border"/>)}
      </div>
    </details>}
  </>;
}

function VerificationHistory({ reports }: { reports: VerificationReport[] }) {
  const [latest, ...previous] = reports;
  if (!latest) return <strong>Latest verification · not run</strong>;
  return <div className="grid gap-3">
    {latest.match === "current" ? <div>
      <strong>Latest verification · {latest.verdict}</strong>
      <Checks report={latest}/>
    </div> : <div>
      <p className="yellow">{latest.match === "changed"
        ? "Patch or source changed, or this report used an older verification policy. Verify again before relying on it."
        : "Couldn’t match the last report to this patch."}</p>
      <strong>Previous result · {latest.verdict}</strong>
      <Checks report={latest}/>
    </div>}
    {previous.length > 0 && <details className="rounded-lg border px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium">Earlier checks ({previous.length})</summary>
      {previous.map((report, index) => <div className="border-t pt-2 mt-2" key={index}>
        <strong>{report.verdict}</strong>
        <span className="muted text-sm"> · {report.match === "current" ? "Same patch" :
          report.match === "changed" ? "Different patch or source" : "Match unknown"}</span>
        <Checks report={report}/>
      </div>)}
    </details>}
  </div>;
}

type ReviewProps = { id: string; onVerified: () => void };

function ReviewContents({ id, onVerified }: ReviewProps) {
  const [checking, setChecking] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState("");
  const [changing, setChanging] = useState(false);
  const [title, setTitle] = useState("");
  const [publishing, setPublishing] = useState(false);
  const busy = checking || exporting || changing || publishing;
  const [error, setError] = useState("");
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

  async function publish() {
    if (!review?.digest || busy || !title.trim()) return;
    setPublishing(true);
    setError("");
    setNotice("");
    try {
      const result = await window.orvia!.publishPatch(id, review.digest, title.trim());
      if (!result) setNotice("Publication cancelled.");
      else setReview(result);
    } catch {
      setError("Couldn’t confirm publication. Check Git identity, gh login, origin, base branch and staged files. Check GitHub before retrying.");
    } finally {
      setPublishing(false);
    }
  }

  async function changePatch() {
    if (!review?.digest || !review.change || busy) return;
    setChanging(true);
    setError("");
    setNotice("");
    try {
      const updated = await window.orvia!.changePatch(id, review.digest, review.change);
      if (!updated) return setNotice("Cancelled. No changes applied.");
      setReview(updated);
      setNotice(review.change === "apply" ? "Patch staged. Review with git diff --cached before committing." :
        "Patch rolled back.");
    } catch {
      setError("Couldn’t complete the change. Check git status, the branch and base commit, then reload the patch.");
    } finally {
      setChanging(false);
    }
  }

  async function exportPatch() {
    if (!review?.digest || busy) return;
    setExporting(true);
    setError("");
    setNotice("");
    try {
      const result = await window.orvia!.exportPatch(id, review.digest);
      if (result === "saved") setNotice("Patch exported. No changes applied.");
      if (result === "cancelled") setNotice("Export cancelled.");
      if (result === "exists") setError("File already exists. Choose a new name.");
      if (result === "changed") setError("Patch or source changed. Reload and review before exporting.");
      if (result === "destination") setError("Choose a .patch file outside the source repository.");
    } catch {
      setError("Couldn’t export this patch. Reload it and choose a writable folder.");
    } finally {
      setExporting(false);
    }
  }

  async function verify() {
    if (!review?.target || !review.digest || busy) return;
    setNotice("");
    setChecking(true);
    setError("");
    try {
      setReview(await window.orvia!.verifyPatch(id, review.digest));
      onVerified();
    } catch {
      setError("Couldn’t verify this patch. Wait for active runs to finish, then reload the patch and try again.");
    } finally {
      setChecking(false);
    }
  }

  if (!review && !failed) return <p role="status">Loading saved patch…</p>;
  const source = review?.source;
  return <section aria-label="Saved patch" className="mt-4 border-t pt-4 grid gap-4 min-w-0">
    <div className="flex flex-wrap gap-3 items-center">
      <h2 className="mr-auto">Saved patch {review && <span className="muted">· Attempt {review.attempt}</span>}</h2>
      {review?.change && <button className="primary" disabled={busy} onClick={changePatch}>
        {changing ? "Working…" : review.change === "apply" ? "Apply verified patch" : "Roll back patch"}
      </button>}
      {review?.digest && <button className="secondary" disabled={busy} onClick={exportPatch}>
        <Download size={14}/>{exporting ? "Exporting…" : "Export patch"}
      </button>}
      {review?.target && <button className={review.change ? "secondary" : "primary"} disabled={busy} onClick={verify}>
        {checking ? "Verifying…" : review.target === "repository" ? "Verify repository" : "Verify cart patch"}
      </button>}
      <button className="secondary" disabled={busy} onClick={() => {
        setError("");
        setNotice("");
        setReview(undefined);
        setFailed(false);
        setRevision(value => value + 1);
      }}><RefreshCw size={14}/>Reload patch</button>
    </div>
    {error && <p role="alert" className="red">{error}</p>}
    {review?.change && review.source && <p className="text-sm break-all">
      {review.change === "apply" ? "Apply requires a clean checkout" : "Rollback requires the original staged changes"}
      {" · "}{review.source.repository} · {review.source.branch || "Detached HEAD"} · {review.source.base.slice(0, 12)}
    </p>}
    {review?.publication ? <div className="rounded-lg border p-3 break-all">
      <strong>{review.publication.number ? "Draft PR created" : "Branch pushed · PR unconfirmed"}</strong>
      <p className="text-sm select-text">{review.publication.number
        ? "https://github.com/" + review.publication.repository + "/pull/" + review.publication.number
        : "Check " + review.publication.repository + " on GitHub for " + review.publication.branch + " before opening a PR manually."}</p>
      <p className="muted text-sm">Local rollback leaves the remote branch and PR unchanged.</p>
    </div> : review?.change === "rollback" && review.source?.branch &&
      review.reports[0]?.match === "current" && review.reports[0].verdict === "passed" &&
      <div className="rounded-lg border p-3 grid gap-2">
        <strong>Create a draft pull request</strong>
        <p className="muted text-sm">Review the GitHub destination and sign-off before pushing to a new branch.</p>
        <div className="flex flex-wrap gap-2">
          <input className="field flex-1 min-w-0" aria-label="Commit and PR title" maxLength={120}
            value={title} disabled={busy} placeholder="Commit and PR title" onChange={event => setTitle(event.target.value)}/>
          <button className="secondary" disabled={busy || !title.trim()} onClick={publish}>
            {publishing ? "Checking GitHub…" : "Review publication"}
          </button>
        </div>
      </div>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {review?.target && <p className="muted text-sm" role="status">
      {review.target === "repository" ? (checking ? "Checking the saved patch in Docker…" :
        "Only verify trusted code. Runs typecheck, test and test:e2e when configured, in Docker with local dependencies and no network access.") :
        checking ? "Checking the saved patch against the sample cart…" :
        "Runs the sample cart checks in Docker using orvia-cart:1. No agent calls."}
    </p>}
    {failed && <p role="alert" className="red">Couldn’t read this saved patch. Check the file and reload.</p>}
    {review && <>
      {source ? <div className="flex flex-wrap gap-3 items-center break-all">
        <strong>{source.repository}</strong>
        <span className="flex gap-2 items-center"><GitBranch size={15}/>{source.branch || "Detached HEAD"}</span>
        <code className="muted" title={source.base}>{source.base.slice(0, 12)}</code>
      </div> : <p className="muted">Repository details unavailable for this run.</p>}
      <VerificationHistory reports={review.reports}/>
      {review.truncated && <p className="yellow">Partial diff. Open the saved patch file for the full change.</p>}
      <pre tabIndex={0} aria-label="Unified diff"
        className="overflow-auto min-w-0 max-h-[55vh] rounded-lg bg-[var(--bg)] py-3 text-sm leading-6">
        {review.diff.split("\n").map((line, index) =>
          <span className={"block px-4 min-w-full w-fit " + lineStyle(line)} key={index}>{line || " "}</span>)}
      </pre>
    </>}
  </section>;
}

export function PatchReview({ id, onVerified }: ReviewProps) {
  const [open, setOpen] = useState(false);
  return <>
    <button className="secondary mt-4" aria-expanded={open} onClick={() => setOpen(!open)}>
      <FileDiff size={16}/>{open ? "Hide patch" : "Review patch"}
    </button>
    {open && <ReviewContents id={id} onVerified={onVerified}/>}
  </>;
}
