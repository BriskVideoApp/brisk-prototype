import { AskBriskInsight } from "../ai/AskBriskInsight";
import type { OfflineBriefAnswer as Answer } from "@/backend/offline-brief-pilot";

/** Shared answer presentation for the offline fixture and flagged simulation. */
export function OfflineBriefAnswer({ answer, preview = false }: { answer: Answer; preview?: boolean }) {
  return <AskBriskInsight eyebrow={preview ? "Brisk · Simulated preview" : "Brisk · Offline simulation"} title={answer.question}>
    <p className="paragraph-s">{answer.summary}</p>
    <p className="paragraph-s">{answer.nextStep}</p>
    <p className="paragraph-s">{answer.limitation}</p>
    <p className="label-xs-semibold">Source: {answer.source.label}</p>
  </AskBriskInsight>;
}
