import { existsSync, readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { PatchRejected, withCart } from "../src/verify/cart.ts";

const reference = readFileSync("evaluators/cart/reference.patch", "utf8");
const original = readFileSync("fixtures/cart/cart.ts", "utf8");

it("checks a fresh copy for each patch and leaves the original alone", async () => {
  const copies: string[] = [];
  for (const patch of [reference, null, reference]) {
    await withCart(patch, async file => {
      copies.push(file);
      const source = readFileSync(file, "utf8");
      expect(source).toBe(patch ? original.replace("stringify(items)", "stringify(remaining)") : original);
    });
  }
  expect(new Set(copies).size).toBe(3);
  expect(copies.some(file => existsSync(file))).toBe(false);
  expect(readFileSync("fixtures/cart/cart.ts", "utf8")).toBe(original);
});

it.each([
  ["empty", ""],
  ["malformed", "just text"],
  ["wrong base", reference.replace("stringify(items)", "stringify(missing)")],
  ["outside cart", reference.replaceAll("cart.ts", "../other.ts")],
  ["mode change", "diff --git a/cart.ts b/cart.ts\nold mode 100644\nnew mode 100755\n"],
  ["evaluator edit", reference + reference.replaceAll("cart.ts", "evaluators/cart/cart.test.ts")],
  ["new file", reference + "diff --git a/script b/script\nnew file mode 100644\n--- /dev/null\n+++ b/script\n@@ -0,0 +1 @@\n+extra\n"],
])("rejects %s before starting any checks", async (_, patch) => {
  const check = vi.fn();
  await expect(withCart(patch, check)).rejects.toBeInstanceOf(PatchRejected);
  expect(check).not.toHaveBeenCalled();
});
