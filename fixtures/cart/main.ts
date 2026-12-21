import { loadCart, removeItem, type CartItem } from "./cart.ts";

const initial: CartItem[] = [
  { id: "pen", quantity: 2, priceCents: 100 },
  { id: "book", quantity: 1, priceCents: 500 },
];
const names: Record<string, string> = { pen: "Ink pen", book: "Notebook" };
const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

function render(items: CartItem[]) {
  const list = document.querySelector("ul")!;
  list.replaceChildren();
  document.querySelector("p")!.hidden = items.length !== 0;
  let total = 0;
  for (const item of items) {
    const name = names[item.id] ?? item.id;
    const row = document.createElement("li");
    const label = document.createElement("strong");
    label.textContent = name;
    const quantity = document.createElement("span");
    quantity.textContent = `Qty ${item.quantity}`;
    const price = item.quantity * item.priceCents;
    total += price;
    const button = document.createElement("button");
    button.textContent = "Remove";
    button.setAttribute("aria-label", `Remove ${name}`);
    button.onclick = () => render(removeItem(localStorage, item.id));
    row.append(label, quantity, money(price), button);
    list.append(row);
  }
  document.querySelector("output")!.value = money(total);
}

// An explicitly saved empty array must stay empty on reload.
if (localStorage.getItem("cart") === null) localStorage.setItem("cart", JSON.stringify(initial));
render(loadCart(localStorage));
