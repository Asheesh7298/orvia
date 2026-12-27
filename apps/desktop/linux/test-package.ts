import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "orvia-installed-"));
try {
  const archive = process.argv[2];
  if (!archive) throw new Error("Pass the path to the Orvia .deb file.");
  const contents = execFileSync("dpkg-deb", ["--contents", archive], { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });
  if (!/^-rwsr-xr-x\s+root\/root\s+.* \.\/opt\/orvia\/chrome-sandbox$/m.test(contents)) {
    throw new Error("Expected root:root mode 4755 on the Chromium sandbox helper.");
  }
  execFileSync("dpkg-deb", ["--extract", archive, root]);
  const env: NodeJS.ProcessEnv = { ...process.env, ORVIA_TEST_BINARY: join(root, "usr/bin/orvia") };
  delete env.ELECTRON_RUN_AS_NODE;
  execFileSync("pnpm", ["exec", "playwright", "test", "--config", "apps/desktop/electron.config.ts",
    "workspace.electron.ts"], { env, stdio: "inherit" });
} finally {
  rmSync(root, { recursive: true, force: true });
}
