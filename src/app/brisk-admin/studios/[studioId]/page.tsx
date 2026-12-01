import { StudioAccountScreen } from "@/components/brisk-admin/StudioAccount";

export default async function StudioAccountPage({ params }: { params: Promise<{ studioId: string }> }) {
  const { studioId } = await params;
  return <StudioAccountScreen key={studioId} studioId={studioId} />;
}
