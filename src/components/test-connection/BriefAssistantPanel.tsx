import type { ReactNode } from "react";
/** Existing connected Brief assistant section composition, shared unchanged. */
export function BriefAssistantPanel({ label, title, description, children }: {
  label: string; title: string; description: string; children: ReactNode;
}) {
  return <section className="brief-section-panel" aria-label={label}>
    <h2 className="headings-s-bold">{title}</h2>
    <p className="paragraph-s">{description}</p>
    {children}
  </section>;
}
