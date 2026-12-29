import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { z } from "zod";
import { providerId } from "../providers/adapter.ts";
import { fixtureName, fixtureProvider } from "../providers/fixture.ts";
import { context } from "../router/context.ts";
import { candidates, classify, routeTask, routingMode } from "../router/route.ts";
import { githubRepo } from "../runner/github-origin.ts";
import { git, inspectSource } from "../runner/checkout.ts";
import { withSlot } from "../storage/active.ts";
import { runLimit } from "../runner/budget.ts";
import { runSelected } from "./live.ts";
import { requireCart } from "../verify/cart.ts";
import { verifyCommand, saveFixture } from "./verify.ts";
import { doctor } from "./doctor.ts";
import { historyCommand } from "./history.ts";

const usage = `Usage: pnpm orvia doctor
       pnpm orvia demo [--verify]
       pnpm orvia status [--run <id>]
       pnpm orvia usage [--run <id>]
       pnpm orvia verify --fixture <baseline|reference|incomplete>
       pnpm orvia verify --run <id>
       pnpm orvia run [--verify] --fixture <reference|incomplete> "task description"
       pnpm orvia run [--dry-run] [--verify] [--repair] --repo <path> [--provider codex|claude|gemini] [--routing rules|advisory|history] [--expect-plan <id>] [--timeout <seconds>] "task description"
       --dry-run defaults to the current repository. Live runs require --repo.`;

const seconds = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(300));
const runArgs = z.object({
  positionals: z.tuple([z.literal("run"), z.string().trim().min(1)]),
  values: z.union([
    z.strictObject({ fixture: z.tuple([fixtureName]), verify: z.boolean().optional() }),
    z.strictObject({
      provider: z.tuple([providerId]).optional(),
      routing: z.tuple([routingMode]).optional(),
      "github-origin": z.tuple([z.string().max(256).regex(/^[\w-]+\/[\w.-]+$/)]).optional(),
      repo: z.tuple([z.string().regex(/\S/)]).optional(),
      timeout: z.tuple([seconds]).optional(),
      verify: z.boolean().optional(),
      repair: z.tuple([z.literal(true)]).optional(),
      "expect-plan": z.tuple([z.string().regex(/^[0-9a-f]{64}$/)]).optional(),
      "dry-run": z.boolean().optional(),
    }).refine(values => values["dry-run"] ? !values["expect-plan"] : !!values.repo),
  ]),
});

async function main() {
  const collect = { type: "string", multiple: true } as const;
  const args = parseArgs({
    options: {
      repair: { type: "boolean", multiple: true }, run: collect, verify: { type: "boolean" },
      fixture: collect, provider: collect, routing: collect, repo: collect, timeout: collect,
      "github-origin": collect,
      "expect-plan": collect, "dry-run": { type: "boolean" }, help: { type: "boolean", short: "h" },
    },
    allowPositionals: true,
  });
  if (args.values.help) {
    console.log(usage);
    return;
  }
  if (args.positionals.length === 1 && args.positionals[0] === "doctor" && !Object.keys(args.values).length) {
    console.log(doctor());
    return;
  }

  const [name] = args.positionals;
  if (args.positionals.length === 1 && name === "demo") {
    const options = z.strictObject({ verify: z.boolean().optional() }).safeParse(args.values);
    if (!options.success) throw new Error(usage);
    const { demo } = await import("./demo.ts");
    return demo(!!options.data.verify);
  }
  if (args.positionals.length === 1 && (name === "status" || name === "usage")) {
    return historyCommand(name, args.values, usage);
  }

  if (args.positionals.length === 1 && args.positionals[0] === "verify") {
    return verifyCommand(args.values, usage);
  }

  const input = runArgs.safeParse(args);
  if (!input.success) throw new Error(usage);

  const [, description] = input.data.positionals;
  const { values } = input.data;
  const task = { description };
  if ("fixture" in values) {
    const attempt = await fixtureProvider(values.fixture[0]).run(task);
    return saveFixture(task, attempt, !!values.verify);
  } else {
    const repair = !!values.repair;
    const verify = !!values.verify || repair;
    const deadline = repair ? performance.now() + runLimit : Infinity;
    const repository = inspectSource(values.repo?.[0] ?? ".");
    const expectedOrigin = values["github-origin"]?.[0];
    if (expectedOrigin) {
      let origin: string | undefined;
      try {
        origin = githubRepo(git(repository.source, "remote", "get-url", "--all", "origin").trim());
      } catch {
        throw new Error(`Choose a checkout with a single GitHub origin for ${expectedOrigin}.`);
      }
      if (origin.toLowerCase() !== expectedOrigin.toLowerCase()) {
        throw new Error(`This checkout belongs to ${origin}. Choose a checkout of ${expectedOrigin}.`);
      }
      console.log("GitHub repository: " + origin);
    }
    if (verify) requireCart(repository.source, repository.base);
    const category = classify(description);
    const pool = candidates(repository.source, category);
    for (const { id, access } of pool.providers) {
      console.log(`${id}: ${access.eligible ? "eligible" : "unavailable"} (${access.reason})`);
    }
    const route = routeTask(category, pool, values.provider?.[0], values.routing?.[0]);
    for (const line of route.lines) console.log(line);
    const { id, reason, access } = route.choice;
    const { paths, search } = context(repository.source, description);
    const timeout = values.timeout?.[0] ?? 300;
    console.log("Branch: " + (repository.branch || "(detached HEAD)"));
    console.log(`Source: ${repository.base.slice(0, 12)}`);
    console.log(`Selected: ${id} (${category}, ${reason})`);
    console.log(`Context (${search}): ${JSON.stringify(paths)}`);
    console.log(`Limits: 1 agent, ${timeout}s timeout, ${repair ? "1 optional repair, 600s total" : "0 retries"}`);
    // Re-evaluate routing on launch so a changed decision requires fresh approval.
    const planId = createHash("sha256").update(JSON.stringify({
      repository, task, id, access, category, reason, evidence: route.evidence, paths, timeout, verify, repair, expectedOrigin,
    })).digest("hex");
    if (values["expect-plan"] && values["expect-plan"][0] !== planId) {
      throw new Error("The run plan changed. Preview the task again before launching.");
    }
    if (values["dry-run"]) {
      console.log("Plan ID: " + planId);
      console.log("Dry run: no agent launched, no run saved.");
      return;
    }
    return withSlot(() => runSelected({
      task, repository, provider: id, access, category, paths,
      reason: route.evidence ? `${reason} [${route.evidence}]` : reason,
      timeout: timeout * 1000, deadline, verify, repair,
    }));
  }
}

try {
  await main();
} catch (error) {
  console.error("orvia:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
