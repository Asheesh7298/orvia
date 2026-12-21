import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { stripTypeScriptTypes } from "node:module";

const root = new URL("../../fixtures/cart/", import.meta.url);
const read = (file: string) => readFileSync(new URL(file, root), "utf8");
const files = new Map([
  ["/", read("index.html")],
  ["/main.ts", stripTypeScriptTypes(read("main.ts"))],
  ["/cart.ts", stripTypeScriptTypes(read("cart.ts"))],
]);

createServer((req, res) => {
  const path = req.url ?? "";
  const body = files.get(path);
  if (body === undefined) return res.writeHead(404).end();
  const type = path === "/" ? "text/html" : "text/javascript";
  res.writeHead(200, { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
}).listen(4271, "127.0.0.1");
