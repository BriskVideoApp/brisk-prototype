import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CanonicalProjectFilesRoute, ProjectFilesPage } from "@/components/project/ProjectFilesPage";
import { activeVideoProjects } from "@/data/active-videos/mockData";
import { shadeFolderPreviewEnabled } from "@/data/shade-folder-templates";

export function generateStaticParams() {
  return activeVideoProjects.map((project) => ({
    projectId: project.id,
  }));
}

export default async function ProjectFilesRoute({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const fixtureProject = activeVideoProjects.find((activeProject) => activeProject.id === projectId);
  if (fixtureProject) {
    return <Suspense fallback={null}><ProjectFilesPage project={fixtureProject} /></Suspense>;
  }
  if (!shadeFolderPreviewEnabled) notFound();
  return <Suspense fallback={null}><CanonicalProjectFilesRoute projectId={projectId} /></Suspense>;
}
