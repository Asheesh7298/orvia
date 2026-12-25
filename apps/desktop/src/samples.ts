import type { Work } from "./data";

type FileChange = [name: string, before: string, after: string];

const patches: Record<string, FileChange[]> = {
  routing: [
    ["src/router/route.ts", "return eligible[0];", "const advice = recommend(samples);\nreturn eligible.find(p => p.id === advice.id) ?? eligible[0];"],
    ["tests/router.test.ts", "", "expect(recommend([]).id).toBeUndefined();"],
  ],
  theme: [
    ["src/theme.css", "color-scheme: light;", "color-scheme: light dark;"],
    ["src/theme.ts", "const theme = 'light';", "const theme = preferences.theme ?? 'system';"],
  ],
  limits: [["src/middleware.ts", "return next();", "if (limited) return retryAfter(60);\nreturn next();"]],
  cache: [
    ["src/providers.ts", "return probe(provider);", "const value = cached(provider);\nreturn value ?? probe(provider);"],
    ["tests/providers.test.ts", "", "expect(cached('unknown')).toBeUndefined();"],
  ],
  spacing: [["src/Button.tsx", "const size = compact ? 14 : 18;", "const size = 18;"]],
  auth: [["src/refresh.ts", "return token;", "await revoke(previous);\nreturn token;"]],
  quick: [["README.md", "pnpm install", "pnpm install --frozen-lockfile\npnpm dev"]],
  args: [["src/cli.ts", "start(options);", "start(validate(options));"]],
  demo: [["package.json", "", '"demo": "node src/demo.ts"']],
  docs: [["api.md", "", "GET /v1/projects"]],
};

export function changes(item: Work): FileChange[] {
  return patches[item.id] ?? [["task.md", "", "# " + item.title + "\n" + item.description]];
}

export function checkResult(item: Work) {
  return item.pr?.checks ?? (item.stage === "Done" || item.stage === "In review" ? "Passed" : "Pending");
}

export function reply(item: Work, message: string) {
  if (/test|check|verify/i.test(message)) return "Sample checks for " + item.branch + " · " + checkResult(item) + ". Open Checks for details.";
  if (/file|diff|change/i.test(message)) return "The sample patch covers " + changes(item).map(([path]) => path).join(", ") + ". Review it in Changes.";
  return "Saved your note in this demo session. Ask about files or checks to explore the sample results.";
}
