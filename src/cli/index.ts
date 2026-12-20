import { parseArgs } from "node:util";
import { z } from "zod";
import { providerId, runLive } from "../providers/adapter.ts";
import { fixtureName, fixtureProvider } from "../providers/fixture.ts";
import { adapters } from "../providers/index.ts";
import { context } from "../router/context.ts";
import { candidates, choose, classify } from "../router/route.ts";
import { inspectSource } from "../runner/checkout.ts";
import { saveRun } from "../storage/runs.ts";
import { doctor } from "./doctor.ts";

const usage = `Usage: pnpm orvia doctor
       pnpm orvia run --fixture <reference|incomplete> "task description"
       pnpm orvia run [--dry-run] --repo <path> [--provider codex|claude|gemini] [--timeout <seconds>] "task description"
       --dry-run defaults to the current repository. Live runs require --repo.`;

const seconds = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(300));
const runArgs = z.object({
  positionals: z.tuple([z.literal("run"), z.string().trim().min(1)]),
  values: z.union([
    z.strictObject({ fixture: z.tuple([fixtureName]) }),
    z.strictObject({
      provider: z.tuple([providerId]).optional(),
      repo: z.tuple([z.string().regex(/\S/)]).optional(),
      timeout: z.tuple([seconds]).optional(),
      "dry-run": z.boolean().optional(),
    }).refine(values => values.repo || values["dry-run"]),
  ]),
});

async function main() {
  const collect = { type: "string", multiple: true } as const;
  const args = parseArgs({
    options: {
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

  const input = runArgs.safeParse(args);
  if (!input.success) throw new Error(usage);

  const [, description] = input.data.positionals;
  const { values } = input.data;
  const task = { description };
  let attempt;
  let route;
  if ("fixture" in values) {
    attempt = await fixtureProvider(values.fixture[0]).run(task);
  } else {
    const repository = inspectSource(values.repo?.[0] ?? ".");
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
    route = { category, reason, paths, model: access.model ?? null };
    attempt = await runLive(adapters[id], access, repository, timeout * 1000, task, paths);
  }

  const run = saveRun(task, attempt, "not_run", route);
  console.log(`Run ID: ${run.id}`);
  console.log(`Provider: ${attempt.provider} (${attempt.mode})`);
  if (attempt.usage) {
    const { input, output } = attempt.usage;
    console.log(`Reported tokens: input ${input ?? "unknown"}, output ${output ?? "unknown"}`);
  }
  console.log("Verification: not run");
  console.log(`Patch: ${run.patchPath}`);
}

try {
  await main();
} catch (error) {
  console.error("orvia:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
