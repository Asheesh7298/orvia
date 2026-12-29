import type { UsageGroup } from "../../src/storage/usage.ts";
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

export const taskProvider = z.enum(["codex", "claude", "gemini", "auto"]);
export type TaskProvider = z.infer<typeof taskProvider>;
export type SetupReport = {
  git: "ready" | "missing" | "unavailable";
  docker: "ready" | "missing" | "unavailable";
  agents: (ProviderStatus & { id: keyof ProviderReport })[];
};
export type RecentRepository = { id: string; path: string };

export type RunSummary = {
  id: string;
  provider: string;
  started: string;
  state: string;
  elapsed: number | null;
  verification: string;
  patch: string | null;
};

export type VerificationReport = {
  verdict: string;
  elapsed: number;
  checkedAt: string | null;
  target: string | null;
  match: "current" | "changed" | "unknown";
  checks: { name: string; status: string; detail: string }[];
  screenshots?: string[];
};

export type RunReview = {
  source: { repository: string; branch: string; base: string } | null;
  attempt: number;
  diff: string;
  truncated: boolean;
  target: "cart" | "repository" | null;
  digest: string | null;
  reports: VerificationReport[];
  publication: { repository: string; branch: string; number: number | null } | null;
  change: "apply" | "rollback" | null;
};

export type ExportResult = "saved" | "cancelled" | "changed" | "exists" | "destination";

export interface DesktopBridge {
  publishPatch(id: string, digest: string, title: string): Promise<RunReview | null>;
  changePatch(id: string, digest: string, action: "apply" | "rollback"): Promise<RunReview | null>;
  exportPatch(id: string, digest: string): Promise<ExportResult>;
  verifyPatch(id: string, digest: string): Promise<RunReview>;
  reviewRun(id: string): Promise<RunReview>;
  usage(): Promise<UsageGroup[]>;
  recentRuns(): Promise<{ runs: RunSummary[]; cancellable: string | null }>;
  cancelRun(id: string): Promise<boolean>;
  checkSetup(provider: TaskProvider): Promise<SetupReport>;
  recentRepositories(): Promise<RecentRepository[]>;
  launchTask(request: { task: string; provider: TaskProvider; recentRunId?: string; issue?: { repository: string; number: number } }): Promise<string>;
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
