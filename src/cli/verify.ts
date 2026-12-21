import { mkdtempSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { fixtureName, fixtureProvider } from "../providers/fixture.ts";
import { getRun, saveRun, setVerification } from "../storage/runs.ts";
import { verifyCart } from "../verify/index.ts";

const selection = z.union([
  z.strictObject({ run: z.tuple([z.uuid()]) }),
  z.strictObject({ fixture: z.tuple([z.union([fixtureName, z.literal("baseline")])]) }),
]);

export async function verifyCommand(values: unknown, usage: string) {
  const parsed = selection.safeParse(values);
  if (!parsed.success) throw new Error(usage);
  let id;
  if ("run" in parsed.data) {
    id = parsed.data.run[0];
  } else {
    const name = parsed.data.fixture[0];
    const task = { description: `Verify cart fixture: ${name}` };
    const attempt = name === "baseline"
      ? { mode: "simulated" as const, provider: "fixture:baseline", patch: "" }
      : await fixtureProvider(name).run(task);
    id = saveRun(task, attempt, "not_run").id;
  }
  const run = getRun(id);
  console.log(`Run ID: ${id}`);
  console.log(`Provider: ${run.provider} (${run.mode})`);
  if (run.provider !== "fixture:baseline") console.log(`Patch: ${run.patchPath}`);
  await verifySaved(id, run.patchPath, run.provider === "fixture:baseline");
}

export async function verifySaved(id: string, path: string, baseline = false) {
  const patch = readFileSync(path, "utf8");
  if (baseline && patch !== "") throw new Error("Baseline run must have no changes.");
  const directory = mkdtempSync(join(dirname(path), "verification-"));
  const report = await verifyCart(baseline ? null : patch, directory);
  if (readFileSync(path, "utf8") !== patch) {
    setVerification(id, "unavailable");
    throw new Error("Patch changed during verification. Run the checks again.");
  }
  setVerification(id, report.status);
  for (const check of report.checks) {
    console.log(`${check.name}: ${check.status}`);
    if (check.detail) console.log(check.detail);
    if (check.modelCalls !== undefined) console.log(`Browser model calls: ${check.modelCalls}`);
  }
  console.log(`Verification: ${report.status}`);
  console.log(`Evidence: ${directory}`);
  if (report.status !== "passed") process.exitCode = report.status === "failed" ? 1 : 2;
}
