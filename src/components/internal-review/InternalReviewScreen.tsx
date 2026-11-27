"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { StudioEntryCard } from "../studio-onboard/StudioEntryCard";
import { StudioPasswordForm } from "../studio-onboard/StudioPasswordForm";
import { InternalProjectChat } from "../test-connection/InternalProjectChat";
import { InternalCutReview } from "../test-connection/InternalCutReview";
import { createPilotBrowserClient, internalPilotSession, type InternalPilotConfig, type InternalPilotProject } from "@/backend/internal-review-pilot";
import type { TestSdkClient } from "@/backend/test-session";
import { withTestRequestDeadline } from "@/backend/test-request-deadline";

export function InternalReviewScreen({ config }: { config: InternalPilotConfig | null }) {
  const [client, setClient] = useState<TestSdkClient | null>(null);
  const [project, setProject] = useState<InternalPilotProject | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const passwordRef = useRef<HTMLInputElement>(null);
  const actor = useRef<string | null>(null);
  const generation = useRef(0);
  const running = useRef(false);

  const clear = useCallback(() => {
    generation.current++;
    actor.current = null;
    setProject(null);
    if (passwordRef.current) passwordRef.current.value = "";
  }, []);

  useEffect(() => {
    const active = config && createPilotBrowserClient(config);
    if (!active) return;
    setClient(active);
    const { data } = active.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (actor.current && session?.user.id !== actor.current)) clear();
    });
    return () => {
      generation.current++;
      data.subscription.unsubscribe();
      void active.auth.stopAutoRefresh();
    };
  }, [config, clear]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || running.current) return;
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    const password = passwordRef.current?.value ?? "";
    if (passwordRef.current) passwordRef.current.value = "";
    const version = ++generation.current;
    const isCurrent = () => version === generation.current;
    running.current = true;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await withTestRequestDeadline(() => client.auth.signInWithPassword({ email, password }));
      if (!isCurrent()) return;
      if (error || !data.user || !data.session) throw new Error("Sign-in did not complete.");
      actor.current = data.user.id;
      const session = internalPilotSession(client, data.user.id, isCurrent, () => {
        clear();
        setMessage("Studio access could not be verified. Sign in again.");
      });
      const target = await session.open();
      if (isCurrent()) setProject(target);
    } catch {
      if (isCurrent()) {
        clear();
        setMessage("Studio sign-in or project access could not be verified.");
      }
      await withTestRequestDeadline(() => client.auth.signOut({ scope: "local" })).catch(() => {});
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function signOut() {
    if (!client || running.current) return;
    running.current = true;
    setBusy(true);
    clear();
    setMessage("");
    try {
      const { error } = await withTestRequestDeadline(() => client.auth.signOut({ scope: "local" }));
      if (error) setMessage("The server could not confirm sign-out. Close this tab to end the local session.");
    } catch {
      setMessage("The server could not confirm sign-out. Close this tab to end the local session.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return <div className="studio-onboard-shell">
    <header className="studio-onboard-header">
      <strong className="label-m-semibold">Brisk · Internal review</strong>
      {project ? <Button size="S" variant="secondary" disabled={busy} onClick={() => void signOut()}>Sign out</Button> : null}
    </header>
    {project ? <main className="brief-guided-experience">
      <div className="brief-guided-experience-stage"><div className="brief-guided-experience-content">
        <section className="brief-section-panel" aria-labelledby="internal-project">
          <div className="brief-section-intro">
            <h1 className="headings-m-bold" id="internal-project">{project.name}</h1>
            <p className="paragraph-s">{project.code} · Cut {project.version}</p>
          </div>
        </section>
        <InternalCutReview key={project.cutId} durationMs={project.durationMs} disabled={busy}
          open={project.openCut} read={project.cut.read} save={project.cut.save} />
        <InternalProjectChat key={project.projectId} disabled={busy} read={project.chat.read} send={project.chat.send} />
      </div></div>
    </main> : <StudioEntryCard labelledBy="internal-review-title">
      <div className="studio-sign-in-intro"><div>
        <h1 className="headings-m-bold" id="internal-review-title">
          {client ? "Sign in to Studio review" : "Internal review unavailable"}
        </h1>
      </div></div>
      {client ? <StudioPasswordForm busy={busy} onSubmit={signIn} passwordRef={passwordRef} /> : null}
      {message ? <p className="paragraph-s" role="status">{message}</p> : null}
    </StudioEntryCard>}
  </div>;
}
