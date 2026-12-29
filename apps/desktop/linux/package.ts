import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

if (process.platform !== "linux" || process.arch !== "x64") {
  throw new Error("Build the amd64 package on x86-64 Linux.");
}

const version = "0.1.0~preview14";
const output = resolve("dist", "orvia_" + version + "_amd64.deb");
const root = mkdtempSync(join(tmpdir(), "orvia-deb-"));
const runtime = join(root, "opt/orvia");
const app = join(runtime, "resources/app");
const require = createRequire(import.meta.url);

try {
  const electron = dirname(require("electron"));
  cpSync(electron, runtime, {
    recursive: true,
    filter: path => path !== join(electron, "resources/default_app.asar"),
  });
  renameSync(join(runtime, "electron"), join(runtime, "orvia"));
  mkdirSync(app, { recursive: true });
  writeFileSync(join(app, "package.json"), JSON.stringify({
    name: "orvia", version: version.replace("~", "-"), productName: "Orvia", type: "module", main: "dist/apps/desktop/electron/main.js",
  }));
  // Compile directly into the package so stale files from local builds stay out.
  execFileSync("pnpm", ["exec", "tsc", "-p", "apps/desktop/linux", "--outDir", join(app, "dist")],
    { stdio: "inherit" });
  cpSync("apps/desktop/dist", join(app, "apps/desktop/dist"), { recursive: true });

  cpSync("fixtures/cart/cart.ts", join(app, "dist/fixtures/cart/cart.ts"));
  const auth = realpathSync("node_modules/@supabase/auth-js");
  const tslib = dirname(require.resolve("tslib/package.json", { paths: [auth] }));
  for (const [name, path] of Object.entries({ "@supabase/auth-js": auth, tslib, zod: realpathSync("node_modules/zod") })) {
    cpSync(path, join(app, "node_modules", name), { recursive: true });
  }

  const docs = join(root, "usr/share/doc/orvia");
  mkdirSync(docs, { recursive: true });
  cpSync("LICENSE", join(docs, "copyright"));
  for (const name of ["react", "react-dom", "zustand", "lucide-react", "@fontsource-variable/geist",
    "@fontsource-variable/geist-mono"]) {
    cpSync(join("node_modules", name, "LICENSE"), join(docs, name.replace("/", "-") + ".LICENSE"));
  }
  mkdirSync(join(root, "usr/bin"), { recursive: true });
  writeFileSync(join(root, "usr/bin/orvia"), `#!/bin/sh
unset ELECTRON_RUN_AS_NODE
exec "\${0%/*}/../../opt/orvia/orvia" "$@"
`, { mode: 0o755 });
  cpSync("apps/desktop/src/mark.svg", join(root, "usr/share/icons/hicolor/scalable/apps/orvia.svg"));
  cpSync("apps/desktop/linux/orvia.desktop", join(root, "usr/share/applications/orvia.desktop"));
  mkdirSync(join(root, "DEBIAN"));
  writeFileSync(join(root, "DEBIAN/control"), `Package: orvia
Version: ${version}
Architecture: amd64
Section: devel
Priority: optional
Maintainer: Orvia contributors <Asheesh7298@users.noreply.github.com>
Homepage: https://github.com/Asheesh7298/orvia
Depends: git, libgtk-3-0, libnss3, libasound2, libgbm1, libx11-6, libdrm2, libxkbcommon0, libxrandr2, libxcomposite1, libxdamage1, libxfixes3, libatk-bridge2.0-0, libcups2, libdbus-1-3
Description: Desktop workspace for coding agents and patch review
`);
  mkdirSync(dirname(output), { recursive: true });
  execFileSync("chmod", ["-R", "u=rwX,go=rX", root]);
  // Chromium needs this root-owned helper when the desktop restricts user namespaces.
  chmodSync(join(runtime, "chrome-sandbox"), 0o4755);
  execFileSync("dpkg-deb", ["--root-owner-group", "-Zgzip", "-z3", "--build", root, output], { stdio: "inherit" });
} finally {
  rmSync(root, { recursive: true, force: true });
}
