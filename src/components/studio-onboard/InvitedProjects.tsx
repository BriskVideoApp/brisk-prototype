"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { acceptWorkInvitation, inviteProjectTeammate, projectRoleLabels, readClientProjectChat, readInvitedWork, sendClientProjectMessage, type InvitedWork } from "@/backend/invited-work";
import type { TestSdkClient } from "@/backend/test-session";
import { InternalProjectChat } from "@/components/test-connection/InternalProjectChat";
import { ReleasedEditPanel } from "./ReleasedEditPanel";
import { ReleasedScriptPanel } from "./ReleasedScriptPanel";
import { StudioOnboardHeader } from "./StudioOnboardScreen";

const fields = { workingTitle: "Working title", videoType: "Video type", description: "Description", platform: "Platform",
  audience: "Audience", purpose: "Purpose", feeling: "Tone", liveFootage: "Footage", voiceover: "Voiceover",
  callToAction: "Viewer action", deadline: "Delivery date" };

export function InvitedProjects({ client, onSignOut }: { client: TestSdkClient; onSignOut: () => void }) {
  const [work, setWork] = useState<InvitedWork | null>(null);
  const [error, setError] = useState("");
  const [accepting, setAccepting] = useState(false);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const rows = await readInvitedWork(client);
      if (request === sequence.current) { setWork(rows); setError(""); }
    } catch {
      if (request === sequence.current) { setWork(null); setError("Couldn't load your projects. Try again."); }
    }
  }, [client]);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    return () => { sequence.current++; clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [refresh]);
  async function accept(id: string, studio: boolean) {
    setAccepting(true);
    try {
      await acceptWorkInvitation(client, id);
      if (studio) {
        sessionStorage.removeItem("brisk-open-invitations");
        window.location.assign("/studio-onboard");
      } else await refresh();
    }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't accept this invitation."); }
    finally { setAccepting(false); }
  }
  return <div className="studio-onboard-shell"><StudioOnboardHeader /><main className="studio-onboard-flow">
    <section className="studio-onboard-stage">
      <h1>Your projects</h1>
      {error && <p role="alert">{error} <Button size="S" variant="secondary" onClick={refresh}>Refresh</Button></p>}
      {!work && !error && <p role="status">Opening your projects…</p>}
      {work?.invitations.map(i => <div key={i.id} className="studio-setup-settings-row"><div>
        <strong>{i.name}</strong><p>{projectRoleLabels[i.role]}</p></div>
        <Button size="S" disabled={accepting} onClick={() => void accept(i.id, i.role === "studio_admin" || i.role === "studio_staff")}>Accept invitation</Button></div>)}
      {work?.projects.map(project => <InvitedProject key={project.id} client={client} project={project} />)}
      {work && !work.projects.length && !work.invitations.length && <p>You have no project invitations or assignments.</p>}
      <Button size="S" variant="secondary" onClick={onSignOut}>Sign out</Button>
    </section></main></div>;
}

function InvitedProject({ client, project }: { client: TestSdkClient; project: InvitedWork["projects"][number] }) {
  const { id, role, name, brief } = project;
  const [open, setOpen] = useState(false);
  const readChat = useCallback(() => readClientProjectChat(client, id), [client, id]);
  const isClient = role === "client_owner" || role === "client_user";
  return <details onToggle={event => {
    if (event.target === event.currentTarget) setOpen(event.currentTarget.open);
  }}><summary>{name}</summary>
    <h2>Brief</h2><dl>{Object.entries(fields).map(([key, label]) => brief[key] &&
      <div key={key}><dt>{label}</dt><dd>{brief[key]}</dd></div>)}</dl>
    {!Object.keys(brief).length && <p>No Brief details yet.</p>}
    {process.env.NEXT_PUBLIC_BRISK_SHARED_SCRIPT === "enabled" && isClient && <ReleasedScriptPanel client={client} project={id} />}
    {process.env.NEXT_PUBLIC_BRISK_SHARED_EDIT === "enabled" && isClient && <ReleasedEditPanel client={client} project={id} />}
    {isClient && <InternalProjectChat external disabled={false} autoRefresh={open} read={readChat}
      send={(request: string, body: string) => sendClientProjectMessage(client, id, request, body)} />}
    {role === "client_owner" && <InviteTeammate client={client} project={id} />}
  </details>;
}

function InviteTeammate({ client, project }: { client: TestSdkClient; project: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [error, setError] = useState("");
  if (!open) return <Button size="S" variant="secondary" onClick={() => setOpen(true)}>Invite teammate</Button>;
  return <form onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); setSentTo("");
    try { await inviteProjectTeammate(client, project, email); setSentTo(email); }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't create this invitation."); }
    finally { setBusy(false); }
  }}>
    <Input type="email" required label="Teammate's email" value={email} onChange={e => setEmail(e.target.value)} />
    <Button size="S" type="submit" disabled={busy}>Create invitation</Button>
    {error && <p role="alert">{error}</p>}
    {sentTo && <><p>Share this sign-in link with {sentTo}.</p><Input label="Sign-in link" readOnly
      value={new URL("/studio-onboard?view=invitations", location.origin).href} onFocus={e => e.target.select()} /></>}
  </form>;
}
