#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const { query, variables } = JSON.parse(readFileSync(0, "utf8"));
if (process.argv.slice(2).join(" ") !== "api graphql --hostname github.com --input -" ||
    !query.startsWith("query ") || process.env.GH_TOKEN || process.env.GITHUB_TOKEN) {
  process.exit(1);
}

function page(nodes: unknown[], endCursor: string | null = null) {
  return { nodes, pageInfo: { endCursor, hasNextPage: !!endCursor } };
}

const login = "river";
const first = { id: "A", nameWithOwner: "river/one", isPrivate: false };
const second = { id: "B", nameWithOwner: "river/two", isPrivate: true };
if (query.includes("query Repositories")) {
  const repositories = variables.after === "more" ? page([second]) : page([first], "more");
  console.log(JSON.stringify({ data: { viewer: { login, repositories } } }));
} else if (query.includes("query IssueDraft")) {
  const repo = variables.id === "A" ? first : second;
  const issue = variables.number === 9 ? {
    number: 9, title: "Login regression", body: "Fix the login flow for " + repo.nameWithOwner + ".", state: "OPEN",
  } : null;
  console.log(JSON.stringify({ data: { viewer: { login }, node: { ...repo, issue } } }));
} else {
  const repo = variables.id === "A" ? first : second;
  const issue = query.includes("items: issues");
  const metadata = { author: { login }, updatedAt: "2026-12-26T10:00:00Z", state: "OPEN" };
  const pull = {
    ...metadata, __typename: "PullRequest", number: 7, title: "Fix login", headRefName: "fix/login",
    baseRefName: "main", reviewDecision: "CHANGES_REQUESTED", isDraft: false,
    checks: { nodes: [{ commit: { statusCheckRollup: { state: "FAILURE" } } }] },
  };
  const failPage = join(homedir(), "fail-activity-page");
  if (variables.after && existsSync(failPage)) {
    process.exit(1);
  }
  let items = page([pull], "older");
  if (issue) {
    const current = { ...metadata, __typename: "Issue", number: 9, title: "Login regression" };
    const filtered = query.includes("states: [OPEN]");
    items = filtered && variables.after === "older-open-issues"
      ? page([current, { ...current, number: 4, title: "Missing avatar" }])
      : page([current], filtered ? "older-open-issues" : null);
  } else if (query.includes("states: [OPEN]")) {
    items = page([pull]);
  } else if (variables.after === "older") {
    items = page([pull, { ...pull, number: 3, state: "MERGED", title: "Add sessions" }]);
  }
  console.log(JSON.stringify({ data: { viewer: { login }, node: { ...repo, items } } }));
}
