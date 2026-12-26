import { createServer } from "node:http";
import type { AuthClient } from "@supabase/auth-js";

const callback = new URL("http://127.0.0.1:57831/callback");

// The browser returns a short-lived code. Only the initiating client holds the PKCE verifier.
export async function browserLogin(
  client: InstanceType<typeof AuthClient>, endpoint: string, provider: "github" | "google",
  open: (url: string) => Promise<void>, signal: AbortSignal,
) {
  const { data, error } = await client.signInWithOAuth({
    provider, options: { redirectTo: callback.href, skipBrowserRedirect: true },
  });
  if (error) throw error;
  const target = new URL(data.url);
  if (target.origin + target.pathname !== endpoint + "/authorize" ||
      target.searchParams.get("code_challenge_method")?.toLowerCase() !== "s256") {
    throw new Error("Invalid sign-in destination.");
  }
  signal.throwIfAborted();
  const server = createServer();
  try {
    const code = await new Promise<string>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      server.on("error", reject);
      server.on("request", (request, response) => {
        const url = URL.parse(request.url ?? "", callback);
        if (request.method !== "GET" || request.headers.host !== callback.host ||
            url?.origin !== callback.origin || url.pathname !== callback.pathname) {
          response.writeHead(404).end();
          return;
        }
        const value = url.searchParams.get("code");
        if (!value && !url.searchParams.has("error")) {
          response.writeHead(400).end();
          return;
        }
        response.writeHead(200, {
          "Content-Type": "text/plain", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
        }).end("Return to Orvia to finish signing in. You can close this tab.");
        if (value) resolve(value);
        else reject(new Error("Authorization declined."));
      });
      server.listen(Number(callback.port), callback.hostname, () => {
        if (!signal.aborted) open(target.href).catch(reject);
      });
    });
    signal.throwIfAborted();
    return await client.exchangeCodeForSession(code);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
