import { web } from "@e2e-dev/web";
import type { E2EConfig } from "e2e";

export default {
  projectId: "orvia.cart",
  tests: ["cart.e2e.ts"],
  workers: 1,
  retries: 0,
  actionTimeout: 4000,
  assertionTimeout: 1500,
  targets: [{
    name: "chromium",
    engine: web(),
    app: {
      url: "http://127.0.0.1:4271",
      command: { executable: "node", args: ["server.ts"] },
    },
  }],
} satisfies E2EConfig;
