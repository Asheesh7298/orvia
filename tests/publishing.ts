import { join } from "node:path";
import { symlinkSync, writeFileSync } from "node:fs";
import { git } from "./repository.ts";

// Route only the fixture GitHub URL to a real, disposable bare repository.
export function publishingFixture(home: string, repo: string) {
  const remote = join(home, "remote.git");
  git(home, "init", "--bare", "--quiet", remote);
  git(repo, "push", "-q", remote, "HEAD");
  git(repo, "remote", "add", "origin", "https://github.com/example/project.git");
  git(repo, "config", "user.name", "Fixture");
  git(repo, "config", "user.email", "fixture@example.invalid");
  writeFileSync(join(home, "git.cjs"), `#!${process.execPath}
    const args = process.argv.slice(2).map(arg =>
      arg === "https://github.com/example/project.git" ? ${JSON.stringify(remote)} : arg);
    if (args.some(arg => arg.startsWith("https:"))) process.exit(2);
    const child = require("node:child_process").spawnSync("/usr/bin/git", args, { stdio: "inherit" });
    process.exit(child.status ?? 1);
  `, { mode: 0o700 });
  writeFileSync(join(home, "gh.cjs"), `#!${process.execPath}
    const fs = require("node:fs");
    const endpoint = process.argv[5];
    if (endpoint === "user") console.log("fixture");
    else if (endpoint === "repos/example/project") {
      console.log(JSON.stringify({ full_name: "example/project", private: true, permissions: { push: true } }));
    } else if (endpoint === "repos/example/project/pulls") {
      if (!process.argv.includes("POST")) process.exit(2);
      const body = JSON.parse(fs.readFileSync(0, "utf8"));
      fs.writeFileSync(${JSON.stringify(join(home, "request.json"))}, JSON.stringify(body), { flag: "wx" });
      const sha = require("node:child_process").execFileSync("/usr/bin/git",
        ["rev-parse", "refs/heads/" + body.head], { cwd: ${JSON.stringify(remote)}, encoding: "utf8" }).trim();
      console.log(JSON.stringify({ number: 42, head: { sha }, draft: body.draft }));
    } else process.exit(2);
  `, { mode: 0o700 });
  symlinkSync("git.cjs", join(home, "git"));
  symlinkSync("gh.cjs", join(home, "gh"));
  return remote;
}
