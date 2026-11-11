import type { ReactNode } from "react";

/** Shared approved Studio sign-in composition. Controls remain DS components. */
export function StudioEntryCard({ labelledBy, children }: { labelledBy: string; children: ReactNode }) {
  return <main className="studio-onboard-entry studio-sign-up-entry">
    <section className="studio-sign-in-card" aria-labelledby={labelledBy}>{children}</section>
  </main>;
}
