import { expect, it } from "vitest";
import { loadCart, removeItem } from "../../fixtures/cart/cart.ts";

const pen = { id: "pen", quantity: 2, priceCents: 100 };
const book = { id: "book", quantity: 1, priceCents: 500 };

function storage() {
  const values = new Map([["cart", JSON.stringify([pen, book])]]);
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
}

it("removes only the requested product and preserves quantities and prices", () => {
  expect(removeItem(storage(), "book")).toEqual([pen]);
  expect(removeItem(storage(), "pen")).toEqual([book]);
});

it("leaves the stored cart intact for an unknown product", () => {
  const data = storage();
  expect(removeItem(data, "unknown")).toEqual([pen, book]);
  expect(loadCart(data)).toEqual([pen, book]);
});
