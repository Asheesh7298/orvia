import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { fixtureName, fixtureProvider } from "../providers/fixture.ts";
import { getRun, saveRun, recordVerification, verificationInput, type Saved } from "../storage/runs.ts";
import { historyPath } from "../storage/database.ts";
import { withSlot } from "../storage/active.ts";
import type { Task, Attempt } from "../types.ts";
import { verifyRepository, type Source } from "../verify/repository.ts";
import { verifyCart } from "../verify/index.ts";

const selection = z.union([
  z.strictObject({ run: z.tuple([z.uuid()]) }),
  z.strictObject({ fixture: z.tuple([z.union([fixtureName, z.literal("baseline")])]) }),
]);

export async function verifyCommand(values: unknown, usage: string) {
  const parsed = selection.safeParse(values);
  if (!parsed.success) throw new Error(usage);
  if ("run" in parsed.data && !existsSync(historyPath())) throw new Error("Unknown run.");
  return withSlot(() => verifySelection(parsed.data));
}

async function verifySelection(values: z.infer<typeof selection>) {
  let id;
  if ("run" in values) {
    id = values.run[0];
  } else {
    const name = values.fixture[0];
    const task = { description: `Verify cart fixture: ${name}` };
    const attempt = name === "baseline"
      ? { mode: "simulated" as const, provider: "fixture:baseline", patch: "" }
      : await fixtureProvider(name).run(task);
    id = saveRun(task, attempt).id;
  }
  const run = getRun(id);
  console.log(`Run ID: ${id}`);
  console.log(`Provider: ${run.provider} (${run.mode})`);
  if (run.provider !== "fixture:baseline") console.log(`Patch: ${run.patchPath}`);
  await verifySaved(run, run.provider === "fixture:baseline");
}

export async function saveFixture(task: Task, attempt: Attempt, verify: boolean) {
  return withSlot(async () => {
    const run = saveRun(task, attempt);
    console.log(`Run ID: ${run.id}`);
    console.log(`Provider: ${attempt.provider} (simulated)`);
    console.log(`Patch: ${run.patchPath}`);
    if (verify) await verifySaved(run);
    else console.log("Verification: not run");
  });
}

export async function verifySaved(run: Saved, baseline = false, deadline = Infinity) {
  const result = await checkSaved(run, baseline, deadline);
  const { report, directory } = result;
  for (const check of report.checks) {
    console.log(`${check.name}: ${check.status}`);
    if (check.detail) console.log(check.detail);
    if (check.modelCalls !== undefined) console.log(`Browser model calls: ${check.modelCalls}`);
  }
  console.log(`Verification: ${report.status}`);
  console.log(`Evidence: ${directory}`);
  process.exitCode = report.status === "passed" ? 0 : report.status === "failed" ? 1 : 2;
  return result;
}

export async function checkSaved(run: Saved, baseline = false, deadline = Infinity,
  readPatch = (path: string) => readFileSync(path, "utf8"), source?: Source) {
  const started = performance.now();
  const path = run.patchPath;
  const patch = readPatch(path);
  if (baseline && patch !== "") throw new Error("Baseline run must have no changes.");
  const directory = mkdtempSync(join(dirname(path), "verification-"));
  const input = verificationInput(patch, source);
  const report = source ? await verifyRepository(source, patch, directory) :
    await verifyCart(baseline ? null : patch, directory, deadline);
  if (readPatch(path) !== patch) {
    recordVerification(input, run, directory, Math.round(performance.now() - started), { ...report, status: "unavailable" });
    throw new Error("Patch changed during verification. Run the checks again.");
  }
  recordVerification(input, run, directory, Math.round(performance.now() - started), report);
  return { report, patch, directory };
}
