import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import recorded from "../../docs/demo/run.json" with { type: "json" };
import { providerId } from "../providers/adapter.ts";
import { fixtureProvider } from "../providers/fixture.ts";
import { choose, classify } from "../router/route.ts";
import { saveFixture } from "./verify.ts";

// Replay the original inputs through the router without probing installed tools or accounts.
export async function demo(verify: boolean) {
  const { task, candidates, route, checks, usage } = recorded;
  const providers = candidates.map(({ id, eligible, reason }) => ({
    id: providerId.parse(id), access: { eligible, reason },
  }));
  const selected = choose(providers);
  const category = classify(task);
  if (category !== route.category || selected.id !== route.provider || selected.reason !== route.reason) {
    throw new Error("The current router no longer reproduces the recorded decision.");
  }

  const attempt = await fixtureProvider("reference").run({ description: task });
  const { patch } = attempt;
  if (createHash("sha256").update(patch).digest("hex") !== recorded.patchSha256) {
    throw new Error("The reference patch differs from the recorded live patch.");
  }
  const images = ["after-reload", "last-item"].map(name => `docs/demo/${name}.png`);
  for (const image of images) {
    const bytes = readFileSync(new URL("../../" + image, import.meta.url));
    if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error("Invalid demo PNG.");
  }

  console.log("Orvia | Offline replay of a recorded live run");
  console.log(`Task: ${task}\n`);
  for (const c of candidates) {
    console.log(`  ${c.id}: ${c.eligible ? "eligible" : "unavailable"} (${c.reason})`);
  }
  console.log(`Selected: ${selected.id} (${category}, ${selected.reason})`);
  console.log(`Context: ${route.paths.join(", ")}\n`);
  console.log(patch.trimEnd());
  console.log("\nRecorded checks: " + checks.map(c => c.name + " " + c.status).join(", "));
  console.log(`After reload: ${images[0]}`);
  console.log(`After final removal: ${images[1]}`);
  console.log(`Recorded usage: ${usage.attempts} attempt, ${usage.input} input tokens, ${usage.output} output tokens`);
  console.log(`Browser model calls: ${usage.browserCalls}. Billed amount: unknown.`);
  console.log("Replay: no agent launched, no live usage added.");
  if (verify) {
    console.log("\nFresh verification of the matching fixture in Docker");
    await saveFixture({ description: task }, attempt, true);
  }
}
