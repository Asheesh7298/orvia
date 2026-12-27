import { runLive, type LiveOptions, type ProviderId } from "../providers/adapter.ts";
import { adapters } from "../providers/index.ts";
import { candidates, choose, type Category } from "../router/route.ts";
import { agentTime } from "../runner/budget.ts";
import { repairContext, type Repair } from "../runner/repair.ts";
import { captureAttempt, reserveRepair } from "../storage/attempts.ts";
import { startLive, type Saved } from "../storage/runs.ts";
import { verifySaved } from "./verify.ts";

type Plan = LiveOptions & {
  provider: ProviderId;
  category: Category;
  reason: string;
  verify: boolean;
  repair: boolean;
};

export async function runSelected(plan: Plan) {
  const { task, repository, provider, access, category, reason, paths, timeout, deadline } = plan;
  const run = startLive(task, provider, { repository, category, reason, paths, model: access.model ?? null });
  console.log(`Run ID: ${run.id}`);
  console.log(`Provider: ${provider} (live)`);

  async function attempt(saved: Saved, context?: Repair) {
    const result = await captureAttempt(saved, usage =>
      runLive(adapters[provider], plan, usage, context));
    const { input, output } = result.usage ?? {};
    console.log(`Reported tokens: input ${input ?? "unknown"}, output ${output ?? "unknown"}`);
    console.log(`Patch: ${saved.patchPath}`);
  }

  await attempt(run);
  if (!plan.verify) return console.log("Verification: not run");
  const { report, patch } = await verifySaved(run, false, deadline);
  if (!plan.repair || report.status !== "failed") return;
  const context = await repairContext(patch, report.checks);
  if (!context) return console.log("Repair skipped. No eligible code failure with bounded context.");

  agentTime(timeout, deadline);
  const current = choose(candidates(repository.source, category, provider).providers, provider);
  if (current.access.model !== access.model) throw new Error("Selected model changed. Repair stopped.");
  const remaining = agentTime(timeout, deadline);
  const second = reserveRepair(run);
  console.log(`Repair: ${provider}, at most ${remaining}ms, no further retries`);
  await attempt(second, context);
  await verifySaved(second, false, deadline);
}
