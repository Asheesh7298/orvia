import { checkLimit } from "../runner/budget.ts";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { PatchRejected, withCart } from "./cart.ts";
import { runCheck, type Check } from "./docker.ts";

export async function verifyCart(patch: string | null, directory: string, deadline = Infinity) {
  const checks: Check[] = [];
  const stop = new AbortController();
  const cancel = () => stop.abort();
  const end = Math.min(deadline, performance.now() + checkLimit);
  const timer = setTimeout(cancel, Math.max(0, end - performance.now()));
  process.on("SIGINT", cancel);
  process.on("SIGTERM", cancel);
  try {
    await withCart(patch, async file => {
      checks.push({ name: "patch", status: "passed", detail: patch === null ? "Unmodified baseline" : "" });
      if (performance.now() >= end) cancel();
      const types = await runCheck("typecheck", file, directory, stop.signal);
      checks.push(types);
      if (types.status === "passed") {
        checks.push(await runCheck("logic", file, directory, stop.signal));
        checks.push(await runCheck("browser", file, directory, stop.signal));
      }
    });
  } catch (error) {
    if (error instanceof PatchRejected) {
      checks.push({ name: "patch", status: "failed", detail: error.message });
    } else {
      checks.push({ name: "patch", status: "unavailable", detail: "Could not prepare the cart checkout." });
    }
  } finally {
    clearTimeout(timer);
    process.off("SIGINT", cancel);
    process.off("SIGTERM", cancel);
  }

  for (const name of ["typecheck", "logic", "browser"] as const) {
    if (!checks.some(check => check.name === name)) {
      checks.push({ name, status: "skipped", detail: "Prerequisite did not pass." });
    }
  }
  const status = stop.signal.aborted || checks.some(check => check.status === "unavailable") ? "unavailable" :
    checks.some(check => check.status === "failed") ? "failed" :
    checks.every(check => check.status === "passed") ? "passed" : "unavailable";
  const report = { status, checks } as const;
  writeFileSync(join(directory, "report.json"), JSON.stringify(report, null, 2) + "\n", {
    mode: 0o600, flag: "wx",
  });
  return report;
}
