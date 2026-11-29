import { getChatUsers } from "@/data/chat-access";
import { workFor } from "@/data/studio-work";
import { privateChatKey, withSharedProjectMessages, isStoredChatState } from "@/components/chat/chat-persistence";
import type { ChatMessage } from "@/components/chat/types";
import type { PrototypeState } from "@/data/prototype-state";
import type { AskProject } from "@/data/ask-brisk";
import { readStudioSchedule } from "@/data/today/studio-schedule";
import type { GmailSession } from "./studio-gmail";
import type { BriskAiResponse } from "@/data/brisk-ai";

export type StudioSource = { label: string; text: string; href: string; threadId?: string };
type Turn = { role: string; text: string };
export type VideoProposal = {
  clientId: string;
  client: string;
  title: string;
  description: string;
  threadId: string;
  source: string;
};
type StudioInput = {
  state: PrototypeState;
  projects: AskProject[];
  day: string;
  person?: string;
  chatUserId?: string;
  studioWide: boolean;
  prompt: string;
  history: Turn[];
  personal: boolean;
  timing: ChatMessage[];
  delivery: (p: AskProject) => string;
  token: string;
  signal: AbortSignal;
  gmail: GmailSession | null;
  priorMail: boolean;
  previousMail: StudioSource[];
  rememberMail: (sources: StudioSource[]) => void;
};
export const wantsMail = (text: string) => /\b(?:gmail|e-?mails?|inbox|mailbox)\b/i.test(text);
export async function askStudio(input: StudioInput): Promise<BriskAiResponse> {
  const { state, projects, day, prompt, signal, history } = input;
  const workspaceId = state.session.activeWorkspaceId;
  const shared = workFor(workspaceId);
  if (shared && !shared.ready) throw new Error("Shared Studio work is still loading.");
  const clients = state.clients.filter((c) => c.workspaceId === workspaceId);
  const ids = new Map(projects.map((p) => [p.id, p.name]));
  const work = readStudioSchedule(workspaceId).filter(
    (e) =>
      ids.has(e.projectId) &&
      e.date === day &&
      e.status === "todo" &&
      (!input.personal || e.personId === input.person),
  );
  const planned = [...new Set(work.map((e) => ids.get(e.projectId)))];
  const due = projects.filter(
    (p) => !["Completed", "Archived"].includes(p.status) && input.delivery(p).slice(0, 10) === day,
  );
  const sources: StudioSource[] = [
    {
      label: "To Do",
      text: JSON.stringify({
        date: day,
        coverage: "Planned work in the shared Studio schedule",
        distinctVideos: new Set(work.map((e) => e.projectId)).size,
        videos: planned.slice(0, 35),
        plannedEntries: work.length,
      }),
      href: "/today",
    },
    {
      label: "Videos",
      text: JSON.stringify({
        date: day,
        visibleVideoCount: projects.length,
        finalDeliveriesDue: due.length,
        dueTitles: due.slice(0, 25).map((p) => p.name),
      }),
      href: "/active-videos",
    },
    {
      label: "Clients",
      text: JSON.stringify(clients.slice(0, 45).map((c) => ({ id: c.id, name: c.name }))).slice(0, 7800),
      href: "/clients",
    },
  ];
  const terms = new Set(
    (
      prompt +
      " " +
      history
        .slice(-2)
        .map((h) => h.text)
        .join(" ")
    )
      .toLowerCase()
      .match(/[\p{L}\d]{3,}/gu) ?? [],
  );
  const score = (str: string) => [...terms].reduce((sum, t) => sum + Number(str.toLowerCase().includes(t)), 0);
  const relevant = [...projects].sort(
    (a, b) => score(b.name + " " + b.clientName) - score(a.name + " " + a.clientName),
  );
  for (const p of relevant.slice(0, 14))
    sources.push({
      label: (p.name + " · stages").slice(0, 230),
      href: "/projects/" + encodeURIComponent(p.id) + "/stages/brief",
      text: JSON.stringify({
        name: p.name,
        client: p.clientName,
        status: p.status,
        deadline: input.delivery(p),
        stages: p.assistantStages.map((s) => [s.label, s.status.state, s.status.assignedTo]),
      }),
    });
  const raw = localStorage.getItem(privateChatKey(workspaceId, shared ? state.session.activeUserId : undefined));
  const chat = raw ? JSON.parse(raw) : null;
  if (raw && !isStoredChatState(chat)) throw new Error("Brisk could not read this workspace’s saved Chat.");
  const conversations = new Map(ids);
  if (input.studioWide && input.chatUserId && isStoredChatState(chat)) {
    for (const conversation of [...chat.dmConversations, ...chat.groupConversations]) {
      if (conversation.memberIds.includes(input.chatUserId))
        conversations.set(conversation.id, conversation.title);
    }
  }
  const messages = new Map<string, ChatMessage>();
  const chatMessages = shared ? withSharedProjectMessages(shared,chat?.messages ?? []) : chat?.messages ?? [];
  for (const m of [...input.timing, ...chatMessages]) messages.set(m.id, m);
  const authors = new Map(getChatUsers(state).map((u) => [u.id, u.name]));
  const visible = [...messages.values()].filter((m) => conversations.has(m.projectId) && !m.deletedAt && m.body);
  const rank = (m: ChatMessage) =>
    score([m.body, conversations.get(m.projectId), authors.get(m.senderId ?? "")].join(" "));
  visible.sort((a, b) => rank(b) - rank(a) || b.createdAt.localeCompare(a.createdAt));
  for (const m of visible.slice(0, 12))
    sources.push({
      label: (conversations.get(m.projectId) + " · Chat · " + m.createdAt + " · " + m.id.slice(-6)).slice(0, 240),
      text: [
        m.channel,
        authors.get(m.senderId ?? "") ?? m.senderSystem ?? "Participant",
        m.body.slice(0, 1200),
      ].join(" · "),
      href: "/chat?" + new URLSearchParams({ project: m.projectId, message: m.id }),
    });
  const hostedProjects = relevant
    .map((p) => p.id)
    .filter((id) => /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id))
    .slice(0, 6);
  const call = async () => {
    const response = await fetch("/api/test/ask-brisk/studio", {
      method: "POST",
      mode: "same-origin",
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + input.token },
      body: JSON.stringify({
        workspaceId,
        prompt,
        history,
        hostedProjects,
        records: sources.map(({ label, text }) => ({ label, text })),
      }),
    });
    if (!response.ok)
      throw new Error(
        response.status === 403
          ? "Brisk couldn't verify your Studio access."
          : response.status === 409
            ? "This preview has reached its AI budget."
            : "Brisk couldn’t check these sources. Please try again.",
      );
    return response.json();
  };
  const reuseMail =
    input.priorMail &&
    input.gmail &&
    input.gmail.expires > Date.now() &&
    input.previousMail.length > 0 &&
    (!wantsMail(prompt) || /\b(that|this|her|his|same) (?:e-?mail|thread)\b/i.test(prompt)) &&
    !/\b(search|find|latest|newer|again|another)\b/i.test(prompt);
  if (reuseMail) sources.push(...input.previousMail);
  let result = await call();
  if (
    !reuseMail &&
    result.gmailQuery &&
    (wantsMail(prompt) || (input.priorMail && /\b(search again|another thread|find another|check again)\b/i.test(prompt))) &&
    !/\b(?:without|skip|exclude|ignore|don.t (?:use|search|read))\s+(?:my |the )?(?:gmail|inbox|emails?)/i.test(
      prompt,
    )
  ) {
    if (!input.gmail || input.gmail.expires <= Date.now())
      return {
        title: "",
        body: "Connect your Gmail to search this request. Google will ask for read access.",
        citations: [],
        connectMail: true,
      };
    const mailResponse = await fetch("/api/test/ask-brisk/studio", {
      method: "POST", mode: "same-origin", cache: "no-store", redirect: "error", signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + input.token },
      body: JSON.stringify({ action: "searchGmail", workspaceId, googleToken: input.gmail.token, query: result.gmailQuery }),
    });
    if (!mailResponse.ok) throw new Error(mailResponse.status === 403
      ? "Sign in to Brisk and Gmail with your pilot account." : "Brisk could not read Gmail. Reconnect and try again.");
    const { messages: found }: { messages: StudioSource[] } = await mailResponse.json();
    input.rememberMail(found);
    sources.push(
      {
        label: "Gmail search",
        text: JSON.stringify({ query: result.gmailQuery, returned: found.length, limit: 4 }),
        href: "https://mail.google.com/",
      },
      ...found,
    );
    result = await call();
  }
  const cited = new Set<string>(result.sourceLabels);
  const proposal = result.proposal;
  const mail = sources[proposal?.emailIndex];
  const client = clients.find((c) => c.id === proposal?.clientId);
  const createRequested =
    /\b(start|create|make|set up|open|turn)\b/i.test(prompt) ||
    (input.priorMail &&
      history.some((t) => t.role === "user" && /\b(start|create)\b.*\b(video|project)\b/i.test(t.text)));
  const video =
    mail?.threadId && client && createRequested && proposal.title?.trim() && proposal.description?.trim()
      ? {
          clientId: client.id,
          client: client.name,
          title: proposal.title,
          description: proposal.description,
          threadId: mail.threadId,
          source: mail.href,
        }
      : undefined;
  if (video) cited.add(mail.label);
  return {
    title: "",
    body: result.answer,
    citations: [],
    videoProposal: video,
    links: sources.filter((s) => cited.has(s.label)).map((s) => ({ label: s.label, href: s.href })),
    sourceLabels: [...cited].filter((l) => !sources.some((s) => s.label === l)),
  };
}
