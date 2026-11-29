// Google grants read access for this browser session. Keep the token out of
// saved chats, project records, model inputs and persistent browser storage.
type Grant = { access_token?: string; expires_in?: number; scope?: string; error?: string };
type GoogleOAuth = {
  initTokenClient(config: {
    client_id: string;
    hint: string;
    scope: string;
    include_granted_scopes: boolean;
    callback: (grant: Grant) => void;
    error_callback: () => void;
  }): { requestAccessToken(options: { prompt: string }): void };
  revoke(token: string, done: () => void): void;
};
export type GmailSession = { token: string; expires: number; account: string };
const scope = "https://www.googleapis.com/auth/gmail.readonly";
const oauth = () =>
  (window as Window & { google?: { accounts?: { oauth2?: GoogleOAuth } } }).google?.accounts?.oauth2;
let loading: Promise<void> | undefined;

export function prepareGmail() {
  if (oauth()) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = undefined;
      script.remove();
      reject(new Error("Google sign-in could not load."));
    };
    document.head.append(script);
  });
  return loading;
}

async function gmail<T>(token: string, path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/" + path, {
    headers: { Authorization: "Bearer " + token },
    signal,
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
  });
  if (!res.ok)
    throw new Error(
      res.status === 401
        ? "Reconnect Gmail to continue."
        : "Google could not read this mailbox. Check Gmail API access for the Brisk Google app.",
    );
  return res.json();
}

export async function connectGmail(): Promise<GmailSession> {
  const clientId = process.env.NEXT_PUBLIC_BRISK_GMAIL_CLIENT_ID;
  if (!clientId || !oauth())
    throw new Error("Gmail connection is unavailable. Check the Brisk Google app configuration.");
  const grant = await new Promise<Grant>((resolve, reject) => {
    oauth()!
      .initTokenClient({
        client_id: clientId,
        hint: "tom@chopchop.film",
        scope,
        include_granted_scopes: false,
        callback: resolve,
        error_callback: () => reject(new Error("Google sign-in closed before Gmail was connected.")),
      })
      .requestAccessToken({ prompt: "select_account" });
  });
  if (!grant.access_token || !grant.scope?.split(" ").includes(scope))
    throw new Error("Gmail read access was not granted.");
  const profile = await gmail<{ emailAddress: string }>(grant.access_token, "profile");
  if (profile.emailAddress.toLowerCase() !== "tom@chopchop.film") {
    oauth()?.revoke(grant.access_token, () => {});
    throw new Error("Choose tom@chopchop.film to connect the pilot mailbox.");
  }
  return {
    token: grant.access_token,
    expires: Date.now() + Number(grant.expires_in ?? 0) * 1000,
    account: profile.emailAddress,
  };
}
export function disconnectGmail(session: GmailSession) {
  oauth()?.revoke(session.token, () => {});
}
