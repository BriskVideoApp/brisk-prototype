"use client";

import { requestPassageRewrite } from "@/components/ai/requestPassageRewrite";
import { useBriskAi } from "@/components/ai/BriskAiContext";
import { BriefPage } from "@/components/brief/BriefPage";
import { ProjectCostsPage } from "@/components/costs/ProjectCostsPage";
import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { parseBriefDraftResult } from "@/backend/ask-brisk-draft";
import { selectProject, selectProjectBrief } from "@/data/prototype-state";
import { ProjectUnavailable } from "./CanonicalStageProject";

export function CanonicalProjectBriefRoute({ projectId, askBriskDraft = false, production = false }: {
  projectId: string; askBriskDraft?: boolean; production?: boolean;
}) {
  const { state, hasHydrated, updateProjectBrief, getOnboardedBearer } = usePrototypeState();
  const { sessionKey } = useBriskAi();
  if (!hasHydrated) return null;
  const project = selectProject(state, projectId);
  const brief = selectProjectBrief(state, projectId);
  const workspace = state.workspaces.find((candidate) => candidate.id === state.session.activeWorkspaceId);
  if (!project || !brief) return hasHydrated ? <ProjectUnavailable /> : null;
  return (
    <BriefPage
      key={JSON.stringify([sessionKey, projectId])}
      project={project}
      studioName={workspace?.name ?? "Studio"}
      initialFields={brief.fields}
      briefConfiguration={brief.configuration}
      onFieldsChange={(fields) => updateProjectBrief(project.id, fields)}
      requestDescriptionRewrite={askBriskDraft || (production && process.env.NEXT_PUBLIC_BRISK_PRODUCTION_ASK_BRISK === "enabled")
        ? (request, signal) => requestPassageRewrite("brief-rewrite", getOnboardedBearer,
          { ...request, workspaceId: project.workspaceId, projectId: project.id }, signal)
        : undefined}
      requestAiDraft={askBriskDraft || production ? async request => {
        const bearer = await getOnboardedBearer();
        if (!bearer) throw new Error("Sign in to Brisk in this tab before requesting an AI draft.");
        const response = await fetch(production ? "/api/studio/brief-draft" : "/api/test/ask-brisk/brief-draft", {
          method: "POST", headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
          body: JSON.stringify(production ? { ...request, workspaceId: project.workspaceId, projectId: project.id } : request),
          mode: "same-origin", redirect: "error", cache: "no-store",
        });
        if (response.status === 409) throw new Error("The AI budget is unavailable or too low for another draft.");
        if (response.status === 422) {
          const payload = await response.json();
          if (payload.error?.code === "BRIEF_SOURCE_UNREADABLE") {
            throw new Error("I couldn’t read the page you attached. Add a public link or paste the relevant text.");
          }
          if (payload.error?.code === "BRIEF_SOURCE_TOO_LONG") {
            throw new Error("The attached pages are too large for the AI to read together. Try one page at a time, or paste the section you want to use.");
          }
          throw new Error("Add a short description or shorten the notes, then try again.");
        }
        const result = response.ok ? parseBriefDraftResult(await response.json(), request.videoTypeOptions) : null;
        if (!result) throw new Error("Brisk couldn’t draft these notes. You can keep editing the Brief manually.");
        return result;
      } : undefined}
    />
  );
}

export function CanonicalProjectCostsRoute({ projectId }: { projectId: string }) {
  const { state, hasHydrated } = usePrototypeState();
  if (!hasHydrated) return null;
  const project = selectProject(state, projectId);
  return project ? <ProjectCostsPage project={project} /> : <ProjectUnavailable />;
}
