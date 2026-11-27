"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import type { ConnectedProject, ConnectedWorkflow } from "@/backend/connected-test-workflow";
import type { OfflineBriefAnswer as Answer } from "@/backend/offline-brief-pilot";
import { BriefAssistantPanel } from "./BriefAssistantPanel";
import { OfflineBriefAnswer } from "./OfflineBriefAnswer";

/** One fixed read-only question. Unmount on scope/revision changes; never send
 * editor text, save, hand off, approve, retry automatically or retain history. */
export function SimulatedBriefPanel({ project, ask, disabled, durable = false }: {
  project: ConnectedProject; ask: NonNullable<ConnectedWorkflow["askSimulatedBrief"]>; disabled: boolean; durable?: boolean;
}) {
  const limit = durable ? 1 : 3;
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const [attempts, setAttempts] = useState(0); const count = useRef(0);
  const active = useRef<AbortController | null>(null);
  useEffect(() => { if (disabled) { active.current?.abort(); active.current = null; setAnswer(null); setBusy(false); } }, [disabled]);
  useEffect(() => () => { active.current?.abort(); active.current = null; }, []);
  async function run() {
    if (disabled || active.current || count.current >= limit) return;
    const controller = new AbortController(); active.current = controller;
    count.current++; setAttempts(count.current); setBusy(true); setAnswer(null); setMessage("");
    try {
      const result = await ask(project, controller.signal);
      if (!controller.signal.aborted) setAnswer(result);
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof Error && error.message === "SIMULATED_ALLOWANCE_CONSUMED"
        ? "This preview's one-use allowance has already been consumed. Your Brief is unchanged."
        : durable ? "No answer was confirmed. The one-use allowance cannot be retried. Your Brief is unchanged."
        : "No answer is available from verified saved evidence. Review the latest saved Brief before trying again. No changes were made.");
    } finally { if (active.current === controller) { active.current = null; setBusy(false); } }
  }
  return <BriefAssistantPanel label="Simulated Brief assistant" title="Brisk · Simulated preview"
    description="Ask about this saved Brief. This simulation does not change your Brief or use a live AI model.">
    <Button size="S" variant="secondary" disabled={disabled || busy || attempts >= limit} onClick={() => void run()}>
      {busy ? "Reading saved Brief…" : "Ask about saved Brief"}
    </Button>
    {attempts >= limit ? <p className="paragraph-s">{durable ? "This preview's one-use attempt is complete." : "This preview's three-attempt limit has been reached."}</p> : null}
    {!disabled && message ? <p role="status" className="paragraph-s">{message}</p> : null}
    {!disabled && answer ? <OfflineBriefAnswer answer={answer} preview /> : null}
  </BriefAssistantPanel>;
}
