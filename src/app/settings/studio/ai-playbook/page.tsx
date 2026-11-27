import { redirect } from "next/navigation";
import { StudioAiPlaybookPage } from "@/components/settings/StudioAiPlaybookPage";
import { StudioSettingsShell } from "@/components/settings/StudioSettingsShell";

export default async function StudioAiPlaybookRoute({ searchParams }: { searchParams: Promise<{tab?: string}> }) {
  const { tab } = await searchParams;
  if (tab === "references") redirect("/settings/studio/video-references");
  return (
    <StudioSettingsShell sectionId="ai-playbook">
      <StudioAiPlaybookPage />
    </StudioSettingsShell>
  );
}
