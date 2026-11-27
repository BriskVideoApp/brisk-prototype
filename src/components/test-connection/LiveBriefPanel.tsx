"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { AskBriskInsight } from "../ai/AskBriskInsight";
import { BriefAssistantPanel } from "./BriefAssistantPanel";
import type { ConnectedProject, ConnectedWorkflow } from "@/backend/connected-test-workflow";
import type { LiveBriefResult } from "@/backend/live-brief-preflight";
type Count = { inputTokens: number; payloadSha256: string; expiresAt: string };
type Answer = Extract<LiveBriefResult, { phase: "generation" }>;
/** Two explicit transmissions only. Availability checks are first-party reads.
 * Durable server claims, not component state, enforce the cross-replica caps. */
export function LiveBriefPanel({ project, run, disabled, trial = "brief" }: {
  trial?: "brief" | "project-status"; project: ConnectedProject; run: NonNullable<ConnectedWorkflow["liveBrief"]>; disabled: boolean;
}) {
  const [count, setCount] = useState<Count | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [generationReady, setGenerationReady] = useState(false);
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  const [countUsed, setCountUsed] = useState(false); const [generationUsed, setGenerationUsed] = useState(false);
  const active = useRef<AbortController | null>(null);
  const attempts = useRef({ count: false, generation: false });
  useEffect(() => {
    if (disabled) { active.current?.abort(); active.current = null; setCount(null); setAnswer(null); setGenerationReady(false); setMessage(""); setBusy(false); }
  }, [disabled]);
  useEffect(() => () => { active.current?.abort(); active.current = null; }, []);
  async function invoke(action: "status" | "count" | "generation") {
    if (disabled || active.current || (action !== "status" && attempts.current[action])) return;
    if (action === "generation" && (!count || !generationReady || Date.parse(count.expiresAt) <= Date.now())) return;
    const controller = new AbortController(); active.current = controller; setBusy(true); setMessage("");
    if (action !== "status") {
      attempts.current[action] = true;
      if (action === "count") setCountUsed(true); else setGenerationUsed(true);
    }
    try {
      const result = await run(project, action, controller.signal);
      if (controller.signal.aborted) return;
      if (!result.ok) throw new Error("Unconfirmed test result");
      if (result.phase === "count") {
        setCount(result); setGenerationReady(false);
        setMessage("Input count confirmed. No answer has been requested. Wait for generation to be enabled, then check availability.");
      } else if (result.phase === "status") {
        setCount(result.count); setGenerationReady(result.generationAvailable);
        if (result.count) { attempts.current.count = true; setCountUsed(true); }
        if (result.generationConsumed) { attempts.current.generation = true; setGenerationUsed(true); }
        setMessage(result.generationConsumed ? "The one-use answer attempt is complete. Your Brief is unchanged."
          : result.generationAvailable ? "The counted input is ready for one separately requested answer."
          : "Generation is not available. No provider request was made by this check.");
      } else {
        setAnswer(result); setGenerationReady(false); setMessage("Answer received. Your Brief is unchanged.");
      }
    } catch {
      if (!controller.signal.aborted) { setGenerationReady(false); setMessage(action === "status"
        ? "Availability could not be confirmed. No provider request was made by this check."
        : "No success was confirmed. Stop here; this attempt cannot be retried. Your Brief is unchanged."); }
    } finally { if (active.current === controller) { active.current = null; setBusy(false); } }
  }
  return <BriefAssistantPanel label="Live synthetic Brief test" title="Brisk · Single live test"
    description={trial === "project-status" ? "A fixed synthetic scenario: approved Brief v1, saved unapproved v2 and an unreleased 30-second cut. These are evaluation fixtures, not this project’s current records. One free count and one answer, maximum US$0.01." : "One fixed synthetic Brief, one free input count and one separate answer. No changes to your Brief. Maximum model spend: US$0.01."}>
    <p className="paragraph-s">Provider abuse-monitoring retention may apply for up to 30 days, subject to exceptions. Responses are not stored by this app.</p>
    <Button size="S" variant="secondary" disabled={disabled || busy || countUsed} onClick={() => void invoke("count")}>Count fixed test input</Button>
    <Button size="S" variant="secondary" disabled={disabled || busy || generationUsed} onClick={() => void invoke("status")}>Check generation availability</Button>
    {!disabled && count ? <p className="paragraph-s">Confirmed input: {count.inputTokens} of 1,024 tokens. Count valid until {count.expiresAt}.</p> : null}
    <Button size="S" variant="secondary" disabled={disabled || busy || generationUsed || !generationReady || !count || Date.parse(count.expiresAt) <= Date.now()}
      onClick={() => void invoke("generation")}>Generate one test answer</Button>
    {!disabled && message ? <p className="paragraph-s" role="status">{message}</p> : null}
    {!disabled && answer ? <AskBriskInsight eyebrow="Brisk · Single live test" title={trial === "project-status" ? "Where is this project up to, and what should I do next?" : "What is the saved Brief, and what should I review next?"}>
      <p className="paragraph-s">{answer.text}</p>
      <p className="label-xs-semibold">{answer.scenario === "synthetic-status-v1" ? "Sources: synthetic-status-v1 fixtures brief-v1, approval-v1, brief-v2, handoff-v1, deliverable-v2 and simulated cut-v1. This is not the hosted project’s current state. Brief save timestamps unavailable." : `Source: Saved Brief revision ${answer.source.revision} (${answer.source.briefRevisionId}). Saved timestamp unavailable.`}</p>
    </AskBriskInsight> : null}
  </BriefAssistantPanel>;
}
