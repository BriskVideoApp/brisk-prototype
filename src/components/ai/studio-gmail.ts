// Google grants read access for this browser session. Keep the token out of
// saved chats, project records, model inputs and persistent browser storage.
type Grant = { access_token?: string; expires_in?: number; scope?: string; error?: string };
type GoogleOAuth = {
  initTokenClient(config: {
    client_id: string;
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
  return {
    token: grant.access_token,
    expires: Date.now() + Number(grant.expires_in ?? 0) * 1000,
    account: profile.emailAddress,
  };
}
export function disconnectGmail(session: GmailSession) {
  oauth()?.revoke(session.token, () => {});
}

type Part = { mimeType?: string; filename?: string; body?: { data?: string }; parts?: Part[] };
type Mail = {
  id: string;
  threadId: string;
  snippet: string;
  internalDate: string;
  payload: Part & { headers?: { name: string; value: string }[] };
};
function plain(part: Part): string {
  if (part.filename) return "";
  if (part.mimeType === "text/plain" && part.body?.data) {
    const data = part.body.data.replace(/-/g, "+").replace(/_/g, "/");
    return new TextDecoder()
      .decode(Uint8Array.from(atob(data.slice(0, 16000)), (c) => c.charCodeAt(0)))
      .slice(0, 3500);
  }
  return (part.parts ?? []).map(plain).find(Boolean) ?? "";
}
export async function searchGmail(session: GmailSession, query: string, signal: AbortSignal) {
  if (Date.now() >= session.expires) throw new Error("Reconnect Gmail to continue.");
  const list = await gmail<{ messages?: { id: string }[] }>(
    session.token,
    "messages?" + new URLSearchParams({ q: query, maxResults: "4" }),
    signal,
  );
  return Promise.all(
    (list.messages ?? []).map(async ({ id }) => {
      const mail = await gmail<Mail>(session.token, "messages/" + encodeURIComponent(id) + "?format=full", signal);
      const header = (name: string) =>
        mail.payload.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? "";
      return {
        label: ("Gmail · " + header("subject")).slice(0, 200) + " · " + id,
        text: [
          header("from"),
          new Date(Number(mail.internalDate)).toISOString(),
          plain(mail.payload) || mail.snippet,
        ]
          .join("\n")
          .slice(0, 4000),
        href:
          "https://mail.google.com/mail/u/?authuser=" +
          encodeURIComponent(session.account) +
          "#all/" +
          encodeURIComponent(mail.threadId),
        threadId: mail.threadId,
      };
    }),
  );
}
