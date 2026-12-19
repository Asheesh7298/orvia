import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { Provider } from "../types.ts";

export const fixtureName = z.enum(["reference", "incomplete"]);

export function fixtureProvider(name: z.infer<typeof fixtureName>): Provider {
  return {
    async run() {
      const file = new URL(`../../evaluators/cart/${name}.patch`, import.meta.url);
      const patch = await readFile(file, "utf8");
      if (!patch.trim()) throw new Error(`Empty patch for fixture ${name}`);
      return { provider: `fixture:${name}`, mode: "simulated", patch };
    },
  };
}
