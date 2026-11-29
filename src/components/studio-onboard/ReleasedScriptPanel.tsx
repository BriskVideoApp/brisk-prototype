"use client";

import { useEffect, useState } from "react";
import { readReleasedScript } from "@/backend/shared-script";
import type { TestSdkClient } from "@/backend/test-session";
import type { ReleasedScript } from "@/data/shared-script";

export function ReleasedScriptPanel({ client, project }: { client: TestSdkClient; project: string }) {
  const [open, setOpen] = useState(false);
  const [script, setScript] = useState<ReleasedScript | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    if (!open) return;
    let request = 0;
    async function refresh() {
      const id = ++request;
      try {
        const latest = await readReleasedScript(client, project);
        if (id === request) { setScript(latest); setStatus("ready"); }
      } catch {
        if (id === request) { setScript(null); setStatus("error"); }
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    return () => { request++; window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [client, project, open]);

  return <details onToggle={event => {
    setScript(null);
    setStatus("loading");
    setOpen(event.currentTarget.open);
  }}>
    <summary>Script</summary>
    {open && <section className="brief-section-panel" aria-label="Released Script">
      {status === "loading" && <p role="status">Opening Script…</p>}
      {status === "error" && <p role="status">Brisk couldn’t open the Script.</p>}
      {status === "ready" && !script && <p>The Studio hasn’t shared a Script yet.</p>}
      {script && <>
        <h2 className="headings-s-bold">Script {script.label}</h2>
        <ol>{script.rows.filter(row => row.words.trim() || row.visuals.trim()).map((row, index) =>
          <li key={`${row.id}-${index}`}>
            {row.words && <p className="paragraph-s whitespace-pre-wrap">{row.words}</p>}
            {row.visuals && <p className="paragraph-s whitespace-pre-wrap"><strong>Visuals</strong> {row.visuals}</p>}
          </li>)}</ol>
      </>}
    </section>}
  </details>;
}
