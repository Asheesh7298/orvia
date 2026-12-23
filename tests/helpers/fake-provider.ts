#!/usr/bin/env node
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const file = (name: string) => join(homedir(), name);
const scenario = readFileSync(file("scenario"), "utf8");
const args = process.argv.slice(2);
const print = (value: unknown) => console.log(JSON.stringify(value));
if (args.includes("auth")) {
  print({ loggedIn: true, authMethod: scenario === "api" ? "api_key" : "claude.ai", apiProvider: "firstParty" });
} else if (args[0] === "usage") {
  print({ status: "SUCCESS", response: scenario === "empty" ? "Gemini 0% left" : "Gemini 80% left" });
} else if (args[0] === "models") {
  console.log("other-model\ngemini-pro-orchestrator    Orchestrator\ngemini-test    Gemini Test");
} else {
  const input = readFileSync(0, "utf8");
  appendFileSync(file("calls"), JSON.stringify({ args, input }) + "\n");
  if (process.env.ANTHROPIC_API_KEY || process.env.GEMINI_API_KEY) process.exit(2);
  if (scenario === "cart") {
    if (args.includes("-p") && input.includes("index.html")) {
      const html = readFileSync("index.html", "utf8");
      writeFileSync("index.html", html.replace("Your cart is empty.", "Your cart is empty. Add a product to start."));
    } else if (args.includes("gemini-test") && JSON.parse(input).message.content.includes("quantity.ts")) {
      const source = readFileSync("quantity.ts", "utf8");
      writeFileSync("quantity.ts", source.replace("return qty - 1", "return Math.max(0, qty - 1)"));
    } else {
      process.exit(2);
    }
  } else {
    writeFileSync("value.txt", "edited\n");
  }
  if (scenario === "malformed") console.log("SECRET broken output");
  else if (scenario === "quota") print({ type: "result", is_error: true, error: "SECRET quota exceeded" });
  else if (args.includes("-p")) {
    print({ type: "result", subtype: "success", is_error: false, usage: { input_tokens: 21, output_tokens: 0 } });
  } else {
    print({ event: "result", result: { status: "SUCCESS", response: "SECRET" } });
  }
}
