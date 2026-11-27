"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import type { Project, StageKey, StageStatus } from "@/components/active-videos/types";
import { CommentCountBadge } from "@/components/CommentCountBadge";
import { usePrototypeRole } from "@/components/navigation/PrototypeRoleContext";
import {
  getActiveClientPortalDestination,
  getScopedRoleHome,
} from "@/components/navigation/prototypeNavigation";
import { useMediaLibrary } from "@/components/media/MediaLibraryContext";
import { useProjectCompletion } from "@/components/project/ProjectCompletionContext";
import { ProjectReferencePicker } from "@/components/studio-references/StudioReferences";
import { useStageReorder } from "./useStageReorder";
import { useProjectFlow } from "@/components/project/ProjectFlowContext";
import { useProjectStageStatus } from "@/components/project/ProjectStageStatusContext";
import { ProjectFlowAdjuster } from "@/components/production-flow/ProjectFlowAdjuster";
import { ShareActionRow, StageShareControl, type ShareActionRowProps } from "@/components/share/ShareActionRow";
import { useStoryboard } from "@/components/storyboard/StoryboardContext";
import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { usePrototypeViewer } from "@/components/prototype-state/usePrototypeViewer";
import { DsIcon } from "@/components/video-review/DsIcon";
import { getProjectStageHref } from "@/data/project-fixtures";
import { getStagePresentationState } from "@/data/stage-presentation";
import {
  getProductionFlowStageDefinition,
  type ProductionFlowStageKey,
} from "@/data/production-flow";

type ProjectStageHeaderProps = {
  actions?: ReactNode;
  project: Project;
  activeStage?: StageKey | "storyboard";
  activeUtility?: "media" | "files" | "costs" | "chat" | "people" | "settings";
  mediaCount?: number;
  showUtilities?: boolean;
  showProjectShare?: boolean;
};

export function ProjectStageHeader({ actions, activeStage, activeUtility, mediaCount, project, showProjectShare = true }: ProjectStageHeaderProps) {
  const navigationRef = useRef<HTMLDivElement>(null);
  const dashboardTooltipId = `project-stage-dashboard-tooltip-${project.id}`;
  const { completionRecords } = useProjectCompletion();
  const { assetViews } = useMediaLibrary();
  const { getProjectStages } = useProjectStageStatus();
  const { getStoryboardStatus } = useStoryboard();
  const { getProjectFlow, reorderProjectStage } = useProjectFlow();
  const projectStages = getProjectStages(project);
  const storyboardStatus = getStoryboardStatus(project.id);
  const projectFlow = getProjectFlow(project);
  const flowStageOrder = projectFlow.stages.join(",");
  const projectHeaderStages = projectFlow.stages.map((stage) => getProductionFlowStageDefinition(stage, projectFlow.postProductionTerm));
  const isProjectDelivered = project.status === "Completed" || Boolean(completionRecords[project.id]);
  const currentStageKey = activeUtility ? undefined : activeStage ?? getCurrentProjectStage(projectHeaderStages, projectStages, storyboardStatus)?.key;
  const { selectedRole } = usePrototypeRole();
  const reorder = useStageReorder(projectFlow.stages, selectedRole === "Studio Staff", (stage, before) => reorderProjectStage(project, stage, before));
  const dragged = projectHeaderStages.find(stage => stage.key === reorder.drag?.stage);
  const { state } = usePrototypeState();
  const viewer = usePrototypeViewer();
  const studioName = state.workspaces.find((workspace) => workspace.id === state.session.activeWorkspaceId)?.name ?? "Studio";
  const projectClient = state.clients.find((client) => client.workspaceId === state.session.activeWorkspaceId && client.id === project.clientId) ?? null;
  const clientPortalHref = getActiveClientPortalDestination(state, viewer);
  const homeHref = getScopedRoleHome(selectedRole, clientPortalHref);
  const dashboardHref = selectedRole === "Customer" ? homeHref
    : selectedRole === "Studio Staff" && projectClient
      ? `/workspaces/${encodeURIComponent(projectClient.workspaceId)}/clients/${encodeURIComponent(projectClient.id)}/portal?studio-preview=1`
      : "/active-videos";
  const projectMediaCount = mediaCount ?? assetViews.filter((asset) => asset.projectId === project.id && !asset.archivedAt && asset.collection === "media").length;
  const mediaTooltip = projectMediaCount > 0
    ? `${projectMediaCount} media ${projectMediaCount === 1 ? "file" : "files"}`
    : "0 media files";
  const mediaLabel = "Media";
  const mediaHref = getProjectStageHref(project.id, "media");
  const projectShareProps = {
    context: "project",
    scopeType: "project",
    shareTitle: project.name,
    userRole: selectedRole,
    projectName: project.name,
    studioName,
    customerName: project.clientName,
    copyLinkLabel: "Share project",
    shareUrl: `/projects/${project.id}/stages/brief`,
  } satisfies ShareActionRowProps;

  useEffect(() => {
    const navigation = navigationRef.current;
    if (!navigation) return;

    const revealCurrentItem = () => {
      const currentItem = navigation.querySelector<HTMLElement>(".project-stage-step.is-current");
      if (!currentItem || navigation.scrollWidth <= navigation.clientWidth) return;
      const navigationBounds = navigation.getBoundingClientRect();
      const itemBounds = currentItem.getBoundingClientRect();

      // Reveal the selected item within the strip without moving the page vertically.
      if (itemBounds.left < navigationBounds.left) {
        navigation.scrollLeft += itemBounds.left - navigationBounds.left;
      } else if (itemBounds.right > navigationBounds.right) {
        navigation.scrollLeft += itemBounds.right - navigationBounds.right;
      }
    };

    revealCurrentItem();
    const observer = new ResizeObserver(revealCurrentItem);
    observer.observe(navigation);
    return () => observer.disconnect();
  }, [project.id, currentStageKey, activeUtility, flowStageOrder]);

  return (
      <header className="project-stage-header" aria-label="Project stage progress">
        <div className="project-stage-brand-strip" aria-label={`${project.clientBadge} / ${project.name}`}>
          <div className="project-stage-identity">
            <Link
              className="project-stage-dashboard-link"
              href={dashboardHref}
              aria-label="Back to dashboard"
              aria-describedby={dashboardTooltipId}
            >
              <DsIcon name="arrow-left" size={18} />
              <span className="project-stage-dashboard-tooltip" id={dashboardTooltipId} role="tooltip">
                Back to dashboard
              </span>
            </Link>
            {selectedRole === "Customer" ? (
              <span className="project-stage-client-badge project-stage-client-identity label-xs-semibold">
                {projectClient?.logoUrl ? <img src={projectClient.logoUrl} alt="" /> : null}
                {projectClient?.name ?? project.clientName}
              </span>
            ) : <span className="project-stage-client-badge label-xs-semibold">{project.clientBadge}</span>}
            <span className="project-stage-identity-divider" aria-hidden="true">
              /
            </span>
            <span className="project-stage-project-title">{project.name}</span>
          </div>
          <div className="project-stage-header-actions">
            {showProjectShare ? activeUtility === "media"
              ? <StageShareControl {...projectShareProps} context="media" scopeType="stage" shareTitle="Media" shareUrl={mediaHref} allowProjectScope />
              : <ShareActionRow {...projectShareProps} showSend={false} showApprove={false} />
              : null}
            {(activeStage === "brief" || activeStage === "script" || activeStage === "edit") && <ProjectReferencePicker key={project.id} project={project.id} />}
            {actions}
          </div>
        </div>
        <div className="project-stage-flow-area" aria-label={`${project.clientBadge} ${project.name}`}>
          <div className="project-stage-flow-navigation" ref={navigationRef}>
            <ol
              ref={reorder.track}
              className="project-stage-track"
              data-dragging={dragged ? true : undefined}
              aria-label="Sequential production stages"
              style={{ gridTemplateColumns: `repeat(${Math.max(projectHeaderStages.length, 1)}, minmax(0, 1fr))` }}
            >
              {projectHeaderStages.map((stage, index) => {
                const storedStatus = stage.key === "storyboard" ? storyboardStatus : projectStages[stage.key];
                const status: StageStatus = isProjectDelivered ? { state: "done" } : storedStatus;
                const presentationState = getStagePresentationState(status, studioName, project.clientName);
                const href = getProjectStageHref(project.id, stage.key);
                const isCurrentStage = stage.key === currentStageKey;
                const statusLabel = getProjectStageStatusLabel(presentationState, project.clientName, studioName);
                const dragHandlers = reorder.handlers(stage.key);
                const chipContent = (
                  <span className="project-stage-icon-surface" aria-hidden="true">
                    <DsIcon name={stage.icon} size={24} />
                  </span>
                );

                return (
                  <li
                    key={stage.key}
                    className={`project-stage-step is-${presentationState} ${isCurrentStage ? "is-current" : ""}`}
                    data-flow-stage={stage.key}
                    data-lifted={stage.key === dragged?.key || undefined}
                    data-insert-after={index === projectHeaderStages.length - 1 && reorder.drag?.before === null || undefined}
                    data-insert-before={stage.key === reorder.drag?.before || undefined}
                    {...dragHandlers}
                  >
                    {href ? (
                      <Link
                        className="project-stage-chip"
                        data-tooltip={statusLabel}
                        draggable={selectedRole === "Studio Staff" ? false : undefined}
                        aria-keyshortcuts={dragHandlers["data-reorderable"] ? "Alt+ArrowLeft Alt+ArrowRight" : undefined}
                        href={href}
                        aria-label={`${getProjectStageLinkLabel(stage.key, stage.label)}: ${statusLabel}`}
                        aria-current={isCurrentStage ? "step" : undefined}
                      >
                        {chipContent}
                      </Link>
                    ) : (
                      <span
                        className="project-stage-chip"
                        data-tooltip={statusLabel}
                        aria-label={`${stage.label}: ${statusLabel}`}
                        role="img"
                      >
                        {chipContent}
                      </span>
                    )}
                    <span className="project-stage-label label-xs-semibold">{stage.label}</span>
                    {index < projectHeaderStages.length - 1 ? (
                      <span className="project-stage-connector" aria-hidden="true">
                        <DsIcon name="caret-right" size={24} />
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ol>
            <div className={`project-stage-step project-stage-media-step ${activeUtility === "media" ? "is-current" : ""}`}>
              {mediaHref ? <Link
                className="project-stage-chip"
                data-tooltip={mediaTooltip}
                href={mediaHref}
                aria-current={activeUtility === "media" ? "page" : undefined}
                aria-label={`${mediaLabel}. ${mediaTooltip}`}
              >
                <span className="project-stage-icon-surface" aria-hidden="true">
                  <DsIcon name="image-square" size={24} />
                  <CommentCountBadge
                    count={projectMediaCount}
                    label={`${projectMediaCount} media ${projectMediaCount === 1 ? "file" : "files"}`}
                    showZero
                  />
                </span>
              </Link> : <span
                className="project-stage-chip"
                data-tooltip={mediaTooltip}
                aria-label={`${mediaLabel}. ${mediaTooltip}`}
                role="img"
              >
                <span className="project-stage-icon-surface" aria-hidden="true">
                  <DsIcon name="image-square" size={24} />
                  <CommentCountBadge
                    count={projectMediaCount}
                    label={`${projectMediaCount} media ${projectMediaCount === 1 ? "file" : "files"}`}
                    showZero
                  />
                </span>
              </span>}
              <span className="project-stage-label label-xs-semibold">{mediaLabel}</span>
            </div>
          </div>
          {dragged && reorder.drag && <div aria-hidden="true" className="column-drag-ghost project-stage-drag-ghost label-s-semibold"
            style={{ left: reorder.drag.x, top: reorder.drag.y }}>
            <DsIcon name={dragged.icon} size={20} />{dragged.label}
          </div>}
          {selectedRole === "Studio Staff" ? (
            <div className="project-stage-flow-adjuster">
              <ProjectFlowAdjuster project={project} />
            </div>
          ) : null}
        </div>
      </header>
  );
}

function getCurrentProjectStage(
  flowStages: Array<{ key: ProductionFlowStageKey }>,
  statuses: Record<StageKey, StageStatus>,
  storyboardStatus: StageStatus,
) {
  return flowStages.find((stage) => (
    stage.key === "storyboard" ? storyboardStatus.state !== "done" : statuses[stage.key].state !== "done"
  ))
    ?? flowStages[flowStages.length - 1];
}

function getProjectStageLinkLabel(stage: ProductionFlowStageKey, label: string) {
  return stage === "edit" ? "Video Review" : label;
}

function getProjectStageStatusLabel(
  state: StageStatus["state"],
  clientName: string,
  studioName: string,
) {
  if (state === "waiting") {
    return `Waiting on ${clientName || "Client"}`;
  }

  if (state === "in_progress") {
    return `Waiting on ${studioName || "Studio"}`;
  }

  if (state === "done") {
    return "Approved";
  }

  return "Not started";
}
