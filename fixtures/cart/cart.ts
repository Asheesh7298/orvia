export type CartItem = {
  id: string;
  quantity: number;
  priceCents: number;
};

type CartStorage = Pick<Storage, "getItem" | "setItem">;

export function loadCart(storage: CartStorage): CartItem[] {
  return JSON.parse(storage.getItem("cart") ?? "[]");
}

export function removeItem(storage: CartStorage, id: string): CartItem[] {
  const items = loadCart(storage);
  const remaining = items.filter((item) => item.id !== id);
  storage.setItem("cart", JSON.stringify(items));
  return remaining;
}
