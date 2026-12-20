import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { context } from "../src/router/context.ts";
import { git, sampleRepo } from "./repository.ts";

it("ranks named paths before search matches and filters ignored and sensitive files", () => {
  const home = mkdtempSync(join(tmpdir(), "orvia-paths-"));
  try {
    const repo = sampleRepo(home);
    writeFileSync(join(repo, ".env"), "SECRET");
    git(repo, "add", ".env");
    writeFileSync(join(home, "rg"), `#!${process.execPath}
      process.stdout.write(["./remove.txt", "./ignored.txt", "./.env", ""].join("\\0"));
    `, { mode: 0o700 });
    vi.stubEnv("PATH", home + ":" + process.env.PATH);
    expect(context(repo, "Fix value.txt")).toEqual({
      paths: ["value.txt", "remove.txt"], search: "paths + ripgrep",
    });
    writeFileSync(join(home, "rg"), `#!${process.execPath}\nprocess.exit(2);`);
    expect(context(repo, "Fix value.txt").paths).toEqual(["value.txt"]);
    for (let i = 0; i < 8; i++) writeFileSync(join(repo, `cart-${i}.ts`), "");
    git(repo, "add", ".");
    expect(context(repo, "Fix cart").paths).toHaveLength(6);
  } finally {
    vi.unstubAllEnvs();
    rmSync(home, { recursive: true, force: true });
  }
});
