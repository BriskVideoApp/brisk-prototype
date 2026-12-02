"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Textarea } from "../../../Brisk DS/src/app/components/Textarea";
import { ConfirmationDialog } from "../../../Brisk DS/src/app/components/ConfirmationDialog";
import { BriskSelect } from "@/components/form/BriskSelect";
import { useBriskAi } from "@/components/ai/BriskAiContext";
import { useStudioSettingsUnsavedChanges } from "./StudioSettingsShell";
import { DsIcon } from "@/components/video-review/DsIcon";
import { initialStudioAiPlaybook, type StudioAiPlaybook } from "@/data/brisk-ai";
import { briskReplyStyle, maxPlaybookCharacters, filmmakerPlaybookExamples } from "@/data/studio-ai-playbook";
import styles from "./StudioAiPlaybookPage.module.css";

export function StudioAiPlaybookPage() {
  const { playbook, standardInstructions, updatePlaybook, sessionKey } = useBriskAi();
  const { setHasUnsavedChanges } = useStudioSettingsUnsavedChanges();
  // Follow hydrated saved settings until the first local edit.
  const [edited, setEdited] = useState<StudioAiPlaybook | null>(null);
  const draft = edited ?? playbook;
  const [exampleId, setExampleId] = useState<string>(filmmakerPlaybookExamples[0].id);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [restoring, setRestoring] = useState(false);
  const changed = JSON.stringify(draft) !== JSON.stringify(playbook);
  const standard = draft.customInstructions === standardInstructions && draft.defaultModeId === "standard-filmmaker";
  const example = filmmakerPlaybookExamples.find((item) => item.id === exampleId) ?? filmmakerPlaybookExamples[0];
  const patch = (update: Partial<StudioAiPlaybook>) => setEdited({ ...draft, ...update });

  useEffect(() => { setEdited(null); setError(""); setRestoring(false); }, [sessionKey]);
  useEffect(() => setHasUnsavedChanges(changed), [changed, setHasUnsavedChanges]);
  useEffect(() => () => setHasUnsavedChanges(false), [setHasUnsavedChanges]);
  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 3600);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed) return;
    if (!draft.customInstructions.trim()) { setError("Add instructions or restore the standard filmmaker."); return; }
    if (draft.customInstructions.length > maxPlaybookCharacters) { setError(`Keep your instructions within ${maxPlaybookCharacters} characters.`); return; }
    updatePlaybook({ ...draft, referenceLinks: playbook.referenceLinks, exampleReferences: playbook.exampleReferences });
    setEdited(null); setError(""); setHasUnsavedChanges(false); setToast("AI Playbook saved.");
  }
  function cancel() { setEdited(null); setError(""); setHasUnsavedChanges(false); }
  return <section className="studio-settings-section" aria-label="Studio AI Playbook">
    <div className={styles.layout}>
      <form className="studio-production-form" onSubmit={save} noValidate>
        <div>
          <h2 className="headings-xs-bold">{standard ? "Standard filmmaker" : "Custom filmmaker"}</h2>
          <p className="paragraph-s studio-review-dialog-note">Edit the filmmaker instructions to guide your Studio’s Brief drafts, project replies and rewrites in this browser.</p>
        </div>
        <div>
          <h3 className="label-s-semibold">Brisk’s default reply style</h3>
          <p className="paragraph-s studio-review-dialog-note">{briskReplyStyle}</p>
        </div>
        <div className={styles.fields}>
              <Textarea label="Filmmaker instructions" maxLength={maxPlaybookCharacters} rows={9} value={draft.customInstructions} onChange={(event) => { patch({ customInstructions: event.target.value }); setError(""); }} />
              <div><Button size="S" variant="ghost" disabled={standard} onClick={() => setRestoring(true)}>Restore standard filmmaker</Button></div>
        </div>
        {error ? <p className="paragraph-s" role="alert">{error}</p> : null}
        <div className="studio-settings-form-actions"><Button size="S" variant="secondary" disabled={!changed} onClick={cancel}>Cancel</Button><Button size="S" type="submit" disabled={!changed}>Save AI Playbook</Button></div>
      </form>
      <aside className={`studio-production-form ${styles.preview}`} aria-label="Filmmaker example preview">
        <div><h2 className="headings-xs-bold">Example conversation</h2><p className="paragraph-s studio-review-dialog-note">Explore how the standard filmmaker can help.</p></div>
        <BriskSelect ariaLabel="Example conversation" clearable={false} searchable={false} options={filmmakerPlaybookExamples.map((item) => ({ value: item.id, label: item.label }))} value={exampleId} placeholder="Choose an example" onChange={(value) => { if (value) setExampleId(value); }} />
        <article className="brisk-ai-message is-user" aria-label="You"><p className="paragraph-s">{example.prompt}</p></article>
        <article className="brisk-ai-message is-assistant" aria-label="Brisk"><p className="paragraph-s">{example.reply}</p></article>
        <p className="paragraph-s studio-review-dialog-note">Demo examples, not live AI responses. Editing instructions does not change this preview.</p>
      </aside>
    </div>
    <p className="paragraph-s studio-review-dialog-note">Studio guidance works alongside project context and Client Brand Kits. It cannot change permissions or make internal information visible to Clients.</p>
    {restoring ? <ConfirmationDialog title="Restore standard filmmaker?" description="This replaces your draft instructions and creative settings. Save the playbook to apply it." confirmLabel="Restore standard" onCancel={() => setRestoring(false)} onConfirm={() => { setEdited({ ...initialStudioAiPlaybook, customInstructions: standardInstructions, exampleReferences: [...draft.exampleReferences], referenceLinks: [...draft.referenceLinks] }); setRestoring(false); setError(""); }} /> : null}
    {toast ? <div className="studio-settings-toast label-s-semibold" role="status"><DsIcon name="check-circle" size={16} />{toast}</div> : null}
  </section>;
}
