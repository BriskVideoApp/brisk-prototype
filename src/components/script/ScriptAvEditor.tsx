"use client";

import { StoryboardPicture } from "@/components/ai/StoryboardPicture";
import { ScriptSketchEditor } from "./ScriptSketchEditor";
import type { StoryboardSketch } from "@/data/brisk-ai";
import { ConfirmationDialog } from "../../../Brisk DS/src/app/components/ConfirmationDialog";

import { Button } from "../../../Brisk DS/src/app/components/Button";
import { DsIcon } from "@/components/video-review/DsIcon";
import { MagnificStockPreview } from "@/components/stock-footage/MagnificStockPreview";
import { magnificClipId, magnificUrl, type MagnificClipReference, type MagnificPreviewTarget } from "@/data/stock-footage";
import { scriptMagnificClips, scriptMediaHref, scriptVisualLinkUrls } from "@/data/script-visuals";
import { normaliseBoldTextMarks, scriptTextMarksKey } from "@/data/script-text-marks";
import {
  type ScriptComment,
  type ScriptDensity,
  type ScriptMediaItem,
  type ScriptMediaType,
  type ScriptRow,
  type ScriptTextField,
  type ScriptTextMark,
} from "@/data/script";
import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type ComponentPropsWithRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { RowDragHandle } from "@/components/script/RowDragHandle";
import { ScriptAnnotationPin } from "@/components/script/ScriptAnnotationPin";
import { ScriptLinkPreview, type ScriptLinkPreviewLookup } from "@/components/script/ScriptLinkPreview";
import { ScriptMediaPicker, scriptMediaPickerOptions } from "@/components/script/ScriptMediaPicker";
import {
  emptyScriptPlaceholderRow,
  getRowLabel,
  getRowNumber,
  resizeTextAreaToContent,
  scriptSurfaceId,
} from "@/components/script/script-editor-utils";
import type { ScriptRowUniversalAnchor } from "@/components/script/script-editor-utils";
import { scriptVisualFileKey, scriptVisualFiles } from "@/components/script/script-local-visuals";

type TextRange = {
  start: number;
  end: number;
};

type StockPreview = Pick<MagnificClipReference, "preview" | "thumbnail"> & { title?: string };
type StockPreviewLookup = (target: MagnificPreviewTarget, signal: AbortSignal) => Promise<StockPreview | null>;

const scriptRowMediaPickerOptions = scriptMediaPickerOptions.map(option => option.value === "stock"
  ? { ...option, href: "https://www.magnific.com/videos", target: "_blank", rel: "noreferrer" }
  : option);

function ScriptColumnHeaders({
  areVisualsVisible,
  visualsActionLabel,
  onToggleVisuals,
}: {
  areVisualsVisible: boolean;
  visualsActionLabel: string;
  onToggleVisuals: () => void;
}) {
  const showVisualsAction = (
    <div className="script-column-header-actions script-toolbar-trailing-actions">
      <Button
        aria-expanded={false}
        className="script-toolbar-visuals-toggle"
        size="S"
        type="button"
        variant="ghost"
        onClick={onToggleVisuals}
      >
        {visualsActionLabel}
        <DsIcon name="caret-right" size={16} />
      </Button>
    </div>
  );

  const hideVisualsAction = (
    <button
      className="script-visuals-header-toggle script-toolbar-visuals-toggle is-icon-only"
      type="button"
      aria-expanded={true}
      aria-label="Hide visuals"
      data-tooltip="Hide visuals"
      onClick={onToggleVisuals}
    >
      <DsIcon name="caret-left" size={16} />
    </button>
  );

  return (
    <div className={`script-column-headers ${areVisualsVisible ? "visuals-visible" : "words-only"}`} aria-label="Script column guidance">
      <section className="script-column-header words">
        <div className="script-column-header-main">
          <h2 className="script-column-title-with-tooltip" data-tooltip="Write the words of your script in this column - could be titles on screen, dialogue, voiceover etc. 150 words = 1 minute.">
            Words
          </h2>
          {!areVisualsVisible ? showVisualsAction : null}
        </div>
      </section>
      {areVisualsVisible ? (
        <section className="script-column-header visuals">
          <div className="script-column-header-main">
            <h2 className="script-column-title-with-tooltip" data-tooltip="Describe the visuals for each line. Add media, links or references.">
              Visuals
            </h2>
            {hideVisualsAction}
          </div>
        </section>
      ) : null}
    </div>
  );
}

export function ReusableScriptAvEditor({
  rows,
  commentsByRow = new Map<string, ScriptComment[]>(),
  isApproved = false,
  onAddMediaItem,
  onAddRowAfter,
  onAddRowBefore,
  onDeleteRow,
  onDuplicateRow,
  onOpenRowComment,
  onReorderRows,
  onRequestEdit,
  onSetField,
}: {
  rows: ScriptRow[];
  commentsByRow?: Map<string, ScriptComment[]>;
  isApproved?: boolean;
  onAddMediaItem: (rowId: string, type: ScriptMediaType) => void;
  onAddRowAfter: (rowId: string) => void;
  onAddRowBefore: (rowId: string) => void;
  onDeleteRow: (rowId: string) => void;
  onDuplicateRow: (rowId: string) => void;
  onOpenRowComment: (rowId: string) => void;
  onReorderRows: (rowId: string, beforeRowId: string) => void;
  onRequestEdit: () => void;
  onSetField: (rowId: string, field: "words" | "visuals", value: string) => void;
}) {
  const [areVisualsVisible, setAreVisualsVisible] = useState(true);
  const [draggingRowId, setDraggingRowId] = useState<string | null>(null);
  const [dropRowId, setDropRowId] = useState<string | null>(null);
  const [openMediaMenuRowId, setOpenMediaMenuRowId] = useState<string | null>(null);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [confirmingDeleteRowId, setConfirmingDeleteRowId] = useState<string | null>(null);
  const wordInputRefs = useRef(new Map<string, HTMLTextAreaElement>());
  const visualInputRefs = useRef(new Map<string, HTMLTextAreaElement>());

  useEffect(() => {
    [...wordInputRefs.current.values(), ...visualInputRefs.current.values()].forEach(resizeTextAreaToContent);
  }, [areVisualsVisible, rows]);

  const guardApproved = () => {
    if (!isApproved) return true;
    onRequestEdit();
    return false;
  };

  const runEditable = (action: () => void) => {
    if (!guardApproved()) return;
    action();
  };

  return (
    <AvScriptEditor
      commentsByRow={commentsByRow}
      density="compact"
      draggingRowId={draggingRowId}
      dropRowId={dropRowId}
      hasTypedThisSession
      isApproved={isApproved}
      highlightedRowId={null}
      openMediaMenuRowId={openMediaMenuRowId}
      openRowMenuId={openRowMenuId}
      confirmingDeleteRowId={confirmingDeleteRowId}
      rows={rows}
      areVisualsVisible={areVisualsVisible}
      selectedRowIds={new Set<string>()}
      showChanges={false}
      wordInputRefs={wordInputRefs}
      visualInputRefs={visualInputRefs}
      onAddMediaItem={(rowId, type) => runEditable(() => onAddMediaItem(rowId, type))}
      onAddRowAfter={(rowId) => rowId && runEditable(() => onAddRowAfter(rowId))}
      onAddRowBefore={(rowId) => runEditable(() => onAddRowBefore(rowId))}
      onCancelRowDelete={() => setConfirmingDeleteRowId(null)}
      onCaptureSelectionAnchor={() => undefined}
      onDeleteRow={(rowId, shouldSkipConfirm) => {
        if (!shouldSkipConfirm) {
          setConfirmingDeleteRowId(rowId);
          return;
        }
        runEditable(() => {
          onDeleteRow(rowId);
          setConfirmingDeleteRowId(null);
          setOpenRowMenuId(null);
        });
      }}
      onToggleVisuals={() => setAreVisualsVisible((visible) => !visible)}
      onDragEnd={() => {
        setDraggingRowId(null);
        setDropRowId(null);
      }}
      onDragOverRow={setDropRowId}
      onDragStartRow={(rowId) => {
        if (!guardApproved()) return;
        setDraggingRowId(rowId);
      }}
      onDuplicateRow={(rowId) => runEditable(() => onDuplicateRow(rowId))}
      onGuardApproved={guardApproved}
      onOpenRowAnnotation={(anchor) => onOpenRowComment(anchor.anchorRef)}
      onPasteWords={() => undefined}
      onReorderRows={(beforeRowId) => {
        if (!draggingRowId) return;
        onReorderRows(draggingRowId, beforeRowId);
        setDraggingRowId(null);
        setDropRowId(null);
      }}
      onSelectRow={() => undefined}
      onSetField={onSetField}
      onSetMediaMenuRow={setOpenMediaMenuRowId}
      onSetOpenRowMenu={setOpenRowMenuId}
      onWordsKeyDown={() => undefined}
      registerRowRef={() => undefined}
    />
  );
}

export function AvScriptEditor({
  commentsByRow,
  density,
  draggingRowId,
  dropRowId,
  hasTypedThisSession,
  isApproved,
  highlightedRowId,
  openMediaMenuRowId,
  openRowMenuId,
  confirmingDeleteRowId,
  rows,
  areVisualsVisible,
  visualsActionLabel = "Show visuals",
  selectedRowIds,
  showChanges,
  sketchEditor,
  uploadScope,
  wordInputRefs,
  visualInputRefs,
  onAddMediaItem,
  onAddRowAfter,
  onAddRowBefore,
  onCancelRowDelete,
  onCaptureSelectionAnchor,
  onDeleteRow,
  onToggleVisuals,
  onDragEnd,
  onDragOverRow,
  onDragStartRow,
  onDuplicateRow,
  onGuardApproved,
  onLookupStockPreview,
  onLookupLinkPreview,
  onOpenRowAnnotation,
  onPasteWords,
  onReorderRows,
  onSelectRow,
  onSetField,
  onSetMediaMenuRow,
  onSetOpenRowMenu,
  onWordsKeyDown,
  registerRowRef,
}: {
  commentsByRow: Map<string, ScriptComment[]>;
  density: ScriptDensity;
  draggingRowId: string | null;
  dropRowId: string | null;
  hasTypedThisSession: boolean;
  isApproved: boolean;
  highlightedRowId: string | null;
  openMediaMenuRowId: string | null;
  openRowMenuId: string | null;
  confirmingDeleteRowId: string | null;
  rows: ScriptRow[];
  areVisualsVisible: boolean;
  visualsActionLabel?: string;
  selectedRowIds: Set<string>;
  showChanges: boolean;
  uploadScope?: string;
  sketchEditor?: {
    versionId: string;
    change: (rowId: string, index: number, original: StoryboardSketch, replacement: StoryboardSketch | null) => boolean;
    redraw?: (row: ScriptRow, frame: StoryboardSketch, instruction: string, signal: AbortSignal) => Promise<StoryboardSketch>;
  };
  wordInputRefs: MutableRefObject<Map<string, HTMLTextAreaElement>>;
  visualInputRefs: MutableRefObject<Map<string, HTMLTextAreaElement>>;
  onAddMediaItem: (rowId: string, type: ScriptMediaType) => void;
  onAddRowAfter: (rowId: string | null) => void;
  onAddRowBefore: (rowId: string) => void;
  onCancelRowDelete: () => void;
  onCaptureSelectionAnchor: (row: ScriptRow, field: ScriptTextField, target: HTMLTextAreaElement) => void;
  onDeleteRow: (rowId: string, shouldSkipConfirm?: boolean) => void;
  onToggleVisuals: () => void;
  onDragEnd: () => void;
  onDragOverRow: (rowId: string) => void;
  onDragStartRow: (rowId: string) => void;
  onDuplicateRow: (rowId: string) => void;
  onGuardApproved: () => boolean;
  onLookupStockPreview?: StockPreviewLookup;
  onLookupLinkPreview?: ScriptLinkPreviewLookup;
  onOpenRowAnnotation: (anchor: ScriptRowUniversalAnchor, triggerRect: DOMRect) => void;
  onPasteWords: (event: ClipboardEvent<HTMLTextAreaElement>, row: ScriptRow) => void;
  onReorderRows: (targetRowId: string) => void;
  onSelectRow: (rowId: string, event: ReactMouseEvent<HTMLButtonElement>) => void;
  onSetField: (rowId: string, field: "words" | "visuals", value: string) => void;
  onSetMediaMenuRow: (rowId: string | null) => void;
  onSetOpenRowMenu: (rowId: string | null) => void;
  onWordsKeyDown: (event: ReactKeyboardEvent<HTMLTextAreaElement>, row: ScriptRow) => void;
  registerRowRef: (rowId: string, node: HTMLDivElement | null) => void;
}) {
  const isEmptyScript = rows.length === 0;
  const editorRows = isEmptyScript ? [emptyScriptPlaceholderRow] : rows;
  const redrawSketch = sketchEditor?.redraw;

  return (
    <section className={`script-av-surface ${density} ${areVisualsVisible ? "visuals-visible" : "words-only"}`} aria-label="AV script editor">
      <ScriptColumnHeaders
        areVisualsVisible={areVisualsVisible}
        visualsActionLabel={visualsActionLabel}
        onToggleVisuals={onToggleVisuals}
      />
      {editorRows.map((row, index) => {
        const rowComments = commentsByRow.get(row.id) ?? [];
        const hasUnresolvedComments = rowComments.some((comment) => !comment.resolved);
        const rowUniversalAnchor: ScriptRowUniversalAnchor = {
          surfaceType: "script",
          surfaceId: scriptSurfaceId,
          anchorType: "row",
          anchorRef: row.id,
        };
        const hasAnchor = rowComments.length > 0 || row.media.length > 0;
        const shouldShowEmptyState = isEmptyScript && index === 0 && !hasTypedThisSession;

        return (
          <div
            className={`script-row ${areVisualsVisible ? "visuals-visible" : "words-only"} ${selectedRowIds.has(row.id) ? "selected" : ""} ${draggingRowId === row.id ? "dragging" : ""} ${dropRowId === row.id ? "drop-target" : ""} ${hasAnchor ? "has-anchor" : ""} ${highlightedRowId === row.id ? "highlighted" : ""}`}
            draggable
            key={row.id}
            ref={(node) => registerRowRef(row.id, node)}
            onDragStart={() => onDragStartRow(row.id)}
            onDragOver={(event) => {
              event.preventDefault();
              onDragOverRow(row.id);
            }}
            onDrop={() => onReorderRows(row.id)}
            onDragEnd={onDragEnd}
          >
            <div className="script-row-gutter">
              <button className="script-row-number label-xs-semibold" type="button" onClick={(event) => onSelectRow(row.id, event)}>
                {getRowNumber(row.id, editorRows)}
              </button>
              <span className="script-row-hover-controls">
                <RowDragHandle
                  label={`Drag ${getRowLabel(row.id, editorRows)}`}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    onDragStartRow(row.id);
                  }}
                />
              </span>
            </div>
            <div className="script-row-words">
              <ScriptTextArea
                row={row}
                field="words"
                comments={rowComments}
                onCaptureSelectionAnchor={onCaptureSelectionAnchor}
                aria-label={`Words for ${getRowLabel(row.id, editorRows)}`}
                placeholder={shouldShowEmptyState ? "Write the opening line..." : ""}
                readOnly={isApproved}
                ref={(node) => registerTextArea(wordInputRefs.current, row.id, node)}
                onMouseDown={() => { if (isApproved) onGuardApproved(); }}
                onChange={(event) => onSetField(row.id, "words", event.target.value)}
                onKeyDown={(event) => onWordsKeyDown(event, row)}
                onPaste={(event) => onPasteWords(event, row)}
              />
              {showChanges && row.change ? <RowChange change={row.change} /> : null}
            </div>
            {areVisualsVisible ? (
              <ScriptVisualCell
                media={row.media}
                visualText={row.visuals}
                visualMarks={row.visualTextMarks}
                uploadScope={uploadScope}
                onLookupStockPreview={onLookupStockPreview}
                onLookupLinkPreview={onLookupLinkPreview}
                sketches={row.sketches?.map((frame, index) => sketchEditor && !isApproved
                  ? <ScriptSketchEditor key={JSON.stringify([sketchEditor.versionId, index, frame])} frame={frame}
                      label={getRowLabel(row.id, editorRows)}
                      onChange={replacement => sketchEditor.change(row.id, index, frame, replacement)}
                      redraw={redrawSketch ? (basis, instruction, signal) => redrawSketch(row, basis, instruction, signal) : undefined} />
                  : <StoryboardPicture key={index} frame={frame} showCaption={false} />)}
                description={<ScriptTextArea
                  row={row}
                  field="visuals"
                  comments={rowComments}
                  onCaptureSelectionAnchor={onCaptureSelectionAnchor}
                  aria-label={`Visuals for ${getRowLabel(row.id, editorRows)}`}
                  readOnly={isApproved}
                  ref={(node) => registerTextArea(visualInputRefs.current, row.id, node)}
                  onMouseDown={() => { if (isApproved) onGuardApproved(); }}
                  onChange={(event) => onSetField(row.id, "visuals", event.target.value)}
                />}
                addVisual={<AddVisualPlaceholder
                  isApproved={isApproved}
                  isOpen={openMediaMenuRowId === row.id}
                  row={row}
                  rows={editorRows}
                  onAddMediaItem={onAddMediaItem}
                  onGuardApproved={onGuardApproved}
                  onSetMediaMenuRow={onSetMediaMenuRow}
                />}
              />
            ) : null}
            <div className="script-row-comment-gutter">
              <ScriptAnnotationPin
                count={rowComments.length}
                hasUnresolved={hasUnresolvedComments}
                label={getRowLabel(row.id, editorRows)}
                onOpen={(triggerRect) => onOpenRowAnnotation(rowUniversalAnchor, triggerRect)}
              />
              <span className="script-row-menu-wrap script-row-action-menu-wrap">
                <button
                  className="script-row-menu-button"
                  type="button"
                  aria-label={`More row actions for ${getRowLabel(row.id, editorRows)}`}
                  aria-expanded={openRowMenuId === row.id}
                  data-tooltip="More row actions"
                  onClick={() => onSetOpenRowMenu(openRowMenuId === row.id ? null : row.id)}
                >
                  <DsIcon name="dots-three" size={16} />
                </button>
                {openRowMenuId === row.id ? (
                  <span className="script-row-menu">
                    {confirmingDeleteRowId === row.id ? (
                      <ConfirmationDialog title={`Delete ${getRowLabel(row.id, editorRows)}?`} tone="danger" confirmLabel="Delete row" onCancel={onCancelRowDelete} onConfirm={() => onDeleteRow(row.id, true)} />
                    ) : (
                      <>
                        <button
                          className="label-xs-semibold"
                          type="button"
                          onClick={() => {
                            onDuplicateRow(row.id);
                            onSetOpenRowMenu(null);
                          }}
                        >
                          Duplicate row
                        </button>
                        <button className="label-xs-semibold" type="button" onClick={() => onDeleteRow(row.id)}>
                          Delete row
                        </button>
                        <button
                          className="label-xs-semibold"
                          type="button"
                          onClick={() => {
                            onAddRowBefore(row.id);
                            onSetOpenRowMenu(null);
                          }}
                        >
                          Insert above
                        </button>
                        <button
                          className="label-xs-semibold"
                          type="button"
                          onClick={() => {
                            onAddRowAfter(row.id);
                            onSetOpenRowMenu(null);
                          }}
                        >
                          Insert below
                        </button>
                      </>
                    )}
                  </span>
                ) : null}
              </span>
            </div>
          </div>
        );
      })}
    </section>
  );
}

function ScriptVisualCell({
  media,
  visualText,
  visualMarks,
  description,
  sketches,
  addVisual,
  uploadScope,
  onLookupStockPreview,
  onLookupLinkPreview,
}: {
  media: ScriptMediaItem[];
  visualText: string;
  visualMarks?: ScriptTextMark[];
  description: ReactNode;
  sketches?: ReactNode[];
  addVisual: ReactNode;
  uploadScope?: string;
  onLookupStockPreview?: StockPreviewLookup;
  onLookupLinkPreview?: ScriptLinkPreviewLookup;
}) {
  const [availability, setAvailability] = useState<Record<string, boolean>>({});
  const reportAvailability = useCallback((key: string, available: boolean) => {
    setAvailability(current => current[key] === available ? current : { ...current, [key]: available });
  }, []);
  const [linkTitles, setLinkTitles] = useState<Record<string, string>>({});
  const reportLinkTitle = useCallback((href: string, title: string) => {
    setLinkTitles(current => current[href] === title ? current : { ...current, [href]: title });
  }, []);
  const links = scriptVisualLinkUrls(media, visualText, visualMarks);
  const pageLinks = links.filter(href => !magnificClipId(href));
  const attachedLinks = new Set(media.map(item => scriptMediaHref(item.sourceUrl)));
  const seenClipIds = new Set(media.map(item => item.stockClip?.id ?? magnificClipId(item.sourceUrl)));
  const detectedLinks = links.flatMap<ScriptMediaItem>(href => {
    const clipId = magnificClipId(href);
    if (attachedLinks.has(href) || (clipId && seenClipIds.has(clipId))) return [];
    if (clipId) seenClipIds.add(clipId);
    return [{ id: `link:${href}`, type: "link", label: new URL(href).hostname.replace(/^www\./u, ""),
      sourceUrl: href, meta: "Reference link", tone: "purple" }];
  });
  const clips = scriptMagnificClips(media, onLookupStockPreview ? visualText : "", onLookupStockPreview ? visualMarks : undefined).map(({ clip, lookupUrl }) => ({
    key: JSON.stringify([clip.id, clip.preview, clip.thumbnail, lookupUrl]),
    clip, lookupUrl,
  }));
  const uploads = uploadScope ? media.flatMap(item => item.type === "upload" && item.browserFile
    ? [{ key: scriptVisualFileKey(uploadScope, item.id), item }] : []) : [];
  const hasPreview = pageLinks.some(href => availability[href]) || uploads.some(({ key }) => availability[key]) || clips.some(({ key, clip }) => availability[key]
    ?? Boolean(magnificUrl(clip.preview, true) || magnificUrl(clip.thumbnail, "thumbnail")));
  const previews = clips.length > 0 || uploads.length > 0 || pageLinks.length > 0 ? <div className="script-media-preview-row" key="previews">
    {uploads.map(({ key, item }) => <ScriptUploadedVisual key={key} fileKey={key} item={item} onAvailability={reportAvailability} />)}
    {clips.map(({ key, clip, lookupUrl }) => <ScriptStockPreview key={key} previewKey={key} clip={clip} lookupUrl={lookupUrl}
      onAvailability={reportAvailability} onLookup={onLookupStockPreview} />)}
    {pageLinks.map(href => <ScriptLinkPreview key={href} href={href} onLookup={onLookupLinkPreview}
      onAvailability={reportAvailability} onTitle={reportLinkTitle} />)}
  </div> : null;
  const caption = <Fragment key="description">{description}</Fragment>;
  const tags = <div className="script-media-chip-row" key="tags">
    {[...media, ...detectedLinks].map(item => <MediaThumb key={item.id} mediaItem={item}
      title={item.sourceUrl && linkTitles[scriptMediaHref(item.sourceUrl) ?? ""]} />)}
    {addVisual}
  </div>;
  const storyboard = sketches?.length ? <div className={`script-row-sketches${hasPreview ? " is-secondary" : ""}`} key="sketches">
    {sketches}
  </div> : null;
  return <div className="script-row-visuals">
    {hasPreview ? [previews, caption, tags, storyboard] : [storyboard, caption, tags, previews]}
  </div>;
}

function ScriptUploadedVisual({ fileKey, item, onAvailability }: {
  fileKey: string;
  item: ScriptMediaItem;
  onAvailability: (key: string, available: boolean) => void;
}) {
  const [source, setSource] = useState<string | null>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    void scriptVisualFiles.load(fileKey).then(file => {
      if (!active) return;
      objectUrl = file ? URL.createObjectURL(file) : undefined;
      setSource(objectUrl ?? null);
    }).catch(() => { if (active) setSource(null); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      onAvailability(fileKey, false);
    };
  }, [fileKey, onAvailability]);

  const available = Boolean(source) && !failed;
  useEffect(() => onAvailability(fileKey, available), [fileKey, available, onAvailability]);
  if (failed) return <span className="label-xs">This browser couldn’t preview {item.label}.</span>;
  if (source === null) return <span className="label-xs">Preview for {item.label} is saved in the browser that added it.</span>;
  if (!source) return null;

  return item.browserFile === "video"
    ? <video className="script-visual-preview" src={source} controls playsInline preload="metadata"
        onError={() => setFailed(true)} aria-label={`Preview ${item.label}`} />
    : <img className="script-visual-preview" src={source} alt={item.label} onError={() => setFailed(true)} />;
}

function ScriptStockPreview({ clip, lookupUrl, previewKey, onAvailability, onLookup }: {
  clip: MagnificClipReference;
  lookupUrl?: string;
  previewKey: string;
  onAvailability: (key: string, available: boolean) => void;
  onLookup?: StockPreviewLookup;
}) {
  const [retrieved, setRetrieved] = useState<StockPreview | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"idle" | "loading" | "unavailable">(
    () => onLookup && lookupUrl && !clip.preview ? "loading" : "idle",
  );
  const [posterFailed, setPosterFailed] = useState(false);

  useEffect(() => {
    if (!onLookup || (!attempt && (!lookupUrl || clip.preview))) return;
    const controller = new AbortController();
    const target = lookupUrl ? { clipUrl: lookupUrl } : { clipId: clip.id };
    const lookup = onLookup;
    const timer = window.setTimeout(async () => {
      setStatus("loading");
      const result = await lookup(target, controller.signal).catch(() => null);
      if (controller.signal.aborted) return;
      setRetrieved(result);
      setPosterFailed(false);
      setStatus(result?.preview ? "idle" : "unavailable");
    }, attempt ? 0 : 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [attempt, clip.id, clip.preview, lookupUrl, onLookup]);

  const title = retrieved?.title ?? clip.title;
  const preview = magnificUrl(retrieved?.preview ?? clip.preview, true);
  const poster = posterFailed ? undefined : magnificUrl(retrieved?.thumbnail ?? clip.thumbnail, "thumbnail");
  const showPlayer = Boolean(preview && status === "idle");
  const available = showPlayer || Boolean(poster);
  useEffect(() => onAvailability(previewKey, available), [available, onAvailability, previewKey]);

  if (showPlayer) return <MagnificStockPreview clip={{ title, preview, thumbnail: poster }}
    className="script-visual-preview" autoPlay={attempt > 0} preload={poster ? "none" : "metadata"}
    onError={() => setStatus("unavailable")} />;

  return <div className="script-stock-fallback">
    {poster && <MagnificStockPreview clip={{ title, thumbnail: poster }}
      className="script-visual-preview" onError={() => setPosterFailed(true)} />}
    {status === "loading" && onLookup ? <span className="label-xs" role="status">Loading preview…</span>
      : onLookup ? <Button size="S" variant="secondary" onClick={() => { setStatus("loading"); setAttempt(current => current + 1); }}
        aria-label={`${status === "unavailable" ? "Retry preview" : "Play preview"} of ${title}`}>
        {status === "unavailable" ? "Retry preview" : "Play preview"}
      </Button> : !poster && <span className="label-xs">Preview unavailable</span>}
    {status === "unavailable" && onLookup ? <span className="label-xs" role="status">Video preview unavailable</span> : null}
  </div>;
}

function AddVisualPlaceholder({
  isApproved,
  isOpen,
  row,
  rows,
  onAddMediaItem,
  onGuardApproved,
  onSetMediaMenuRow,
}: {
  isApproved: boolean;
  isOpen: boolean;
  row: ScriptRow;
  rows: ScriptRow[];
  onAddMediaItem: (rowId: string, type: ScriptMediaType) => void;
  onGuardApproved: () => boolean;
  onSetMediaMenuRow: (rowId: string | null) => void;
}) {
  return <div className="script-visual-empty-wrap">
    <ScriptMediaPicker
      isOpen={isOpen}
      stockRowId={row.id}
      options={scriptRowMediaPickerOptions}
      triggerLabel={`Add visual to ${getRowLabel(row.id, rows)}`}
      quietIconTrigger
      triggerTooltip="Add image or footage"
      onOpenChange={(nextOpen) => { if (isApproved) onGuardApproved(); else onSetMediaMenuRow(nextOpen ? row.id : null); }}
      onSelect={(type) => onAddMediaItem(row.id, type)}
    />
  </div>;
}

function MediaThumb({ mediaItem, title }: { mediaItem: ScriptMediaItem; title?: string }) {
  const label = title || mediaItem.label;
  const stockUrl = magnificUrl(mediaItem.stockClip?.url);
  const url = stockUrl ?? scriptMediaHref(mediaItem.sourceUrl);
  const content = <>
      <span className="script-media-thumb-icon">
        <DsIcon name={mediaItem.type === "link" ? "link" : mediaItem.type === "upload" ? "upload-simple" : "image-square"} size={12} />
      </span>
      <strong className="script-media-thumb-label label-xs-semibold">{label}</strong>
  </>;
  const className = `script-media-thumb ${mediaItem.tone}`;
  return url
    ? <a className={className} href={url} target="_blank" rel="noreferrer" title={stockUrl ? mediaItem.label : url}
        aria-label={stockUrl ? `Open ${label} in Magnific` : `Open link to ${label}`}>{content}</a>
    : <span className={className} title={label}>{content}</span>;
}

function ScriptTextArea({ row, field, comments, onCaptureSelectionAnchor, ...inputProps }: {
  row: ScriptRow;
  field: ScriptTextField;
  comments: ScriptComment[];
  onCaptureSelectionAnchor: (row: ScriptRow, field: ScriptTextField, target: HTMLTextAreaElement) => void;
} & ComponentPropsWithRef<"textarea">) {
  const text = row[field];
  const marks = row[scriptTextMarksKey(field)];
  const highlights = getSelectionHighlightRanges(text, field, comments);

  function openLink(event: ReactMouseEvent<HTMLTextAreaElement>) {
    if (!event.metaKey && !event.ctrlKey) return;
    const cell = event.currentTarget.parentElement;
    const link = document.elementsFromPoint(event.clientX, event.clientY).find(
      (element): element is HTMLAnchorElement => element instanceof HTMLAnchorElement && cell?.contains(element) === true,
    );
    if (!link) return;
    event.preventDefault();
    link.click();
  }

  return <div className={`script-text-field ${field}`}>
    {marks?.length ? <FormattedTextOverlay readOnly={inputProps.readOnly} marks={marks} text={text} /> : null}
    {highlights.length ? <SelectionHighlightOverlay ranges={highlights} words={text} /> : null}
    <textarea
      {...inputProps}
      className={`script-cell-input ${field} label-s${marks?.length ? " has-formatting" : ""}`}
      rows={1}
      value={text}
      onClick={openLink}
      onInput={(event) => resizeTextAreaToContent(event.currentTarget)}
      onKeyUp={(event) => onCaptureSelectionAnchor(row, field, event.currentTarget)}
      onMouseUp={(event) => onCaptureSelectionAnchor(row, field, event.currentTarget)}
      onSelect={(event) => onCaptureSelectionAnchor(row, field, event.currentTarget)}
    />
  </div>;
}

function SelectionHighlightOverlay({ ranges, words }: { ranges: TextRange[]; words: string }) {
  const parts: Array<{ highlighted: boolean; key: string; text: string }> = [];
  let cursor = 0;

  ranges.forEach((range, index) => {
    if (range.start > cursor) {
      parts.push({ highlighted: false, key: `copy-${index}`, text: words.slice(cursor, range.start) });
    }

    parts.push({ highlighted: true, key: `highlight-${index}`, text: words.slice(range.start, range.end) });
    cursor = range.end;
  });

  if (cursor < words.length) {
    parts.push({ highlighted: false, key: "copy-tail", text: words.slice(cursor) });
  }

  return (
    <div className="script-selection-highlight-overlay label-s" aria-hidden="true">
      {parts.map((part) => (
        <span className={part.highlighted ? "script-selection-highlight-mark" : undefined} key={part.key}>
          {part.text}
        </span>
      ))}
    </div>
  );
}

function FormattedTextOverlay({ readOnly, marks, text }: {
  readOnly?: boolean;
  marks: ScriptTextMark[];
  text: string;
}) {
  const boldMarks = normaliseBoldTextMarks(marks, text.length);
  const links = marks.filter(mark => mark.type === "link").sort((a, b) => a.start - b.start);

  function renderRange(start: number, end: number) {
    let cursor = start;
    const pieces: ReactNode[] = [];
    for (const mark of boldMarks) {
      const boldStart = Math.max(start, mark.start);
      const boldEnd = Math.min(end, mark.end);
      if (boldStart >= boldEnd) continue;
      if (cursor < boldStart) pieces.push(text.slice(cursor, boldStart));
      pieces.push(<strong key={boldStart}>{text.slice(boldStart, boldEnd)}</strong>);
      cursor = boldEnd;
    }
    if (cursor < end) pieces.push(text.slice(cursor, end));
    return pieces;
  }

  let cursor = 0;
  const content: ReactNode[] = [];
  for (const link of links) {
    const href = scriptMediaHref(link.href);
    if (!href || link.start < cursor || !getValidTextRange(text, link)) continue;
    if (cursor < link.start) content.push(<span key={cursor} aria-hidden="true">{renderRange(cursor, link.start)}</span>);
    content.push(<a key={link.start} className="script-text-link" href={href} target="_blank" rel="noreferrer"
      draggable={false} title={href}>{renderRange(link.start, link.end)}</a>);
    cursor = link.end;
  }
  if (cursor < text.length) content.push(<span key={cursor} aria-hidden="true">{renderRange(cursor, text.length)}</span>);

  return <div className={`script-formatted-text-overlay label-s${readOnly ? " is-read-only" : ""}`}>
    {content}
  </div>;
}

function RowChange({ change }: { change: NonNullable<ScriptRow["change"]> }) {
  return (
    <p className="script-row-change label-xs">
      {change.deleted ? <span className="deleted">{change.deleted}</span> : null}
      {change.added ? <strong>{change.added}</strong> : null}
      <span> by {change.author}</span>
    </p>
  );
}

function getSelectionHighlightRanges(text: string, field: ScriptTextField, comments: ScriptComment[]) {
  const ranges: TextRange[] = [];

  comments.forEach((comment) => {
    if (comment.anchor.kind !== "selection" || (comment.anchor.field ?? "words") !== field) {
      return;
    }

    const range = getValidTextRange(text, comment.anchor.range);

    if (range) {
      ranges.push(range);
      return;
    }

    const fallbackRange = findSnippetRange(text, comment.anchor.snippet);

    if (fallbackRange) {
      ranges.push(fallbackRange);
    }
  });

  return mergeTextRanges(ranges);
}

function getValidTextRange(value: string, range?: TextRange) {
  if (!range || range.start < 0 || range.end <= range.start || range.end > value.length) {
    return null;
  }

  return range;
}

function findSnippetRange(value: string, snippet?: string) {
  const normalisedSnippet = normaliseSelectionSnippet(snippet);

  if (!normalisedSnippet) {
    return null;
  }

  const directIndex = value.indexOf(normalisedSnippet);

  if (directIndex !== -1) {
    return { start: directIndex, end: directIndex + normalisedSnippet.length };
  }

  const lowerValue = value.toLocaleLowerCase();
  const lowerSnippet = normalisedSnippet.toLocaleLowerCase();
  const insensitiveIndex = lowerValue.indexOf(lowerSnippet);

  if (insensitiveIndex === -1) {
    return null;
  }

  return { start: insensitiveIndex, end: insensitiveIndex + normalisedSnippet.length };
}

function normaliseSelectionSnippet(snippet?: string) {
  if (!snippet) {
    return "";
  }

  const withoutTruncation = snippet.trim().replace(/\.\.\.$/u, "").trim();

  if (
    (withoutTruncation.startsWith("\"") && withoutTruncation.endsWith("\"")) ||
    (withoutTruncation.startsWith("'") && withoutTruncation.endsWith("'"))
  ) {
    return withoutTruncation.slice(1, -1).trim();
  }

  return withoutTruncation;
}

function mergeTextRanges(ranges: TextRange[]) {
  const sortedRanges = [...ranges].sort((first, second) => first.start - second.start || first.end - second.end);
  const mergedRanges: TextRange[] = [];

  sortedRanges.forEach((range) => {
    const previousRange = mergedRanges[mergedRanges.length - 1];

    if (!previousRange || range.start > previousRange.end) {
      mergedRanges.push({ ...range });
      return;
    }

    previousRange.end = Math.max(previousRange.end, range.end);
  });

  return mergedRanges;
}

function registerTextArea(refs: Map<string, HTMLTextAreaElement>, rowId: string, node: HTMLTextAreaElement | null) {
  if (node) {
    refs.set(rowId, node);
    resizeTextAreaToContent(node);
  } else {
    refs.delete(rowId);
  }
}
