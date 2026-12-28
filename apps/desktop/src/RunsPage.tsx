import { PatchReview } from "./RunReview";
import { useEffect, useState } from "react";
import { RefreshCw, Square } from "lucide-react";
import type { DesktopBridge } from "../bridge";

type Snapshot = Awaited<ReturnType<DesktopBridge["recentRuns"]>>;

export function RunsPage() {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [stopping, setStopping] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let closed = false;
    let timer: number;
    async function load() {
      try {
        const data = await window.orvia!.recentRuns();
        if (closed) return;
        if (!data.runs.some(run => run.state === "running")) setMessage("");
        setSnapshot(data);
        setFailed(false);
        const running = data.runs.some(run => run.state === "running");
        timer = window.setTimeout(load, running ? 1500 : 5000);
      } catch {
        if (!closed) setFailed(true);
      }
    }
    void load();
    return () => { closed = true; window.clearTimeout(timer); };
  }, [refresh]);

  async function cancel(id: string) {
    setStopping(id);
    try {
      const sent = await window.orvia!.cancelRun(id);
      setMessage(sent ? "Cancellation requested." : "This run is no longer available to cancel.");
    } catch {
      setMessage("Couldn’t cancel the run. Refresh and try again.");
    } finally {
      setStopping("");
      setRefresh(value => value + 1);
    }
  }

  return <>
    <div className="page-head">
      <div><h1>Runs</h1><p className="muted mt-2">Latest 20 live runs for this computer’s local user</p></div>
      <button className="secondary" onClick={() => setRefresh(value => value + 1)}>
        <RefreshCw size={15}/>Refresh
      </button>
    </div>
    {failed && <p role="alert" className="red">Couldn’t update local history. Try Refresh.</p>}
    {message && <p role="status" className="mb-4">{message}</p>}
    {!failed && !snapshot && <p role="status">Loading runs…</p>}
    {snapshot?.runs.length === 0 && <p className="empty">Choose New task → Run on repository to start a run.</p>}
    <ul className="grid gap-3">
      {snapshot?.runs.map(run => {
        const running = run.state === "running";
        const tone = running ? "orange" : run.state === "captured" ? "green" : "muted";
        return <li key={run.id} className="info-box min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <strong className="capitalize">{run.provider}</strong>
            <span className={tone + " capitalize"}>{run.state}</span>
            <span className="muted text-sm">{run.started} UTC</span>
            {run.elapsed !== null && <span className="muted">{(run.elapsed / 1000).toFixed(1)}s</span>}
            {running && snapshot.cancellable === run.id &&
              <button className="secondary ml-auto" disabled={!!stopping} onClick={() => cancel(run.id)}>
                <Square size={14}/>Cancel run
              </button>}
          </div>
          <p className="muted text-sm mt-3 break-all">Run ID · {run.id}</p>
          {run.patch && <p className="mt-2 break-all text-sm">Patch · <code>{run.patch}</code></p>}
          <p className="mt-2 text-sm">Last recorded result · {run.verification.replaceAll("_", " ")}</p>
          {run.patch && <PatchReview key={run.patch} id={run.id} onVerified={() => setRefresh(value => value + 1)}/>}
        </li>;
      })}
    </ul>
  </>;
}
