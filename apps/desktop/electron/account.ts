import { AuthClient, type User } from "@supabase/auth-js";
import type { AccountRequest, AccountState, Profile } from "../bridge.ts";
import { browserLogin } from "./oauth.ts";

function configuration(endpoint?: string, key?: string): AccountState["mode"] {
  if (!endpoint && !key) return "demo";
  if (endpoint === "http://127.0.0.1:57821") return "local";
  if (endpoint && /^https:\/\/[a-z0-9-]+\.supabase\.co\/auth\/v1$/.test(endpoint)
    && key?.startsWith("sb_publishable_")) return "hosted";
  return "invalid";
}

function profile(user: User): Profile {
  const email = user.email ?? "";
  const name = user.user_metadata.full_name;
  const display = typeof name === "string" && name.trim() ? name.trim() : email.split("@")[0];
  return { id: user.id, email, name: display?.slice(0, 28) || "Developer" };
}

export function createAccount(open: (url: string) => Promise<void>, signedOut: () => void) {
  const endpoint = process.env.ORVIA_AUTH_URL;
  const key = process.env.ORVIA_PUBLISHABLE_KEY;
  const mode = configuration(endpoint, key);
  const empty: AccountState = { mode, profile: null };
  if (!endpoint || mode === "invalid") return async () => empty;
  const client = new AuthClient({
    url: endpoint,
    headers: mode === "hosted" ? { apikey: key! } : {},
    persistSession: false, detectSessionInUrl: false, flowType: "pkce",
    fetch: (input, options) => fetch(input, { ...options, signal: AbortSignal.timeout(15000) }),
  });
  client.onAuthStateChange(event => {
    if (event === "SIGNED_OUT") signedOut();
  });

  let pending: Promise<AccountState> | undefined;
  let login: AbortController | undefined;
  async function perform(request: AccountRequest): Promise<AccountState> {
    const { data: { session } } = await client.getSession();
    if (request.action === "signOut") {
      const { error } = await client.signOut({ scope: "local" });
      if (error) throw error;
      return empty;
    }
    if (session) return { mode, profile: profile(session.user) };
    if (request.action === "send") {
      const { error } = await client.signInWithOtp({ email: request.email });
      if (error) return { ...empty, error: error.status === 429
        ? "Wait a minute before requesting another code." : "Couldn’t send the code. Check your email address and try again." };
      return empty;
    }
    if (request.action === "verify") {
      const { data, error } = await client.verifyOtp({ email: request.email, token: request.token, type: "email" });
      if (error || !data.session) return { ...empty, error: "That code is invalid or expired. Try again." };
      return { mode, profile: profile(data.session.user) };
    }
    if (request.action === "social" && mode === "hosted") {
      login = new AbortController();
      const signal = AbortSignal.any([login.signal, AbortSignal.timeout(180000)]);
      const result = await browserLogin(client, endpoint!, request.provider, open, signal);
      if (!result.data.session || result.error) throw new Error("Sign-in failed.");
      return { mode, profile: profile(result.data.session.user) };
    }
    return empty;
  }

  return async (request: AccountRequest): Promise<AccountState> => {
    if (request.action === "cancel") login?.abort();
    if (pending) {
      if (request.action === "status" || request.action === "cancel") return pending;
      return { ...empty, error: "Another account request is in progress." };
    }
    pending = perform(request).catch(() => {
      if (login?.signal.aborted) return empty;
      return { ...empty, error: "Couldn’t complete the account request. Check your connection and try again." };
    }).finally(() => {
      pending = undefined;
      login = undefined;
    });
    return pending;
  };
}
