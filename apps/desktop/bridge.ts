import { z } from "zod";
import type { GitHubRequest, GitHubResult } from "./github.ts";

export const accountRequest = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status") }),
  z.strictObject({ action: z.literal("send"), email: z.email().max(254) }),
  z.strictObject({ action: z.literal("verify"), email: z.email().max(254), token: z.string().regex(/^\d{6,10}$/) }),
  z.strictObject({ action: z.literal("social"), provider: z.enum(["google", "github"]) }),
  z.strictObject({ action: z.literal("cancel") }),
  z.strictObject({ action: z.literal("signOut") }),
]);
export type AccountRequest = z.infer<typeof accountRequest>;
export type Profile = { id: string; name: string; email: string };
export type AccountState = {
  mode: "demo" | "local" | "hosted" | "invalid";
  profile: Profile | null;
  error?: string;
};

export type Folder = { name: string; path: string };
export type ProviderStatus = { eligible: boolean; reason: string };
export type ProviderReport = Record<"codex" | "claude" | "gemini", ProviderStatus>;

export interface DesktopBridge {
  launchTask(request: { task: string; provider: keyof ProviderReport }): Promise<string>;
  github(request: GitHubRequest): Promise<GitHubResult>;
  account(request: AccountRequest): Promise<AccountState>;
  onSignedOut(callback: () => void): () => void;
  chooseFolder(): Promise<Folder | null>;
  checkProviders(): Promise<ProviderReport>;
}

declare global {
  interface Window {
    orvia?: DesktopBridge;
  }
}
