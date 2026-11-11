"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { Textarea } from "../../../Brisk DS/src/app/components/Textarea";
import { StudioEntryCard } from "../studio-onboard/StudioEntryCard";
import { BriefDeliverablesTable, isDeliverableRow } from "../brief/BriefPage";
import { createTestClient, TestSessionError } from "@/backend/test-session";
import { connectedWorkflow, testConnectionReady, type ConnectedWorkflow, type TestConnectionConfig,
  type CreationContext, type ConnectedProject } from "@/backend/connected-test-workflow";
import { reconcileBrief } from "@/backend/brief-reconciliation";
import type { BriefDraft } from "@/data/brief";

type Factory = (invalidate: () => void) => ConnectedWorkflow;

/** Factory injection is for automated component tests only. The actual route
 * always constructs the official SDK after the public-test mode/origin gate. */
export function ConnectedTestScreen({ config, createWorkflow }: { config: TestConnectionConfig; createWorkflow?: Factory }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(testConnectionReady(config, location.origin)); }, [config]);
  const factory = useMemo<Factory>(() => createWorkflow ?? ((invalidate) => {
    const client = createTestClient(config);
    if (!client) throw new Error("The test connection is unavailable.");
    return connectedWorkflow(client, invalidate, () => testConnectionReady(config, location.origin));
  }), [config, createWorkflow]);
  return <ConnectedTestWorkspace createWorkflow={ready ? factory : undefined} />;
}

/** View shared with the local fixture runner. The live route always passes
 * through ConnectedTestScreen and the SDK's repeated sign-in gate. */
export function ConnectedTestWorkspace({ createWorkflow }: { createWorkflow?: Factory }) {
  const [workflow, setWorkflow] = useState<ConnectedWorkflow | null>(null);
  const [context, setContext] = useState<CreationContext | null>(null);
  const [project, setProject] = useState<ConnectedProject | null>(null);
  const [draft, setDraft] = useState<BriefDraft | null>(null);
  const [suspended, setSuspended] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<"create" | "save" | "action" | null>(null);
  const [latest, setLatest] = useState<ConnectedProject | null>(null);
  const [shareUserId, setShareUserId] = useState("");
  const [conflict, setConflict] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [projectId, setProjectId] = useState("");
  const epoch = useRef(0);
  const passwordRef = useRef<HTMLInputElement>(null);
  const running = useRef(false);

  useEffect(() => {
    if (!createWorkflow) { setWorkflow(null); return; }
    const invalidate = () => {
      epoch.current++; setContext(null); setProject(null); setDraft(null); setPending(null);
      setSuspended(false); setConflict(false); setLatest(null); setShareUserId(""); setProjectName(""); setProjectId(""); setMessage("");
      if (passwordRef.current) passwordRef.current.value = "";
    };
    const active = createWorkflow(invalidate);
    setWorkflow(active);
    return () => { epoch.current++; active?.dispose(); };
  }, [createWorkflow]);

  async function run<T>(task: () => Promise<T>, success: (value: T) => void, kind?: "create" | "save" | "action", resuming = false) {
    if (running.current) return;
    running.current = true; setBusy(true); setMessage("");
    let version = epoch.current;
    try {
      const request = task(); version = epoch.current;
      const value = await request;
      if (version !== epoch.current) return;
      if (!resuming) { setConflict(false); setPending(null); }
      success(value);
    } catch (error) {
      if (version !== epoch.current) { setMessage("Session access changed. Sign in again."); return; }
      const unverified = error instanceof TestSessionError && error.code === "ACCESS_UNVERIFIED";
      if (unverified) {
        if (!context && !project) { setPending(null); setMessage("Sign-in access could not be verified. Try again when the connection is available."); return; }
        setSuspended(true);
        if (!resuming) setPending(kind ?? pending);
        setMessage("Access could not be verified. Your text is held in this session and hidden until the same account and membership are verified.");
        return;
      }
      const stale = error instanceof TestSessionError && error.code === "40001";
      const uncertain = error instanceof TestSessionError && error.code === "NETWORK";
      setConflict(stale); setPending(uncertain ? kind ?? pending : null);
      setMessage(stale ? "This work changed. Your text is preserved. Load the latest saved Brief and resolve the differences before saving again."
        : uncertain && kind ? "No success was confirmed. Retry the original request before editing again."
        : "The request was not accepted. Check the input and try again; your text is preserved.");
    } finally { running.current = false; setBusy(false); }
  }
  function showProject(value: ConnectedProject) {
    setProject(value); setDraft(value.brief.brief!.content); setProjectId(value.id);
    setMessage("Brief loaded from the test workspace.");
  }
  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!workflow) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = passwordRef.current?.value ?? "";
    if (passwordRef.current) passwordRef.current.value = "";
    const sharedId = String(form.get("sharedProjectId") ?? "").trim();
    if (sharedId) void run(() => workflow.signInProject(email, password, sharedId), showProject);
    else void run(() => workflow.signIn(email, password), setContext);
  }
  const supportedDeliverables = useMemo(() => {
    const value = draft?.fields.deliverables.value;
    if (!value?.trim()) return true;
    try { const rows: unknown = JSON.parse(value); return Array.isArray(rows) && rows.every(isDeliverableRow); }
    catch { return false; }
  }, [draft]);
  function saved(brief: ConnectedProject["brief"]) {
    if (!project) return;
    setProject({ ...project, brief }); setDraft(brief.brief!.content);
    setMessage("Brief saved. No handoff or approval was made.");
  }
  function review(value: ConnectedProject) { setLatest(value); setConflict(true); setMessage("Your text is preserved. Review the latest saved Brief before choosing how to continue."); }
  const dirty = Boolean(project && draft && JSON.stringify(project.brief.brief?.content) !== JSON.stringify(draft));
  const locked = busy || Boolean(pending) || conflict || !supportedDeliverables;
  return <div className="studio-onboard-shell">
    <header className="studio-onboard-header"><strong className="label-m-semibold">Brisk · Public test</strong>
      {(context || project) && workflow ? <Button size="S" variant="secondary" disabled={busy} onClick={() => void run(() => workflow.signOut(), () => { setContext(null); setProject(null); setDraft(null); })}>Sign out</Button> : null}
      <a href="/studio-onboard">Open mock workflow</a>
    </header>
    {!workflow ? <StudioEntryCard key="blocked" labelledBy="test-unavailable">
      <div className="studio-sign-in-intro"><div><h1 className="headings-m-bold" id="test-unavailable">Connected test unavailable</h1>
        <p className="paragraph-s">The approved public-test origin and existing test connection configuration are required before sign-in.</p></div></div>
    </StudioEntryCard> : suspended ? <StudioEntryCard key="access-paused" labelledBy="access-paused-title">
      <div className="studio-sign-in-intro"><div><h1 className="headings-m-bold" id="access-paused-title">Verify access to continue</h1>
        <p role="status" className="paragraph-s">{message}</p></div></div>
      <Button size="M" disabled={busy} onClick={() => void run(() => workflow.revalidateAccess(), () => { setSuspended(false); setMessage("Access verified. Your unsaved text is preserved."); }, undefined, true)}>Verify access again</Button>
    </StudioEntryCard> : !context && !project ? <StudioEntryCard key="sign-in" labelledBy="test-sign-in">
      <div className="studio-sign-in-intro"><div><h1 className="headings-m-bold" id="test-sign-in">Sign in to the test workspace</h1>
        <p className="paragraph-s">This is a publicly reachable test site. Use an existing synthetic account and synthetic content only.</p></div></div>
      <form className="studio-email-sign-in" onSubmit={signIn}>
        <Input label="Email" name="email" type="email" autoComplete="username" required disabled={busy} />
        <Input label="Password" ref={passwordRef} type="password" autoComplete="current-password" required disabled={busy} />
        <Input label="Project ID (Client or assigned Freelancer)" name="sharedProjectId" hint="For an existing named Client or assigned Freelancer. Studio Admin/Staff leave this blank." disabled={busy} />
        <Button size="M" type="submit" disabled={busy}>Sign in</Button>
      </form>
      {message ? <p role="status" className="paragraph-s">{message}</p> : null}
    </StudioEntryCard> : !project && context ? <StudioEntryCard key="create" labelledBy="test-create">
      <div className="studio-sign-in-intro"><div><h1 className="headings-m-bold" id="test-create">Start a test project</h1>
        <p className="paragraph-s">{context.clientName} · {context.templateName}</p>
        <p className="paragraph-s">Live action · 60 seconds · Brief not sent. Deadline editing is excluded.</p></div></div>
      <form className="studio-email-sign-in" onSubmit={(e) => { e.preventDefault(); void run(() => workflow.create(context, projectName), showProject, "create"); }}>
        <Input label="Project name" value={projectName} onChange={(e) => setProjectName(e.target.value)} disabled={locked} />
        <Button size="M" type="submit" disabled={locked || !projectName.trim()}>Create project</Button>
      </form>
      <form className="studio-email-sign-in" onSubmit={(e) => { e.preventDefault(); void run(() => workflow.open(projectId.trim()), showProject); }}>
        <Input label="Saved project ID" hint="Use the ID shown after creating your test project." value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={locked} />
        <Button size="M" type="submit" variant="secondary" disabled={locked || !projectId.trim()}>Reopen project</Button>
      </form>
      {pending === "create" ? <Button size="M" disabled={busy} onClick={() => void run(() => workflow.retryCreate(), showProject, "create")}>Retry project creation</Button> : null}
      {conflict ? <Button size="M" disabled={busy} onClick={() => void run(() => workflow.loadContext(), setContext)}>Reload project setup</Button> : null}
      {message ? <p role="status" className="paragraph-s">{message}</p> : null}
    </StudioEntryCard> : project && draft ? <main className="brief-guided-experience editable">
      <div className="brief-guided-experience-stage"><div className="brief-guided-experience-content">
        <section className="brief-section-panel" aria-labelledby="test-project-heading">
          <div className="brief-section-intro">
          <h1 className="headings-m-bold" id="test-project-heading">{project.name}</h1>
          <p className="paragraph-s">{project.code} · {project.status}</p>
          <p className="paragraph-s">Project ID: {project.id}</p>
          <p className="paragraph-s">{project.collaboration?.shared ? "Shared with named collaborators. Both sides see the latest saved Brief." : "Private to the Studio until explicitly shared with a named collaborator."} Deadline editing is excluded.</p>
          </div>
          <Textarea label="Logline" value={draft.logline} disabled={locked} onChange={(e) => setDraft({ ...draft, logline: e.target.value })} />
        </section>
        <section className="brief-section-panel" aria-labelledby="test-deliverables">
          <h2 className="headings-s-bold" id="test-deliverables">Deliverables</h2>
          <div inert={locked || undefined}>
            {supportedDeliverables ? <BriefDeliverablesTable value={draft.fields.deliverables.value} mainDeadline="" mainDeadlineEstablished={false}
              emptyMainVideo={{ duration: "60s", platform: "", format: "Landscape", captions: false, captionOptions: ["None"] }}
              showDeliveryDates={false} deadlineReadOnly onChange={(value) => {
                if (locked) return;
                setDraft({ ...draft, fields: { ...draft.fields, deliverables: { ...draft.fields.deliverables,
                  value, source: "manual_edit", confidence: value ? "confident" : "missing" } } });
              }} /> : <p role="alert">The saved deliverables use an unsupported format. Reopen the project before editing; the saved content has been preserved.</p>}
          </div>
        </section>
        {latest ? <section className="brief-section-panel" aria-labelledby="brief-reconcile">
          <h2 className="headings-s-bold" id="brief-reconcile">Review latest saved Brief</h2>
          <p className="paragraph-s">Your unsaved text remains above. Using your edits keeps changes you made, including overlapping changes; untouched fields follow the latest saved version. Neither choice saves or sends.</p>
          <Textarea label="Latest saved logline" readOnly value={latest.brief.brief!.content.logline} />
          <details><summary className="label-s-semibold">All latest saved fields</summary><pre>{JSON.stringify(latest.brief.brief!.content.fields, null, 2)}</pre></details>
          <Button size="S" disabled={busy} onClick={() => { setDraft(reconcileBrief(project.brief.brief!.content, draft, latest.brief.brief!.content)); setProject(latest); setLatest(null); setConflict(false); setMessage("Your edits are ready to review against the latest saved Brief. Save separately when ready."); }}>Use my edits on latest Brief</Button>
          <Button size="S" variant="secondary" disabled={busy} onClick={() => { showProject(latest); setLatest(null); setConflict(false); }}>Discard my edits and use saved Brief</Button>
        </section> : null}
        {project.collaboration ? <section className="brief-section-panel" aria-labelledby="brief-working-actions">
          <h2 className="headings-s-bold" id="brief-working-actions">Sharing and handoff</h2>
          <p className="paragraph-s">Save changes before sharing, sending or approving. Send hands responsibility to the other side; it does not make another draft.</p>
          <p className="paragraph-s">Responsibility: {project.collaboration.handoff?.recipient === "client" ? "Client" : "Studio"}. {project.collaboration.approvedRevisionId === project.brief.brief?.revisionId ? "This saved revision is approved." : "This saved revision is not approved."}</p>
          {project.side !== "client" && project.side !== "freelancer" ? <form className="studio-email-sign-in" onSubmit={(e) => { e.preventDefault(); void run(() => workflow.act(project, "share", shareUserId.trim()), showProject, "action"); }}>
            <Input label="Existing Client collaborator user ID" hint="Shares only with this existing active project collaborator. No invitation or email is sent." value={shareUserId} onChange={(e) => setShareUserId(e.target.value)} disabled={locked || dirty} />
            <Button size="S" type="submit" variant="secondary" disabled={locked || dirty || !shareUserId.trim()}>Share working Brief</Button>
          </form> : null}
          {project.collaboration.shared && project.side !== "freelancer" ? <Button size="S" variant="secondary" disabled={locked || dirty} onClick={() => void run(() => workflow.act(project, "send"), showProject, "action")}>{project.side === "client" ? "Send to Studio" : "Send to Client"}</Button> : null}
          {project.side === "client" && project.collaboration.handoff?.recipient === "client" && project.collaboration.handoff.revisionId === project.brief.brief?.revisionId ? <Button size="S" variant="secondary" disabled={locked || dirty || project.collaboration.approvedRevisionId === project.brief.brief?.revisionId} onClick={() => void run(() => workflow.act(project, "approve"), showProject, "action")}>Approve this saved revision</Button> : null}
          {pending === "action" ? <Button size="S" disabled={busy} onClick={() => void run(() => workflow.retryAction(), showProject, "action")}>Retry original Brief action</Button> : null}
        </section> : null}
        {message ? <p role="status" className="paragraph-s">{message}</p> : null}
      </div></div>
      <footer className="brief-step-footer"><div className="brief-step-footer-inner">
        <span className="brief-footer-side"><Button size="S" variant="secondary" disabled={busy || Boolean(pending)} onClick={() => void run(() => workflow.open(project.id), review)}>Reload saved Brief</Button></span>
        <span />
        <span className="brief-footer-side right">
        {pending === "save" ? <Button size="S" disabled={busy} onClick={() => void run(() => workflow.retrySave(), saved, "save")}>Retry draft save</Button>
          : <Button size="S" disabled={locked} onClick={() => void run(() => workflow.save(project, draft), saved, "save")}>Save draft</Button>}
        </span>
      </div></footer>
    </main> : null}
  </div>;
}
