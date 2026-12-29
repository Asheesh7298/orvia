import { existsSync } from "node:fs";
import { parentPort } from "node:worker_threads";
import { recoverIfIdle } from "../../../src/storage/active.ts";
import { history, historyPath } from "../../../src/storage/database.ts";
import { liveUsage } from "../../../src/storage/usage.ts";

if (existsSync(historyPath())) {
  recoverIfIdle();
  parentPort!.postMessage(history(liveUsage));
} else {
  parentPort!.postMessage([]);
}
