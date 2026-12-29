import type { IssueDraft } from "../github";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { projects, work, type Agent, type Project, type Work } from "./data";

export const pages = ["Overview", "Inbox", "My tasks", "Pull requests", "Analytics", "Agents", "Settings",
  ...(window.orvia ? ["GitHub", "Runs"] as const : []),
] as const;
export type Page = typeof pages[number];
export type Dialog = "New task" | "New project" | "Search" | "Keyboard shortcuts" | "Reset workspace";
type Session = {
  projects: Project[];
  work: Work[];
  read: string[];
  theme: "dark" | "light";
  name: string;
  collapsed: boolean;
  defaultAgent: Agent;
};
const initial: Session = { projects, work, read: [], theme: "dark", name: "Asheesh Kumar", collapsed: false, defaultAgent: "Codex" };

export const useSession = create<Session & {
  update: (patch: Partial<Session>) => void;
  edit: (id: string, patch: Partial<Work>) => void;
  reset: (name?: string) => void;
}>()(persist(set => ({
  ...initial,
  update: patch => set(patch),
  edit: (id, patch) => set(state => ({
    work: state.work.map(item => item.id === id ? { ...item, ...patch } : item),
  })),
  reset: (name = initial.name) => set({ ...initial, name }),
}), {
  name: "orvia-preview-v2",
  storage: createJSONStorage(() => sessionStorage),
}));

export const useOverlay = create<{
  dialog: Dialog | null;
  issueDraft: IssueDraft | null;
  show: (dialog: Dialog | null) => void;
  startIssue: (issueDraft: IssueDraft) => void;
}>(set => ({
  dialog: null, issueDraft: null,
  show: dialog => set({ dialog, issueDraft: null }),
  startIssue: issueDraft => set({ dialog: "New task", issueDraft }),
}));

export function route() {
  const [, kind, id] = location.hash.split("/");
  const page = pages.find(value => slug(value) === kind) ?? "Overview";
  return { kind, id, page };
}

export const slug = (name: string) => name.toLowerCase().replaceAll(" ", "-");
export const itemUrl = (item: Work) => "#/work/" + item.id;
export const projectUrl = (project: Project) => "#/project/" + project.id;
export const pageUrl = (page: Page) => "#/" + slug(page);
