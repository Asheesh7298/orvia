import type { Adapter, ProviderId } from "./adapter.ts";
import { claude } from "./claude.ts";
import { codex } from "./codex.ts";
import { gemini } from "./gemini.ts";

export const adapters: Record<ProviderId, Adapter> = { codex, claude, gemini };
