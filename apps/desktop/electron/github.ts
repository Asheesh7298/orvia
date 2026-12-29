import { execFile } from "node:child_process";
import { activity, issueDetails, repositoryList, type GitHubRequest, type GitHubResult, type Repository } from "../github.ts";

const repositories = `query Repositories($after: String) {
  viewer {
    login
    repositories(first: 100, after: $after, orderBy: {field: UPDATED_AT, direction: DESC},
      affiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]) {
      nodes { id nameWithOwner isPrivate }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

const issueQuery = `query IssueDraft($id: ID!, $number: Int!) {
  viewer { login }
  node(id: $id) {
    ... on Repository {
      id nameWithOwner
      issue(number: $number) { number title body state }
    }
  }
}`;

function workQuery(kind: "issues" | "pullRequests", openOnly: boolean) {
  const pullFields = `isDraft headRefName baseRefName reviewDecision
    checks: commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }`;
  return `query Activity($id: ID!, $after: String) {
    viewer { login }
    node(id: $id) {
      ... on Repository {
        id nameWithOwner
        items: ${kind}(first: 30, after: $after, ${openOnly ? "states: [OPEN]," : ""}
          orderBy: {field: UPDATED_AT, direction: DESC}) {
          nodes {
            __typename number title state author { login } updatedAt
            ${kind === "pullRequests" ? pullFields : ""}
          }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }`;
}

// Send variables as JSON to keep CLI flags, file expansion and query text out of renderer control.
function query(document: string, variables: Record<string, string | number | null>) {
  return new Promise<unknown>((resolve, reject) => {
    const env: NodeJS.ProcessEnv = { GH_PROMPT_DISABLED: "1" };
    for (const key of ["HOME", "PATH", "GH_CONFIG_DIR", "XDG_CONFIG_HOME", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS"]) {
      if (process.env[key]) env[key] = process.env[key];
    }
    const child = execFile("gh", ["api", "graphql", "--hostname", "github.com", "--input", "-"], {
      env, timeout: 20000, maxBuffer: 1024 * 1024, killSignal: "SIGKILL",
    }, (error, stdout, stderr) => {
      if (error) {
        if (error.code === "ENOENT") return reject("Install GitHub CLI (gh), then run gh auth login.");
        if (/rate limit/i.test(stderr)) return reject("GitHub rate limit reached. Try again later.");
        if (/auth login|bad credentials|HTTP 401/i.test(stderr)) return reject("Run gh auth login for github.com, then retry.");
        return reject("GitHub request failed. Check your connection and repository access.");
      }
      try {
        const response = JSON.parse(stdout);
        if (response.errors) return reject("GitHub could not load these results.");
        resolve(response.data);
      } catch {
        reject("GitHub sent an unreadable response.");
      }
    });
    child.stdin?.on("error", () => { /* execFile reports process failure in its callback. */ });
    child.stdin?.end(JSON.stringify({ query: document, variables }));
  });
}

type Connection = {
  login: string;
  repos: Map<string, Repository>;
  cursor: string | null;
  links: Set<string>;
};

export function githubSession(open: (url: string) => Promise<void>) {
  let connected: Connection | undefined;
  let version = 0;
  function disconnect() {
    version++;
    connected = undefined;
  }

  async function request(input: GitHubRequest): Promise<GitHubResult> {
    if (input.action === "disconnect") {
      disconnect();
      return { type: "done" };
    }
    if (input.action === "connect") disconnect();
    const current = version;
    const session = connected;
    const stale = { type: "disconnected" } as const;
    if (!session && input.action !== "connect") return stale;
    try {
      if (input.action === "connect" || input.action === "moreRepos") {
        if (input.action === "moreRepos" && !session?.cursor) return stale;
        const { viewer } = repositoryList.parse(await query(repositories, { after: session?.cursor ?? null }));
        if (current !== version) return stale;
        if (session && session.login !== viewer.login) {
          disconnect();
          return stale;
        }
        const { nodes, pageInfo } = viewer.repositories;
        const repos = session?.repos ?? new Map<string, Repository>();
        for (const repo of nodes) repos.set(repo.id, repo);
        const cursor = pageInfo.hasNextPage ? pageInfo.endCursor : null;
        connected = { login: viewer.login, repos, cursor, links: session?.links ?? new Set() };
        return { type: "repos", login: viewer.login, repos: [...repos.values()], more: !!cursor };
      }

      const repo = session?.repos.get(input.id);
      if (!session || !repo) return stale;
      if (input.action === "open") {
        const type = input.destination === "issue" ? "issues" : "pull";
        const path = `${repo.nameWithOwner}/${type}/${input.number}`;
        if (!session.links.has(path)) return stale;
        await open("https://github.com/" + path + (input.destination === "files" ? "/files" : ""));
        return { type: "done" };
      }
      if (input.action === "issueDraft") {
        if (!session.links.has(`${repo.nameWithOwner}/issues/${input.number}`)) return stale;
        const data = await query(issueQuery, { id: repo.id, number: input.number });
        if (current !== version) return stale;
        const { node, viewer } = issueDetails.parse(data);
        if (viewer.login !== session.login || node.id !== repo.id || node.nameWithOwner !== repo.nameWithOwner) {
          disconnect();
          return stale;
        }
        const issue = node.issue;
        if (!issue || issue.number !== input.number || issue.state !== "OPEN") {
          return { type: "error", message: "This issue is no longer open. Refresh the list." };
        }
        return { type: "issueDraft", draft: {
          repository: repo.nameWithOwner, number: issue.number, title: issue.title, body: issue.body ?? "",
        }};
      }
      const data = await query(workQuery(input.kind, input.openOnly), { id: repo.id, after: input.cursor });
      if (current !== version) return stale;
      const { node, viewer } = activity.parse(data);
      if (viewer.login !== session.login || node.id !== repo.id || node.nameWithOwner !== repo.nameWithOwner) {
        disconnect();
        return stale;
      }
      const { nodes, pageInfo } = node.items;
      for (const item of nodes) {
        const type = item.__typename === "Issue" ? "issues" : "pull";
        session.links.add(`${repo.nameWithOwner}/${type}/${item.number}`);
      }
      return { type: "items", items: nodes, next: pageInfo.hasNextPage ? pageInfo.endCursor : null };
    } catch (error) {
      return { type: "error", message: typeof error === "string" ? error : "Couldn’t read GitHub data. Check repository access." };
    }
  }
  return { request, disconnect };
}
