export function BriskAiProgress({ label }: { label: string }) {
  return (
    <div className="brisk-ai-processing" role="status">
      <span className="brisk-ai-spinner" aria-hidden="true" />
      <span className="label-s">{label}</span>
    </div>
  );
}
