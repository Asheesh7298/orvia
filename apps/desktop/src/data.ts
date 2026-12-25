export const agents = ["Codex", "Claude", "Gemini"] as const;
export type Agent = typeof agents[number];
export type Project = { id: string; name: string; color: string; folder?: string };
export const projects: Project[] = [
  { id: "orvia", name: "Orvia", color: "orange" },
  { id: "prism", name: "Prism UI", color: "purple" },
  { id: "relay", name: "Relay API", color: "green" },
  { id: "atlas", name: "Atlas Docs", color: "blue" },
];

export const stages = ["Want to work", "Queued", "Running", "In review", "Done"] as const;
export type Stage = typeof stages[number];
export type Work = {
  id: string;
  title: string;
  project: string;
  stage: Stage;
  description: string;
  branch: string;
  agent?: Agent;
  tokens?: number;
  saved?: boolean;
  issue?: number;
  pr?: {
    number: number;
    author: string;
    review: "Review requested" | "Changes requested" | "Approved" | "Draft" | "Merged";
    checks: "Passed" | "Failed" | "Pending";
    time: string;
  };
  messages?: { text: string; answer: string }[];
  decision?: "Accepted" | "Rejected" | undefined;
};

export function isActive(w: Work) {
  return !w.pr && !w.issue && w.stage !== "Want to work" && w.stage !== "Done";
}

export const work: Work[] = [
  {
    id: "routing", project: "orvia", title: "Optimize agent routing", branch: "feat/smart-routing",
    stage: "Running", agent: "Codex", tokens: 4280,
    description: "Compare verified outcomes before choosing an agent. Fall back to project defaults when data is sparse.",
  },
  {
    id: "theme", project: "prism", title: "Add dark mode support", branch: "feat/dark-mode",
    stage: "In review", agent: "Claude", tokens: 6810,
    description: "Respect the system color scheme and let people choose a different theme for the component library.",
  },
  {
    id: "limits", project: "relay", title: "Fix rate limit middleware", branch: "fix/rate-limit",
    stage: "Queued", agent: "Gemini",
    description: "Return a retry interval when a client reaches the request limit.",
  },
  {
    id: "cache", project: "orvia", title: "Cache provider availability checks", branch: "perf/provider-cache",
    stage: "In review", description: "Reuse recent provider checks for consecutive routing previews.",
    pr: { number: 128, author: "Maya Chen", review: "Review requested", checks: "Passed", time: "8m ago" },
  },
  {
    id: "spacing", project: "prism", title: "Refactor button variants", branch: "refactor/button-variants",
    stage: "Running", description: "Unify icon sizing across outline and filled buttons. Check the compact variant.",
    pr: { number: 84, author: "Asheesh Kumar", review: "Changes requested", checks: "Failed", time: "34m ago" },
  },
  {
    id: "auth", project: "relay", title: "Add refresh token rotation", branch: "feat/token-rotation",
    stage: "In review", description: "Invalidate the previous token after a successful refresh.",
    pr: { number: 216, author: "Liam Park", review: "Approved", checks: "Passed", time: "1h ago" },
  },
  {
    id: "quick", project: "atlas", title: "Update quickstart guide", branch: "docs/quickstart",
    stage: "In review", description: "Include a complete usage example in the setup guide.",
    pr: { number: 42, author: "Riya Patel", review: "Review requested", checks: "Pending", time: "2h ago" },
  },
  {
    id: "args", project: "orvia", title: "Validate CLI arguments", branch: "fix/cli-args",
    stage: "Done", description: "Report unsupported values before starting a run.",
    pr: { number: 125, author: "Asheesh Kumar", review: "Merged", checks: "Passed", time: "3h ago" },
  },
  {
    id: "traces", project: "orvia", title: "Export routing traces", branch: "feat/export",
    stage: "Want to work", issue: 130, saved: true, description: "Provide a local, redacted export of each routing decision.",
  },
  {
    id: "focus", project: "prism", title: "Improve keyboard focus styles", branch: "fix/focus",
    stage: "Want to work", issue: 89, description: "Make keyboard focus visible in nested menus.",
  },
  {
    id: "demo", project: "orvia", title: "Add offline demo", branch: "feat/demo",
    stage: "Done", description: "Replay a saved verification report without calling a provider.", agent: "Codex", tokens: 7900,
  },
  {
    id: "docs", project: "atlas", title: "Document the API", branch: "docs/api",
    stage: "Done", description: "Add request examples to each API endpoint.", agent: "Gemini", tokens: 3250,
  },
  {
    id: "timing", project: "relay", title: "Log request duration", branch: "feat/request-time",
    stage: "Want to work", description: "Add elapsed milliseconds to the response log.", agent: "Claude",
  },
];

export function needsAttention(item: Work) {
  return item.pr && ["Review requested", "Changes requested"].includes(item.pr.review);
}
