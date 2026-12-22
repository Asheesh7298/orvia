import { parseArgs } from "node:util";
import { z } from "zod";
import { providerId, runLive } from "../providers/adapter.ts";
import { fixtureName, fixtureProvider } from "../providers/fixture.ts";
import { adapters } from "../providers/index.ts";
import { context } from "../router/context.ts";
import { candidates, choose, classify } from "../router/route.ts";
import { inspectSource } from "../runner/checkout.ts";
import { withSlot } from "../storage/active.ts";
import { captureAttempt } from "../storage/attempts.ts";
import { saveRun, startLive, type Saved } from "../storage/runs.ts";
import { requireCart } from "../verify/cart.ts";
import { verifyCommand, verifySaved } from "./verify.ts";
import { doctor } from "./doctor.ts";
import { historyCommand } from "./history.ts";

const usage = `Usage: pnpm orvia doctor
       pnpm orvia status [--run <id>]
       pnpm orvia usage [--run <id>]
       pnpm orvia verify --fixture <baseline|reference|incomplete>
       pnpm orvia verify --run <id>
       pnpm orvia run [--verify] --fixture <reference|incomplete> "task description"
       pnpm orvia run [--dry-run] [--verify] --repo <path> [--provider codex|claude|gemini] [--timeout <seconds>] "task description"
       --dry-run defaults to the current repository. Live runs require --repo.`;

const seconds = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(300));
const runArgs = z.object({
  positionals: z.tuple([z.literal("run"), z.string().trim().min(1)]),
  values: z.union([
    z.strictObject({ fixture: z.tuple([fixtureName]), verify: z.boolean().optional() }),
    z.strictObject({
      provider: z.tuple([providerId]).optional(),
      repo: z.tuple([z.string().regex(/\S/)]).optional(),
      timeout: z.tuple([seconds]).optional(),
      verify: z.boolean().optional(),
      "dry-run": z.boolean().optional(),
    }).refine(values => values.repo || values["dry-run"]),
  ]),
});

async function main() {
  const collect = { type: "string", multiple: true } as const;
  const args = parseArgs({
    options: {
      run: collect, verify: { type: "boolean" },
      fixture: collect, provider: collect, repo: collect, timeout: collect,
      "dry-run": { type: "boolean" }, help: { type: "boolean", short: "h" },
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
    return withSlot(async () => {
      const run = saveRun(task, attempt);
      console.log(`Run ID: ${run.id}`);
      console.log(`Provider: ${attempt.provider} (simulated)`);
      await showPatch(run, !!values.verify);
    });
  } else {
    const repository = inspectSource(values.repo?.[0] ?? ".");
    if (values.verify) requireCart(repository.source, repository.base);
    const category = classify(description);
    const { providers, preference, projectDefault } = candidates(repository.source, category);
    for (const { id, access } of providers) {
      console.log(`${id}: ${access.eligible ? "eligible" : "unavailable"} (${access.reason})`);
    }
    const { id, reason, access } = choose(providers, values.provider?.[0], preference, projectDefault);
    const { paths, search } = context(repository.source, description);
    const timeout = values.timeout?.[0] ?? 300;
    console.log(`Source: ${repository.base.slice(0, 12)}`);
    console.log(`Selected: ${id} (${category}, ${reason})`);
    console.log(`Context (${search}): ${JSON.stringify(paths)}`);
    console.log(`Limits: 1 agent, ${timeout}s timeout, 0 retries`);
    if (values["dry-run"]) {
      console.log("Dry run: no agent launched, no run saved.");
      return;
    }
    const route = { category, reason, paths, model: access.model ?? null };
    return withSlot(async () => {
      const run = startLive(task, id, route);
      console.log(`Run ID: ${run.id}`);
      console.log(`Provider: ${id} (live)`);
      const attempt = await captureAttempt(run, () =>
        runLive(adapters[id], access, repository, timeout * 1000, task, paths));
      const { input, output } = attempt.usage ?? {};
      console.log(`Reported tokens: input ${input ?? "unknown"}, output ${output ?? "unknown"}`);
      await showPatch(run, !!values.verify);
    });
  }
}

async function showPatch(run: Saved, verify: boolean) {
  console.log(`Patch: ${run.patchPath}`);
  if (verify) await verifySaved(run);
  else console.log("Verification: not run");
}

try {
  await main();
} catch (error) {
  console.error("orvia:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
