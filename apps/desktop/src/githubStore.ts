import { create } from "zustand";
import type { GitHubRequest, GitHubResult, Repository } from "../github";

type State = {
  login: string;
  repos: Repository[];
  more: boolean;
  selected: Repository | null;
  busy: boolean;
  error: string;
};

const initial: State = { login: "", repos: [], more: false, selected: null, busy: false, error: "" };
// Keep repository names and the selected account out of the persisted demo workspace.
export const useGitHub = create<State>(() => initial);

export function clearGitHub(message = "") {
  useGitHub.setState({ ...initial, error: message });
}

export async function github(input: GitHubRequest): Promise<GitHubResult> {
  try {
    return await window.orvia!.github(input);
  } catch {
    return { type: "error", message: "Couldn’t reach GitHub. Try again." };
  }
}

export async function manageGitHub(action: "connect" | "moreRepos" | "disconnect") {
  if (useGitHub.getState().busy) return;
  useGitHub.setState({ busy: true, error: "" });
  const pending = useGitHub.getState();
  const result = await github({ action });
  if (useGitHub.getState() !== pending) return;
  if (result.type === "repos") {
    const { login, repos, more } = result;
    useGitHub.setState({ login, repos, more, busy: false });
  } else if (result.type === "error") {
    useGitHub.setState({ busy: false, error: result.message });
  } else {
    clearGitHub(result.type === "disconnected" ? "Reconnect GitHub to continue." : "");
  }
}
