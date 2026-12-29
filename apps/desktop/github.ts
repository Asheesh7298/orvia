import { z } from "zod";

const repository = z.object({
  id: z.string(),
  nameWithOwner: z.string().regex(/^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/),
  isPrivate: z.boolean(),
});

const item = z.object({
  number: z.int().positive(),
  title: z.string(),
  author: z.object({ login: z.string() }).nullable(),
  state: z.enum(["OPEN", "CLOSED", "MERGED"]),
  updatedAt: z.iso.datetime(),
});

const issue = item.extend({ __typename: z.literal("Issue") });
const pull = item.extend({
  __typename: z.literal("PullRequest"),
  isDraft: z.boolean(),
  headRefName: z.string(),
  baseRefName: z.string(),
  reviewDecision: z.enum(["APPROVED", "CHANGES_REQUESTED", "REVIEW_REQUIRED"]).nullable(),
  checks: z.object({
    nodes: z.array(z.object({
      commit: z.object({ statusCheckRollup: z.object({ state: z.string() }).nullable() }),
    })),
  }).transform(value => value.nodes[0]?.commit.statusCheckRollup?.state ?? null),
});

export const issueDetails = z.object({
  viewer: z.object({ login: z.string() }),
  node: z.object({
    id: z.string(),
    nameWithOwner: z.string(),
    issue: z.object({ number: z.int().positive(), title: z.string(), body: z.string().nullable(), state: z.enum(["OPEN", "CLOSED"]) }).nullable(),
  }),
});
export type IssueDraft = { repository: string; number: number; title: string; body: string };

const pageInfo = z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() });
export const repositoryList = z.object({
  viewer: z.object({
    login: z.string(),
    repositories: z.object({ nodes: z.array(repository), pageInfo }),
  }),
});
export const activity = z.object({
  viewer: z.object({ login: z.string() }),
  node: z.object({
    id: z.string(),
    nameWithOwner: z.string(),
    items: z.object({ nodes: z.array(z.discriminatedUnion("__typename", [issue, pull])), pageInfo }),
  }),
});

const id = z.string().min(1).max(256);
export const githubRequest = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("connect") }),
  z.strictObject({ action: z.literal("disconnect") }),
  z.strictObject({ action: z.literal("moreRepos") }),
  z.strictObject({
    action: z.literal("list"), id, kind: z.enum(["pullRequests", "issues"]),
    openOnly: z.boolean(), cursor: z.string().max(512).nullable(),
  }),
  z.strictObject({ action: z.literal("issueDraft"), id, number: z.int().positive().max(2147483647) }),
  z.strictObject({
    action: z.literal("open"), id, number: z.int().positive(), destination: z.enum(["issue", "pull", "files"]),
  }),
]);
export type GitHubRequest = z.infer<typeof githubRequest>;
export type Repository = z.infer<typeof repository>;
export type GitHubItem = z.infer<typeof activity>["node"]["items"]["nodes"][number];
export type GitHubResult =
  | { type: "repos"; login: string; repos: Repository[]; more: boolean }
  | { type: "items"; items: GitHubItem[]; next: string | null }
  | { type: "issueDraft"; draft: IssueDraft }
  | { type: "done" }
  | { type: "disconnected" }
  | { type: "error"; message: string };
