import { StudioSettingsShell } from "@/components/settings/StudioSettingsShell";
import { StudioReferences } from "@/components/studio-references/StudioReferences";

export default async function VideoReferencesPage({ searchParams }: { searchParams: Promise<{ studio?: string; reference?: string }> }) {
  const { studio, reference } = await searchParams;
  return <StudioSettingsShell sectionId="video-references">
    <section className="studio-settings-section" aria-label="Video References library">
      <StudioReferences initialStudio={studio} expandedReference={reference} />
    </section>
  </StudioSettingsShell>;
}
