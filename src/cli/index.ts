import { parseArgs } from "node:util";
import { z } from "zod";
import { fixtureName, fixtureProvider } from "../providers/fixture.ts";
import { saveRun } from "../storage/runs.ts";
import { doctor } from "./doctor.ts";

const usage = 'Usage: pnpm orvia doctor\n       pnpm orvia run --fixture <reference|incomplete> "task description"';
const runArgs = z.object({
  positionals: z.tuple([z.literal("run"), z.string().trim().min(1)]),
  values: z.object({ fixture: z.tuple([fixtureName]) }),
});

async function main() {
  const args = parseArgs({
    options: {
      fixture: { type: "string", multiple: true },
      help: { type: "boolean", short: "h" },
    },
    allowPositionals: true,
  });
  if (args.values.help) {
    console.log(usage);
    return;
  }

  if (args.positionals.length === 1 && args.positionals[0] === "doctor" && !args.values.fixture) {
    console.log(doctor());
    return;
  }

  const input = runArgs.safeParse(args);
  if (!input.success) throw new Error(usage);

  const [, description] = input.data.positionals;
  const task = { description };
  const provider = fixtureProvider(input.data.values.fixture[0]);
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
