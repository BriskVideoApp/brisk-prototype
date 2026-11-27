"use client";

import { getReferenceEmbedUrl } from "@/data/reference-embed";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "../../../Brisk DS/src/app/components/IconButton";
import { Checkbox } from "../../../Brisk DS/src/app/components/Checkbox";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { EditingDialog } from "../../../Brisk DS/src/app/components/EditingDialog";
import { ConfirmationDialog } from "../../../Brisk DS/src/app/components/ConfirmationDialog";
import { BriskSelect } from "@/components/form/BriskSelect";
import { useBriskAi } from "@/components/ai/BriskAiContext";
import { usePrototypeRole } from "@/components/navigation/PrototypeRoleContext";
import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { ActionMenu } from "@/components/brand-kits/AssetManagement";
import { DsIcon } from "@/components/video-review/DsIcon";
import { BriskAiProgress } from "@/components/ai/BriskAiProgress";
import { ReferenceUpload } from "./ReferenceUpload";
import { ReferenceEditor } from "./ReferenceEditor";
import { analyseSavedVideo, videoPath, playVideo, removeVideo } from "./reference-video";
import { sourceUrl, timecode, useStudioReferences, type Aspect, type StudioReference } from "./useStudioReferences";

type NoteActions = {
  uploadAnalysing: boolean;
  onEdit?: () => void;
  onAnalyse?: (path: string, signal: AbortSignal) => Promise<void>;
};

function ReferenceDetails({ reference, studio, initiallyOpen, ...actions }: NoteActions & { reference: StudioReference; studio: string; initiallyOpen: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  return <details open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="label-s-semibold">
      <DsIcon name="caret-right" size={14} />
      <span>{reference.title}</span>
    </summary>
    {open && <ReferenceNotes key={reference.url} reference={reference} studio={studio} {...actions} />}
  </details>;
}

function ReferenceNotes({ reference, studio, onEdit, onAnalyse, uploadAnalysing }: NoteActions & { reference: StudioReference; studio: string }) {
  const { withReferenceClient } = usePrototypeState();
  const [signedUrl, setSignedUrl] = useState("");
  const [error, setError] = useState("");
  const [analysisStatus, setAnalysisStatus] = useState("");
  const [analysing, setAnalysing] = useState(false);
  const analysis = useRef<AbortController | null>(null);
  useEffect(() => () => analysis.current?.abort(), []);
  const path = videoPath(reference.url, studio);
  const link = sourceUrl(reference.url);
  const embed = getReferenceEmbedUrl(reference.url);
  const directVideo = link && /\.(mp4|m4v|webm|mov|ogv)$/i.test(new URL(link).pathname) ? link : "";
  const source = path ? signedUrl : directVideo;

  useEffect(() => {
    if (!path) return;
    let current = true;
    withReferenceClient(client => playVideo(client, path)).then(
      url => { if (current) setSignedUrl(url); },
      () => { if (current) setError("Couldn’t open this video. Close and reopen it to try again."); },
    );
    return () => { current = false; };
  }, [path, withReferenceClient]);

  async function analyse() {
    if (!path || !onAnalyse || analysis.current) return;
    const controller = new AbortController();
    analysis.current = controller;
    setAnalysing(true);
    setAnalysisStatus("");
    try {
      await onAnalyse(path, controller.signal);
    } catch (cause) {
      if (!controller.signal.aborted) setAnalysisStatus((cause as Error).message);
    } finally {
      if (!controller.signal.aborted) setAnalysing(false);
      analysis.current = null;
    }
  }

  return <div className="reference-notes">
    <div className="reference-media">
    {source && !error && <video controls autoPlay muted playsInline className="reference-player" src={source} aria-label={reference.title}
      onError={() => setError("Couldn’t play this video. Close and reopen it to try again.")} />}
    {path && !source && !error && <p role="status">Loading video…</p>}
    {error && <p role="status">{error}</p>}
    {embed && <iframe className="reference-player" src={embed + "?autoplay=1&" + (embed.startsWith("https://www.youtube.com/") ? "mute=1" : "muted=1")}
      title={reference.title} allow="autoplay; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
    {!path && link && <a href={link} target="_blank" rel="noreferrer">{reference.url}</a>}
    </div>
    <aside className="reference-note-panel" aria-label="Reference notes">
      <header>
        <h3 className="label-m-semibold">Notes</h3>
        {onEdit && <IconButton aria-label="Edit reference notes" tooltipAlign="end" onClick={onEdit}><DsIcon name="pencil-simple" size={14} /></IconButton>}
      </header>
      {reference.notes.map(note => <div key={note.aspect}>
        {note.aspect !== "Other" && <span className="brief-reference-tag label-xs-semibold">{note.aspect}</span>}
        <ul>{note.note.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map((line, i) => <li key={i}>{line.replace(/^[-•]\s+/, "")}</li>)}
          {note.moments.map((moment, i) => <li key={`moment-${i}`}>{timecode(moment.start)}–{timecode(moment.end)} · {moment.note}</li>)}
        </ul>
      </div>)}
      {!reference.notes.length && (path && onAnalyse
        ? analysing || uploadAnalysing ? <BriskAiProgress label="Analysing video…" /> : <Button size="S" variant="ghost" onClick={analyse}>Analyse video</Button>
        : <p>No notes yet.</p>)}
      {analysisStatus && <p role="status">{analysisStatus}</p>}
    </aside>
  </div>;
}

export function ProjectReferencePicker({ project }: { project: string }) {
  const [open, setOpen] = useState(false);
  const { selectedRole, hasLoadedRole, projectRolePreview } = usePrototypeRole();
  if (!hasLoadedRole || selectedRole !== "Studio Staff" || projectRolePreview) return null;
  return <><Button size="S" variant="ghost" onClick={() => setOpen(true)}>Video References</Button>
    {open && <EditingDialog title="Video References" onCancel={() => setOpen(false)} actions={<Button size="S" onClick={() => setOpen(false)}>Done</Button>}>
      <StudioReferences project={project} />
    </EditingDialog>}
  </>;
}

type LibraryPick = {
  added: readonly {id: string; source: string}[];
  onPick: (video: StudioReference, studio: string) => void;
};

type LibraryProps = {
  project?: string;
  initialStudio?: string;
  expandedReference?: string;
  pick?: LibraryPick;
};

export function BriefLibraryPicker({ disabled, added, onPick }: LibraryPick & { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const { selectedAccessLevel, hasLoadedRole, projectRolePreview } = usePrototypeRole();
  if (!hasLoadedRole || projectRolePreview || !["studio-admin", "studio-staff"].includes(selectedAccessLevel)) return null;
  return <>
    <Button size="S" variant="secondary" disabled={disabled} onClick={() => setOpen(true)}>Choose from library</Button>
    {open && <EditingDialog title="Video References" onCancel={() => setOpen(false)} actions={<Button size="S" variant="secondary" onClick={() => setOpen(false)}>Close</Button>}>
      <StudioReferences pick={{added, onPick: (video, studio) => { onPick(video, studio); setOpen(false); }}} />
    </EditingDialog>}
  </>;
}

export function StudioReferences(props: LibraryProps) {
  const { state, hasHydrated } = usePrototypeState();
  const { hasLoadedRole, selectedAccessLevel, projectRolePreview } = usePrototypeRole();
  if (!hasHydrated || !hasLoadedRole) return null;
  if (projectRolePreview || !["studio-admin", "studio-staff"].includes(selectedAccessLevel)) {
    return <p>Studio references are private to Studio Admins and Staff.</p>;
  }
  return <ReferenceLibrary key={JSON.stringify([state.session.activeWorkspaceId, state.session.activeUserId, selectedAccessLevel, props.project, props.initialStudio])}
    {...props} />;
}

function ReferenceLibrary({ project, initialStudio, expandedReference, pick }: LibraryProps) {
  const { state, withReferenceClient } = usePrototypeState();
  const { canManageStudio } = usePrototypeRole();
  const [requested, setRequested] = useState(initialStudio ?? "");
  const { library, save, refresh, localProject } = useStudioReferences(true, project, requested);
  const { playbook, updatePlaybook } = useBriskAi();
  const [analysingUrl, setAnalysingUrl] = useState("");
  const [reviewedId, setReviewedId] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<StudioReference | "link" | null>(null);
  const [removing, setRemoving] = useState<StudioReference | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [selection, setSelection] = useState<{ id: string; aspects: Aspect[] } | null>(null);
  if (!library) return <p role="status">Loading Studio references…</p>;
  const managing = !project && !pick;
  const empty = library.rows.length === 0;
  const legacy = library.studio === state.session.activeWorkspaceId && canManageStudio ? playbook.referenceLinks : [];
  const rows = library.rows.filter(r => [r.title, r.url, ...r.notes.flatMap(n => [n.aspect, n.note, ...n.moments.map(m => m.note)])].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  async function change(task: () => Promise<void>) {
    setBusy(true); setMessage("");
    try { await task(); } catch(e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  }
  return <div className="reference-library">
    {library.error && <div role="status"><p>{library.error}</p><Button size="S" variant="secondary" onClick={refresh}>Refresh</Button> <Link href="/studio-onboard">Studio sign-in</Link></div>}
    {!project && library.studios.length > 1 && <BriskSelect ariaLabel="Studio library" value={library.studio} placeholder="Choose Studio" searchable={false}
      options={library.studios.map(s => ({ value:s.id, label:s.name }))} onChange={id => {setEditing(null); setRemoving(null); setQuery(""); setRequested(id || "");}} />}
    {!library.studio && !library.error && <p>{library.studios.length && !project ? "Choose your Studio to browse references." : "This workspace has no accessible shared Studio library."}</p>}
    {library.studio && <>
      <div className={empty && managing ? "studio-team-empty-state reference-empty" : "reference-tools"}>
        {empty && managing ? <h2 className="headings-xs-bold">Add your first reference</h2> : null}
        {!empty && <Input aria-label="Search references" placeholder="Search references" type="search" size="S" iconStart={<DsIcon name="search" size={16} />}
          value={query} onChange={e => setQuery(e.target.value)} />}
        {managing && <div className="reference-toolbar-actions">
          <ReferenceUpload key={library.studio} studio={library.studio} save={save} onAnalysing={setAnalysingUrl} onReviewed={id => {setQuery(""); setReviewedId(id);}} />
          <Button size="S" variant="secondary" onClick={() => setEditing("link")}>Add link</Button>
        </div>}
      </div>
      {managing && legacy.length > 0 && <Button size="S" variant="secondary" disabled={busy} onClick={() => void change(async () => {
        const imported = new Set<string>();
        for (const link of legacy) {
          const url = sourceUrl(link);
          if (url) { await save("import", { url, title: new URL(url).hostname }); imported.add(link); }
        }
        updatePlaybook({ ...playbook, referenceLinks: legacy.filter(link => !imported.has(link)) });
        setMessage(imported.size ? "Saved Playbook links are in the library." : "The saved links need a valid video URL.");
      })}>Bring in saved Playbook links</Button>}
      {managing && canManageStudio && playbook.exampleReferences.length > 0 && <div>
          <p>Previously saved filenames · file contents unavailable</p>
          {playbook.exampleReferences.map(name => <div key={name}>
            {name}<IconButton aria-label={"Remove " + name} onClick={() => updatePlaybook({
              ...playbook, exampleReferences: playbook.exampleReferences.filter(item => item !== name),
            })}><DsIcon name="trash-simple" size={16} /></IconButton>
          </div>)}
        </div>}
      {project && !empty && <p className="paragraph-s">{localProject ? "This preview project keeps its choices in this browser. " : ""}Choose the aspects Brisk can use as sources for this project.</p>}
      {rows.map(r => {
        const alreadyAdded = pick?.added.some(video => video.id === r.id || video.source === r.url);
        return <article id={`reference-${r.id}`} key={r.id} className={project ? "reference-entry" : "reference-entry has-row-menu"}>
        <ReferenceDetails key={String(r.id === (reviewedId || expandedReference))} reference={r} studio={library.studio} initiallyOpen={r.id === (reviewedId || expandedReference)}
          uploadAnalysing={analysingUrl === r.url}
          onEdit={managing && analysingUrl !== r.url ? () => setEditing(r) : undefined}
          onAnalyse={managing ? async (path, signal) => {
            const notes = await withReferenceClient(client => analyseSavedVideo(client, library.studio, path, signal));
            signal.throwIfAborted();
            if (!notes.length) throw new Error("No distinct features found. You can add your own notes.");
            await save("update", {...r, notes});
          } : undefined} />
        {pick ? (
          <Button size="S" variant="secondary" disabled={alreadyAdded}
            aria-label={`Add ${r.title} to Brief`} onClick={() => pick.onPick(r, library.studio)}>
            {alreadyAdded ? "Added" : "Add to Brief"}
          </Button>
        ) : project ? <>
          {r.selected.length > 0 && <p>Included · {r.selected.join(", ")}</p>}
          {selection?.id === r.id ? <fieldset><legend>Include in this project</legend>
            <div className="reference-aspects">{r.notes.map(n => <Checkbox key={n.aspect} label={n.aspect === "Other" ? "Your notes" : n.aspect} checked={selection.aspects.includes(n.aspect)}
              onChange={checked => setSelection({ id:r.id, aspects: checked ? [...selection.aspects,n.aspect] : selection.aspects.filter(a => a!==n.aspect) })} />)}</div>
            <Button size="S" variant="ghost" disabled={busy} onClick={() => setSelection(null)}>Cancel</Button>
            <Button size="S" disabled={busy} onClick={() => void change(async () => { await save("select",{ id:r.id,revision:r.revision,aspects:selection.aspects }); setSelection(null); })}>Save choices</Button>
          </fieldset> : <div className="reference-actions"><Button size="S" variant="secondary" disabled={busy || !r.notes.length} onClick={() => setSelection({ id:r.id, aspects:[...r.selected] })}>{r.selected.length ? "Change aspects" : "Choose aspects"}</Button>
            {r.selected.length > 0 && <Button size="S" variant="ghost" disabled={busy} onClick={() => void change(() => save("select",{ id:r.id,revision:r.revision,aspects:[] }))}>Remove from project</Button>}</div>}
        </> : <ActionMenu label={`Actions for ${r.title}`} items={[
          { label: "Edit", onSelect: () => setEditing(r) },
          { label: "Remove", destructive: true, onSelect: () => setRemoving(r) },
        ]} />}
      </article>;
      })}
      {empty && !managing && <p>No references in this Studio yet.</p>}
      {!empty && !rows.length && <p className="paragraph-s" role="status">No references match this search.</p>}
    </>}
    {message && <p role="status">{message}</p>}
    {editing && library.studio && <ReferenceEditor mode={typeof editing === "string" ? editing : videoPath(editing.url, library.studio) ? "upload" : "link"} reference={typeof editing === "string" ? undefined : editing} onClose={() => setEditing(null)}
      onSave={draft => typeof editing === "string" ? save("create",draft) : save("update",{ ...draft,id:editing.id,revision:editing.revision })} />}
    {removing && <ConfirmationDialog title={"Remove “"+removing.title+"”?"} description="This removes the Studio reference and its project selections." confirmLabel="Remove reference"
      tone="danger" confirmDisabled={busy} onCancel={() => setRemoving(null)} onConfirm={() => void change(async () => {
        await save("delete",{id:removing.id,revision:removing.revision});setRemoving(null);
        const path = videoPath(removing.url, library.studio);
        if (path) await withReferenceClient(client => removeVideo(client, path));
      })} />}
  </div>;
}
