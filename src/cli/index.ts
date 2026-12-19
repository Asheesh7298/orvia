import { parseArgs } from "node:util";
import { z } from "zod";
import { codexProvider } from "../providers/codex.ts";
import { fixtureName, fixtureProvider } from "../providers/fixture.ts";
import { saveRun } from "../storage/runs.ts";
import { doctor } from "./doctor.ts";

const usage = `Usage: pnpm orvia doctor
       pnpm orvia run --fixture <reference|incomplete> "task description"
       pnpm orvia run --provider codex --repo <path> [--timeout <seconds>] "task description"`;

const seconds = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(300));
const runArgs = z.object({
  positionals: z.tuple([z.literal("run"), z.string().trim().min(1)]),
  values: z.union([
    z.strictObject({ fixture: z.tuple([fixtureName]) }),
    z.strictObject({
      provider: z.tuple([z.literal("codex")]),
      repo: z.tuple([z.string().trim().min(1)]),
      timeout: z.tuple([seconds]).optional(),
    }),
  ]),
});

async function main() {
  const collect = { type: "string", multiple: true } as const;
  const args = parseArgs({
    options: {
      fixture: collect, provider: collect, repo: collect, timeout: collect,
      help: { type: "boolean", short: "h" },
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
  const provider = "fixture" in values
    ? fixtureProvider(values.fixture[0])
    : codexProvider(values.repo[0], (values.timeout?.[0] ?? 300) * 1000);
  const attempt = await provider.run(task);
  const run = saveRun(task, attempt, "not_run");

  console.log(`Run ID: ${run.id}`);
  console.log(`Provider: ${attempt.provider} (${attempt.mode})`);
  console.log("Verification: not run");
  console.log(`Patch: ${run.patchPath}`);
}

try {
  await main();
} catch (error) {
  console.error("orvia:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
