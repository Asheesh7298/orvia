import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { blocked, providerId, type Access, type ProviderId } from "../providers/adapter.ts";
import { adapters } from "../providers/index.ts";
import { storageRoot } from "../storage/runs.ts";

const category = z.enum(["ui", "logic", "docs", "mixed"]);
export type Category = z.infer<typeof category>;

export function classify(description: string): Category {
  const docs = /\b(docs?|documentation|readme|markdown|changelog|mdx?)\b/i.test(description);
  const ui = /\b(ui|layout|styles?|css|scss|html|buttons?|colors?|jsx|tsx|components?|responsive|frontend)\b/i.test(description);
  const logic = /\b(api|backend|logic|database|storage|persist\w*|reload|validation|algorithm|functions?|server)\b/i.test(description);
  if (Number(docs) + Number(ui) + Number(logic) > 1) return "mixed";
  if (docs) return "docs";
  return ui ? "ui" : "logic";
}

const configSchema = z.strictObject({
  order: z.array(providerId).min(1).refine(ids => new Set(ids).size === ids.length)
    .default(providerId.options),
  preferences: z.partialRecord(category, providerId).default({}),
  quotaBlocked: z.array(providerId).default([]),
});
const projectSchema = z.strictObject({ defaultProvider: providerId.optional() });

function readConfig<T>(path: string, schema: z.ZodType<T>): T {
  try {
    return schema.parse(existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {});
  } catch {
    throw new Error(`Invalid routing configuration at ${path}. Check the keys and provider names.`);
  }
}

export type Candidate = { id: ProviderId; access: Access };

export function candidates(repo: string, kind: Category, only?: ProviderId) {
  const config = readConfig(join(storageRoot(), "config.json"), configSchema);
  const project = readConfig(join(repo, ".orvia.json"), projectSchema);
  const order = only ? [only] : [...new Set([...config.order, ...providerId.options])];
  const providers = order.map((id) => {
    if (!config.order.includes(id)) return { id, access: blocked("disabled in local order") };
    if (config.quotaBlocked.includes(id)) return { id, access: blocked("quota blocked locally") };
    return { id, access: adapters[id].detect() };
  });
  return { providers, preference: config.preferences[kind], projectDefault: project.defaultProvider };
}

export function choose(
  providers: Candidate[], requested?: ProviderId, preference?: ProviderId, projectDefault?: ProviderId,
) {
  if (requested) {
    const choice = providers.find(p => p.id === requested);
    if (!choice?.access.eligible) {
      throw new Error(`${requested} unavailable: ${choice?.access.reason ?? "missing"}`);
    }
    return { ...choice, reason: "explicit provider request" };
  }
  const eligible = providers.filter(p => p.access.eligible);
  const preferred = eligible.find(p => p.id === preference);
  if (preferred) return { ...preferred, reason: "task category preference" };
  const fallback = eligible.find(p => p.id === projectDefault);
  if (fallback) return { ...fallback, reason: "project default" };
  if (eligible[0]) return { ...eligible[0], reason: "first eligible in configured order" };
  throw new Error("No eligible provider. Check login status, local settings and quota.");
}
