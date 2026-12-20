import { spawnSync } from "node:child_process";
import { git } from "../runner/checkout.ts";

const common = new Set(["and", "the", "for", "this", "with", "fix", "add", "update", "from", "after", "when"]);

function contentMatches(repo: string, terms: string[]) {
  if (!terms.length) return new Set<string>();
  const search = spawnSync("rg", [
    "--no-config", "-ilF", "--null", "--max-filesize", "512K",
    ...terms.flatMap(term => ["-e", term]), "--", ".",
  ], {
    cwd: repo, encoding: "utf8", timeout: 3000, killSignal: "SIGKILL",
    maxBuffer: 1024 * 1024, stdio: ["ignore", "pipe", "ignore"],
  });
  if (search.error || (search.status !== 0 && search.status !== 1)) return null;
  return new Set(search.stdout.split("\0").map(path => path.replace(/^\.\//, "")));
}

export function context(repo: string, description: string) {
  const task = description.toLowerCase();
  const words = task.replace(/\.[a-z0-9]+\b/g, " ").match(/[a-z0-9_]{3,40}/g) ?? [];
  const terms = [...new Set(words.filter(word => !common.has(word)))].slice(0, 8);
  const matches = contentMatches(repo, terms);
  const ranked = [];
  for (const path of git(repo, "ls-files", "-z").split("\0")) {
    if (!path || path.length > 160 || /[\x00-\x1f\x7f]/.test(path)) continue;
    if (/(^|\/)(\.env\b|\.orvia|evaluators\/|node_modules\/)|\.(pem|key|patch)$/i.test(path)) continue;
    const name = path.toLowerCase();
    const exact = task.includes(name) ? 100 : 0;
    const score = exact + terms.filter(word => name.includes(word)).length * 2 + Number(matches?.has(path) ?? false);
    if (score > 0) ranked.push({ path, score });
  }
  // Git supplies paths in a stable order. Keep that order on ties.
  const paths = ranked.sort((a, b) => b.score - a.score).slice(0, 6).map(item => item.path);
  return { paths, search: matches ? "paths + ripgrep" : "paths only (ripgrep unavailable or limited)" };
}
