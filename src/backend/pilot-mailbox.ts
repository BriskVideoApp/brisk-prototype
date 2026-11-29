import { HttpError } from "./http-test-api";
export const pilotMailbox = "tom@chopchop.film";

async function gmail<T>(token: string, path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/" + path, {
    headers: { Authorization: "Bearer " + token },
    signal,
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
  });
  if (!res.ok)
    throw new HttpError(
      res.status === 401 ? 401 : 502,
      res.status === 401
        ? "Reconnect Gmail to continue."
        : "Google could not read this mailbox. Check Gmail API access for the Brisk Google app.",
    );
  return res.json();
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
export async function readPilotMailbox(token: string, query: string, signal: AbortSignal) {
  const profile = await gmail<{ emailAddress: string }>(token, "profile", signal);
  if (profile.emailAddress?.toLowerCase() !== pilotMailbox) throw new HttpError(403, "PILOT_MAILBOX_REQUIRED");
  const list = await gmail<{ messages?: { id: string }[] }>(
    token,
    "messages?" + new URLSearchParams({ q: query, maxResults: "4" }),
    signal,
  );
  return Promise.all(
    (list.messages ?? []).map(async ({ id }) => {
      const mail = await gmail<Mail>(token, "messages/" + encodeURIComponent(id) + "?format=full", signal);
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
          encodeURIComponent(pilotMailbox) +
          "#all/" +
          encodeURIComponent(mail.threadId),
        threadId: mail.threadId,
      };
    }),
  );
}
