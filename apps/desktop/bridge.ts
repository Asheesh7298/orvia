export type Folder = { name: string; path: string };
export type ProviderStatus = { eligible: boolean; reason: string };
export type ProviderReport = Record<"codex" | "claude" | "gemini", ProviderStatus>;

export interface DesktopBridge {
  chooseFolder(): Promise<Folder | null>;
  checkProviders(): Promise<ProviderReport>;
}

declare global {
  interface Window {
    orvia?: DesktopBridge;
  }
}
