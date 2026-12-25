import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { classify, routeTask, type Category } from "../src/router/route.ts";
import { history, storageRoot } from "../src/storage/database.ts";
import { seed } from "./helpers/routing-history.ts";

// Stand-in identities only. No access checks or provider calls.
const providers = ["codex", "claude"] as const;
const pool = {
  providers: providers.map(id => ({ id, access: { eligible: true, reason: "synthetic" } })),
  preference: undefined, projectDefault: undefined, routing: "advisory" as const,
};

function train() {
  history(db => {
    function add(category: Category, runs: number, wins: [number, number], tokens = [100, 100]) {
      for (const [index, provider] of providers.entries()) {
        for (let i = 0; i < runs; i++) {
          const id = `${category}-${provider}-${i}`;
          seed(db, id, { category, provider, verdict: i < wins[index]! ? "passed" : "failed", input: tokens[index]! });
          if (category === "ui" && index === 0 && i < 4) {
            db.prepare("INSERT INTO attempts VALUES (?, 2, 'captured', 'repair', 50, 20, 0)").run(id);
          }
        }
      }
    }
    add("logic", 10, [7, 10]);
    add("ui", 10, [8, 8]);
    add("docs", 10, [9, 9], [100, 70]);
    add("mixed", 3, [1, 3]);
  });
}

// Freeze decisions before scoring either policy. Held-out outcomes never enter SQLite.
const tasks = ["Fix reload", "Fix API validation", "Style button", "Update README", "Fix button and storage"];
function choices(mode: "rules" | "history") {
  return tasks.map(task => routeTask(classify(task), pool, undefined, mode).choice.id);
}

const home = mkdtempSync(join(tmpdir(), "orvia-eval-"));
process.env.HOME = home;
try {
  assert.equal(storageRoot(), join(home, ".orvia"));
  train();
  const baseline = choices("rules");
  const routed = choices("history");
  assert.deepEqual(baseline, tasks.map(() => providers[0]));
  assert.deepEqual(routed, [providers[1], providers[1], providers[1], providers[1], providers[0]]);

  // Each pair gives the first and second provider's synthetic outcome on the same task.
  type Outcome = [verified: 0 | 1, attempts: number, tokens: number, ms: number];
  const heldOut: [Outcome, Outcome][] = [
    [[0, 1, 100, 900], [1, 1, 110, 1000]],
    [[1, 1, 120, 800], [0, 1, 150, 1200]], // reversal
    [[1, 2, 180, 1800], [1, 1, 110, 900]],
    [[1, 1, 100, 900], [1, 1, 70, 800]],
    [[1, 1, 100, 800], [1, 1, 80, 700]],
  ];
  function score(ids: typeof baseline) {
    let fixes = 0, attempts = 0, tokens = 0, ms = 0;
    for (const [i, id] of ids.entries()) {
      const [passed, count, usage, time] = heldOut[i]![id === providers[0] ? 0 : 1];
      fixes += passed;
      attempts += count;
      tokens += usage;
      ms += time;
    }
    return { fixes, attemptsPerFix: attempts / fixes, tokens, ms, spend: "unknown" };
  }
  const results = { rules: score(baseline), history: score(routed) };
  console.log("Five synthetic held-out tasks. Regression checks only.");
  console.table(results);
  assert.deepEqual(results.rules, { fixes: 4, attemptsPerFix: 1.5, tokens: 600, ms: 5200, spend: "unknown" });
  assert.deepEqual(results.history, { fixes: 4, attemptsPerFix: 1.25, tokens: 540, ms: 4700, spend: "unknown" });
} finally {
  rmSync(home, { recursive: true, force: true });
}
