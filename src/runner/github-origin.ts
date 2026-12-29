export function githubRepo(url: string) {
  const repo = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w-]+\/[\w.-]+?)(?:\.git)?$/.exec(url)?.[1];
  if (!repo || /^\.{1,2}$/.test(repo.split("/")[1]!)) throw new Error("Expected a single GitHub origin.");
  return repo;
}
