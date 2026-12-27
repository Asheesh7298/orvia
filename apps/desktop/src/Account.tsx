import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, ArrowLeft, LoaderCircle, Mail } from "lucide-react";
import type { AccountRequest, AccountState, Profile } from "../bridge";
import { Landscape } from "./Landscape";
import { Connections } from "./Connections";
import { clearGitHub, useGitHub } from "./githubStore";
import { useOverlay, useSession } from "./store";
import mark from "./mark.svg";
import "./account.css";

function AccountLayout({ children }: { children: ReactNode }) {
  return <main className="account">
    <div className="account-sky">
      <Landscape/>
      <div className="brand"><img src={mark} alt=""/>Orvia</div>
    </div>
    <div className="account-body">{children}</div>
  </main>;
}

function SignIn({ mode, enter }: { mode: AccountState["mode"]; enter: (state: AccountState) => void }) {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState<AccountRequest["action"]>();
  const [error, setError] = useState("");
  const local = mode === "local";

  async function submit(request: AccountRequest) {
    if (busy) return;
    setBusy(request.action);
    setError("");
    try {
      const result = await window.orvia!.account(request);
      if (result.error) setError(result.error);
      else if (result.profile) enter(result);
      else if (request.action === "send") {
        setToken("");
        setSent(true);
      }
    } catch {
      setError("Couldn’t sign in. Check your details and try again.");
    } finally {
      setBusy(undefined);
    }
  }

  if (busy === "social") return <AccountLayout>
    <h1>Continue in your browser</h1>
    <p role="status">Return here after you finish signing in.</p>
    <button className="secondary" onClick={() => void window.orvia!.account({ action: "cancel" })}>Cancel</button>
  </AccountLayout>;

  return <AccountLayout>
    <h1>{sent ? "Check your inbox" : "Welcome to Orvia"}</h1>
    <p>{sent ? <>Enter the code for <strong>{email}</strong>.</>
      : "Sign in or create your account to get started."}</p>
    {local && <div className="local-note">
      <Mail size={17}/> <div>Local test inbox <code>127.0.0.1:57825</code></div>
    </div>}
    {!sent && !local && <>
      <div className="social">
        <button className="secondary" disabled={!!busy} onClick={() => submit({ action: "social", provider: "github" })}>GitHub</button>
        <button className="secondary" disabled={!!busy} onClick={() => submit({ action: "social", provider: "google" })}>Google</button>
      </div>
      <div className="account-divider">or</div>
    </>}
    <form onSubmit={event => {
      event.preventDefault();
      void submit(sent ? { action: "verify", email, token } : { action: "send", email });
    }}>
      {sent ? <label key="code">Verification code
        <input className="field" required autoFocus inputMode="numeric" autoComplete="one-time-code"
          pattern="[0-9]{6,10}" maxLength={10} disabled={!!busy} value={token}
          onChange={event => setToken(event.target.value.trim())}/>
      </label> : <label key="email">Email address
        <input className="field" required type="email" maxLength={254} autoComplete="email"
          placeholder={local ? "river@example.test" : "you@example.com"} disabled={!!busy}
          value={email} onChange={event => setEmail(event.target.value)}/>
      </label>}
      {error && <div role="alert" className="red">{error}</div>}
      <button className="primary" disabled={!!busy}>
        {sent ? "Verify code" : "Continue with email"}
        {busy ? <LoaderCircle className="animate-spin" size={17}/> : <ArrowRight size={17}/>}
      </button>
    </form>
    {sent && <div className="flex justify-between">
      <button disabled={!!busy} onClick={() => { setSent(false); setError(""); }}>
        <ArrowLeft size={15}/>Change email
      </button>
      <button disabled={!!busy} onClick={() => submit({ action: "send", email })}>Resend code</button>
    </div>}
  </AccountLayout>;
}

const sessionOwner = "orvia-session-owner";
const setupDone = "orvia-setup-done";

function switchProfile(profile: Profile | null) {
  const previous = sessionStorage.getItem(sessionOwner);
  if (previous === (profile?.id ?? null)) return;
  clearGitHub();
  useOverlay.getState().show(null);
  useSession.getState().reset(profile?.name);
  sessionStorage.removeItem(setupDone);
  location.hash = "#/overview";
  if (profile) {
    sessionStorage.setItem(sessionOwner, profile.id);
  } else {
    sessionStorage.removeItem(sessionOwner);
    delete document.documentElement.dataset.theme;
    document.title = "Orvia";
  }
}

export function AccountGate({ children }: { children: (profile: Profile | null) => ReactNode }) {
  const [account, setAccount] = useState<AccountState>();
  const [setup, setSetup] = useState(false);
  function enter(state: AccountState) {
    switchProfile(state.profile);
    setSetup(!!state.profile && !sessionStorage.getItem(setupDone));
    setAccount(state);
  }
  useEffect(() => {
    const bridge = window.orvia;
    if (!bridge) return;
    const off = bridge.onSignedOut(() => {
      switchProfile(null);
      setAccount(current => current && { ...current, profile: null });
    });
    bridge.account({ action: "status" }).then(enter).catch(() => enter({ mode: "invalid", profile: null }));
    return off;
  }, []);

  if (!window.orvia || account?.mode === "demo") return children(null);
  if (!account) return <p className="page muted" role="status">Opening Orvia…</p>;
  if (account.mode === "invalid") return <AccountLayout>
    <h1>Check account setup</h1>
    <p>Check ORVIA_AUTH_URL and ORVIA_PUBLISHABLE_KEY, then restart Orvia.</p>
  </AccountLayout>;
  if (!account.profile) return <SignIn mode={account.mode} enter={enter}/>;
  if (setup) return <AccountLayout>
    <h1>Set up your workspace</h1>
    <p>You can revisit connections in Settings anytime.</p>
    <Connections/>
    <button className="primary mt-5" onClick={() => {
      sessionStorage.setItem(setupDone, "yes");
      if (useGitHub.getState().selected) location.hash = "#/github";
      setSetup(false);
    }}>Continue to workspace<ArrowRight size={17}/></button>
  </AccountLayout>;
  return children(account.profile);
}
