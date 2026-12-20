import { blocked, failedTurn, jsonObject, probe, readUsage, type Adapter } from "./adapter.ts";

const settings = ["--setting-sources", "", "--safe-mode"];

export const claude: Adapter = {
  id: "claude",
  executable: "claude",
  detect() {
    const result = probe("claude", [...settings, "auth", "status", "--json"]);
    if (result.missing) return blocked("missing");
    let auth;
    try {
      auth = jsonObject(result.stdout);
    } catch {
      return blocked("access unverified");
    }
    if (auth.loggedIn === false) return blocked("signed out");
    if (auth.authMethod !== "claude.ai" || auth.apiProvider !== "firstParty") {
      return blocked("Claude subscription login required");
    }
    if (!result.ok || auth.loggedIn !== true) return blocked("access unverified");
    return { eligible: true, reason: "Claude account detected, quota unverified" };
  },
  command(input) {
    return {
      args: [...settings, "-p", "--output-format", "json", "--no-session-persistence",
        "--permission-mode", "acceptEdits", "--tools", "Read,Glob,Grep,Edit,Write"],
      input,
    };
  },
  parse(output) {
    const event = jsonObject(output);
    if (event.type !== "result" || event.subtype !== "success" || event.is_error !== false) {
      failedTurn("Claude", event);
    }
    return readUsage(event.usage);
  },
};
