"use client";
import { workFor } from "@/data/studio-work";
import { useState } from "react";
import Link from "next/link";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { getProjectStageHref } from "@/data/project-fixtures";
import type { VideoProposal } from "./studio-question";

export function StudioVideoProposal({ proposal }: { proposal: VideoProposal }) {
  const { state, createProject } = usePrototypeState();
  const [error, setError] = useState("");
  const [projectId, setProjectId] = useState("");
  const [saving, setSaving] = useState(false);
  async function save() {
    setError("");
    setSaving(true);
    try {
      const template = state.studioBriefTemplates.find((t) => t.workspaceId === state.session.activeWorkspaceId);
      if (!template) throw new Error("Choose a Studio Brief template before creating this video.");
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(proposal.source));
      const intakeKey = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
      const fields = structuredClone(template.fields);
      for (const [key, value] of [
        ["workingTitle", proposal.title],
        ["description", proposal.description],
      ] as const) {
        fields[key] = { ...fields[key], value, confidence: "guess", source: "ai_inferred" };
      }
      const p = createProject({ clientId: proposal.clientId, name: proposal.title, fields, intakeKey });
      if (!p) throw new Error("Brisk could not create this video for the selected client.");
      await workFor(state.session.activeWorkspaceId)?.sync();
      setProjectId(p.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="brisk-ai-message is-assistant" aria-label="Video from email">
      <strong>{proposal.title}</strong>
      <p>{proposal.client}</p>
      <p>{proposal.description}</p>
      {projectId ? (
        <Link href={getProjectStageHref(projectId, "brief")}>Open Brief</Link>
      ) : (
        <Button size="S" variant="primary" disabled={saving} onClick={() => void save()}>
          Create video
        </Button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
