"use client";

import { Button } from "../../../Brisk DS/src/app/components/Button";
import { EmphasisButtons } from "@/components/form/EmphasisButtons";
import { BriskSelect } from "@/components/form/BriskSelect";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClipboardEvent, DragEvent, KeyboardEvent } from "react";
import { BriskAiProgress } from "@/components/ai/BriskAiProgress";
import { ChatDraftError, readSavedChatDraft, saveChatDraft, type ChatDraftAction, type ChatReplyDraft } from "@/components/chat/chat-reply-draft";
import { MentionChip } from "@/components/comments/CommentPrimitives";
import { getSourceLabel, SourceLogo } from "@/components/chat/SourceLogo";
import { DsIcon } from "@/components/video-review/DsIcon";
import type {
  ChatAttachment,
  ChatChannel,
  ChatProject,
  ChatSource,
  StudioChatConnectors,
  ChatUser,
} from "@/components/chat/types";
import { getEnabledSources } from "@/components/chat/chat-utils";

export type ComposerSubmission = {
  body: string;
  attachments: ChatAttachment[];
  mentions: string[];
  source: ChatSource;
  editingMessageId: string | null;
};

type ChatComposerProps = {
  project: ChatProject;
  channel: ChatChannel;
  users: ChatUser[];
  projects: ChatProject[];
  studioConnectors: StudioChatConnectors;
  compact?: boolean;
  canUseConnectors?: boolean;
  lockedSource?: ChatSource;
  placeholder?: string;
  incomingFiles?: File[];
  onIncomingFilesConsumed?: () => void;
  onSend: (submission: ComposerSubmission) => void;
  onEditLast?: () => { id: string; body: string } | null;
  draftAction?: ChatDraftAction;
};

type ScheduledDraft = {
  label: string;
  body: string;
  attachments: ChatAttachment[];
  mentions: string[];
  projectMentions: string[];
};

const emojiOptions = [
  { shortcode: "smile", emoji: "😊" },
  { shortcode: "heart", emoji: "❤️" },
  { shortcode: "fire", emoji: "🔥" },
  { shortcode: "eyes", emoji: "👀" },
  { shortcode: "thumbsup", emoji: "👍" },
  { shortcode: "clap", emoji: "👏" },
  { shortcode: "tada", emoji: "🎉" },
  { shortcode: "check", emoji: "✅" },
] as const;

export function ChatComposer({
  project,
  channel,
  users,
  projects,
  studioConnectors,
  compact = false,
  canUseConnectors = true,
  lockedSource,
  placeholder,
  incomingFiles = [],
  onIncomingFilesConsumed,
  onSend,
  onEditLast,
  draftAction,
}: ChatComposerProps) {
  const [body, setBody] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [mentions, setMentions] = useState<string[]>([]);
  const [projectMentions, setProjectMentions] = useState<string[]>([]);
  const [activePicker, setActivePicker] = useState<"mention" | "project" | "emoji" | null>(null);
  const [isSourceMenuOpen, setIsSourceMenuOpen] = useState(false);
  const [isScheduleMenuOpen, setIsScheduleMenuOpen] = useState(false);
  const [isCustomScheduleOpen, setIsCustomScheduleOpen] = useState(false);
  const [customScheduleValue, setCustomScheduleValue] = useState("");
  const [scheduledDraft, setScheduledDraft] = useState<ScheduledDraft | null>(null);
  const [outboundSource, setOutboundSource] = useState<ChatSource>(
    channel === "external" ? lockedSource ?? project.preferredSource : "brisk",
  );
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const draftActionRef = useRef(draftAction);
  const draftController = useRef<AbortController | null>(null);
  const [replyDraft, setReplyDraft] = useState<ChatReplyDraft | null>(null);
  const [restoredDraftKey, setRestoredDraftKey] = useState<string>();
  const draftStorageKey = draftAction?.storageKey;
  useEffect(() => {
    if (!draftStorageKey || restoredDraftKey === draftStorageKey) return;
    const saved = readSavedChatDraft(draftStorageKey);
    if (saved) {
      setReplyDraft(saved.draft);
      setBody(current => current || saved.body);
    }
    setRestoredDraftKey(draftStorageKey);
  }, [draftStorageKey, restoredDraftKey]);

  useEffect(() => {
    if (draftStorageKey && restoredDraftKey === draftStorageKey && !editingMessageId) {
      saveChatDraft(draftStorageKey, body, replyDraft);
    }
  }, [body, draftStorageKey, editingMessageId, replyDraft, restoredDraftKey]);

  useEffect(() => {
    draftActionRef.current = draftAction;
    if (!draftAction) {
      draftController.current?.abort();
      draftController.current = null;
    }
  }, [draftAction]);
  useEffect(() => () => draftController.current?.abort(), []);

  const generateDraft = useCallback(async (prompt: string, requestId?: string) => {
    const action = draftActionRef.current;
    if (!action || (draftController.current && !requestId)) return;
    draftController.current?.abort();
    const controller = new AbortController();
    draftController.current = controller;
    if (requestId) action.consumeRequest?.(requestId);
    setReplyDraft({ state: "working", prompt });
    try {
      const text = await action.generate(prompt, controller.signal);
      if (!controller.signal.aborted) setReplyDraft({ state: "ready", prompt, text });
    } catch (error) {
      if (!controller.signal.aborted) setReplyDraft({
        state: "failed", prompt, error: error instanceof ChatDraftError ? error.message : "Brisk couldn’t finish the draft.",
      });
    } finally {
      if (draftController.current === controller) draftController.current = null;
    }
  }, []);

  const requestedDraft = draftAction?.request;
  useEffect(() => {
    if (!requestedDraft || restoredDraftKey !== draftStorageKey) return;
    const start = window.setTimeout(() => void generateDraft(requestedDraft.prompt, requestedDraft.id), 0);
    return () => window.clearTimeout(start);
  }, [draftStorageKey, generateDraft, requestedDraft, restoredDraftKey]);

  const composerOccupied = Boolean(body.trim() || attachments.length || editingMessageId || scheduledDraft);
  useEffect(() => {
    if (replyDraft?.state !== "ready") return;
    if (composerOccupied) {
      setReplyDraft({ ...replyDraft, state: "review" });
      return;
    }
    setBody(replyDraft.text);
    setReplyDraft({ state: "inserted", prompt: replyDraft.prompt });
  }, [composerOccupied, replyDraft]);

  const availableUsers = useMemo(
    () =>
      users.filter(
        (user) =>
          project.memberIds.includes(user.id) &&
          (channel === "external" || user.team === "studio"),
      ),
    [channel, project.memberIds, users],
  );
  const enabledSources = useMemo(
    () => canUseConnectors
      ? ["brisk", ...getEnabledSources(project, studioConnectors)] as ChatSource[]
      : ["brisk"] as ChatSource[],
    [canUseConnectors, project, studioConnectors],
  );
  const composerPlaceholder = getComposerPlaceholder(
    placeholder ?? `Message #${project.code} - ${channel}`,
    project,
    channel,
    outboundSource,
  );
  const mentionQuery = body.match(/@([^@\s]*)$/u)?.[1]?.toLowerCase() ?? "";
  const projectQuery = body.match(/#([^#\s]*)$/u)?.[1]?.toLowerCase() ?? "";
  const emojiQuery = body.match(/:([^:\s]*)$/u)?.[1]?.toLowerCase() ?? "";
  const isSendDisabled = !body.trim() && attachments.length === 0;

  const filteredUsers = availableUsers.filter((user) =>
    `${user.name} ${user.roleLabel}`.toLowerCase().includes(mentionQuery),
  );
  const filteredProjects = projects.filter((candidate) =>
    `${candidate.code} ${candidate.title}`.toLowerCase().includes(projectQuery),
  );
  const filteredEmoji = emojiOptions.filter((option) => option.shortcode.includes(emojiQuery));

  useEffect(() => {
    const availableSources = canUseConnectors
      ? ["brisk", ...getEnabledSources(project, studioConnectors)] as ChatSource[]
      : ["brisk"] as ChatSource[];
    setOutboundSource(
      channel === "external"
        ? lockedSource && availableSources.includes(lockedSource)
          ? lockedSource
          : availableSources.includes(project.preferredSource)
            ? project.preferredSource
            : "brisk"
        : "brisk",
    );
    setActivePicker(null);
    setIsSourceMenuOpen(false);
    setIsScheduleMenuOpen(false);
    setIsCustomScheduleOpen(false);
    setScheduledDraft(null);
    setMentions([]);
    setProjectMentions([]);
  }, [
    channel,
    canUseConnectors,
    lockedSource,
    project.connectors,
    project.id,
    project.preferredSource,
    studioConnectors,
  ]);

  useEffect(() => {
    if (incomingFiles.length === 0) {
      return;
    }

    const nextAttachments = incomingFiles.map<ChatAttachment>((file) => ({
      id: `dropped-attachment-${Date.now()}-${file.name}`,
      type: file.type.startsWith("image/")
        ? "image"
        : file.type.startsWith("video/")
          ? "video"
          : file.type.startsWith("audio/")
            ? "audio"
          : "file",
      name: file.name,
      size: formatFileSize(file.size),
      mimeType: file.type,
      previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
    }));
    setAttachments((current) => [...current, ...nextAttachments]);
    onIncomingFilesConsumed?.();
  }, [incomingFiles, onIncomingFilesConsumed]);

  const updateBody = (value: string) => {
    setBody(value);

    if (/@[^@\s]*$/u.test(value)) {
      setActivePicker("mention");
    } else if (/#[^#\s]*$/u.test(value)) {
      setActivePicker("project");
    } else if (/:[^:\s]*$/u.test(value)) {
      setActivePicker("emoji");
    } else {
      setActivePicker(null);
    }
  };

  const addUserMention = (user: ChatUser) => {
    setBody((current) => current.replace(/@[^@\s]*$/u, `@${user.name} `));
    setMentions((current) => [...new Set([...current, user.id])]);
    setActivePicker(null);
  };

  const addProjectMention = (mentionedProject: ChatProject) => {
    setBody((current) => current.replace(/#[^#\s]*$/u, `#${mentionedProject.code} `));
    setProjectMentions((current) => [...new Set([...current, mentionedProject.id])]);
    setActivePicker(null);
  };

  const addEmoji = (emoji: string) => {
    setBody((current) => {
      if (/:[^:\s]*$/u.test(current)) {
        return current.replace(/:[^:\s]*$/u, `${emoji} `);
      }

      return `${current}${current.endsWith(" ") || current.length === 0 ? "" : " "}${emoji}`;
    });
    setActivePicker(null);
  };

  const addFiles = (files: File[]) => {
    const nextAttachments = files.map<ChatAttachment>((file) => ({
      id: `draft-attachment-${Date.now()}-${file.name}`,
      type: file.type.startsWith("image/")
        ? "image"
        : file.type.startsWith("video/")
          ? "video"
          : file.type.startsWith("audio/")
            ? "audio"
          : "file",
      name: file.name,
      size: formatFileSize(file.size),
      mimeType: file.type,
      previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
    }));
    setAttachments((current) => [...current, ...nextAttachments]);
  };

  const clearDraft = () => {
    setReplyDraft(null);
    if (draftStorageKey) saveChatDraft(draftStorageKey, "", null);
    setBody("");
    setAttachments([]);
    setMentions([]);
    setProjectMentions([]);
    setEditingMessageId(null);
    setActivePicker(null);
  };

  const submit = () => {
    const trimmedBody = body.trim();

    if (!trimmedBody && attachments.length === 0) {
      return;
    }

    onSend({
      body: trimmedBody,
      attachments,
      mentions,
      source: channel === "internal" ? "brisk" : outboundSource,
      editingMessageId,
    });
    clearDraft();
    setIsScheduleMenuOpen(false);
  };

  const scheduleMessage = (label: string) => {
    const trimmedBody = body.trim();

    if (!trimmedBody && attachments.length === 0) {
      return;
    }

    setScheduledDraft({
      label,
      body,
      attachments,
      mentions,
      projectMentions,
    });
    clearDraft();
    setIsScheduleMenuOpen(false);
    setIsCustomScheduleOpen(false);
    setCustomScheduleValue("");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.metaKey && event.key.toLowerCase() === "b") {
      event.preventDefault();
      setIsBold((current) => !current);
      return;
    }

    if (event.metaKey && event.key.toLowerCase() === "i") {
      event.preventDefault();
      setIsItalic((current) => !current);
      return;
    }

    if (event.key === "ArrowUp" && body.length === 0 && onEditLast) {
      const lastMessage = onEditLast();

      if (lastMessage) {
        event.preventDefault();
        setBody(lastMessage.body);
        setEditingMessageId(lastMessage.id);
      }
      return;
    }

    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const imageFiles = Array.from(event.clipboardData.files).filter((file) =>
      file.type.startsWith("image/"),
    );

    if (imageFiles.length > 0) {
      addFiles(imageFiles);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    addFiles(Array.from(event.dataTransfer.files));
  };

  return (
    <section
      className={`chat-composer ${compact ? "compact" : ""}`}
      aria-label={compact ? "Reply in thread" : "Write a message"}
      onDragOver={(event) => event.preventDefault()}
      onDrop={handleDrop}
    >
      {editingMessageId ? (
        <div className="chat-composer-editing label-xs-semibold">
          Editing your last message
          <button
            type="button"
            onClick={() => {
              setBody("");
              setEditingMessageId(null);
            }}
          >
            Cancel
          </button>
        </div>
      ) : null}

      {scheduledDraft ? (
        <div className="chat-scheduled-confirmation" role="status" aria-live="polite">
          <DsIcon name="clock-clockwise" size={20} />
          <span className="label-s">
            Your message will be sent {lowercaseInitial(scheduledDraft.label)}.
          </span>
          <button
            className="label-s-semibold"
            type="button"
            onClick={() => {
              setBody(scheduledDraft.body);
              setAttachments(scheduledDraft.attachments);
              setMentions(scheduledDraft.mentions);
              setProjectMentions(scheduledDraft.projectMentions);
              setScheduledDraft(null);
            }}
          >
            Undo
          </button>
        </div>
      ) : null}

      {draftAction ? (
        <div className="chat-reply-draft">
          {replyDraft?.prompt && <p className="label-s chat-reply-request">{replyDraft.prompt}</p>}
          {replyDraft?.state === "working" ? (
            <BriskAiProgress label="Brisk is drafting…" />
          ) : replyDraft?.state === "review" ? (
            <>
              <p className="paragraph-s">{replyDraft.text}</p>
              <Button type="button" size="S" variant="secondary" disabled={composerOccupied} onClick={() => {
                setBody(replyDraft.text);
                setReplyDraft({ state: "inserted", prompt: replyDraft.prompt });
              }}>Use draft</Button>
              <Button type="button" size="S" variant="ghost" onClick={() => setReplyDraft(null)}>Dismiss</Button>
            </>
          ) : (
            <>
              <Button type="button" size="S" variant="ghost" onClick={() => void generateDraft(replyDraft?.prompt ?? "")}>
                <DsIcon name="star-four" size={14} />
                {replyDraft?.state === "failed" ? "Retry draft" : draftAction.label}
              </Button>
              {replyDraft?.state === "inserted" && body ? <span role="status" className="label-s">Draft ready to edit</span> : null}
              {replyDraft?.state === "failed" ? <span role="status" className="label-s">{replyDraft.error} Your request is saved.</span> : null}
            </>
          )}
        </div>
      ) : null}

      <div className={`composer-box chat-composer-box ${channel}`}>
        {(attachments.length > 0 || mentions.length > 0 || projectMentions.length > 0) ? (
          <div className="chat-composer-chip-row">
            {mentions.map((userId) => {
              const user = users.find((candidate) => candidate.id === userId);
              return user ? <MentionChip key={user.id}>@{user.name}</MentionChip> : null;
            })}
            {projectMentions.map((projectId) => {
              const mentionedProject = projects.find((candidate) => candidate.id === projectId);
              return mentionedProject ? (
                <MentionChip key={mentionedProject.id}>#{mentionedProject.code}</MentionChip>
              ) : null;
            })}
            {attachments.map((attachment) => (
              <span className="chat-draft-attachment label-xs-semibold" key={attachment.id}>
                {attachment.type === "image" && attachment.previewUrl ? (
                  <img src={attachment.previewUrl} alt="" />
                ) : (
                  <DsIcon
                    name={attachment.type === "image" ? "image-square" : attachment.type === "audio" ? "file-audio" : "file-text"}
                    size={14}
                  />
                )}
                <span>{attachment.name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${attachment.name}`}
                  onClick={() =>
                    setAttachments((current) =>
                      current.filter((candidate) => candidate.id !== attachment.id),
                    )
                  }
                >
                  <DsIcon name="x-close-cross" size={12} />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <textarea
          className="composer-input chat-composer-input paragraph-s"
          value={body}
          rows={compact ? 2 : 3}
          placeholder={composerPlaceholder}
          aria-label={`Message ${project.code} ${channel} channel`}
          onChange={(event) => updateBody(event.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
        />

        {activePicker ? (
          <div className="chat-composer-picker">
            {activePicker === "mention" ? (
              <>
                <p className="label-xs-semibold">Mention someone</p>
                {filteredUsers.map((user) => (
                  <button type="button" key={user.id} onClick={() => addUserMention(user)}>
                    <span className={`avatar compact ${user.avatarTone}`}>{user.initials}</span>
                    <span>
                      <strong className="label-s-semibold">{user.name}</strong>
                      <small className="label-xs">{user.roleLabel}</small>
                    </span>
                  </button>
                ))}
                {filteredUsers.length === 0 ? (
                  <span className="chat-picker-empty label-s">No members match.</span>
                ) : null}
              </>
            ) : null}
            {activePicker === "project" ? (
              <>
                <p className="label-xs-semibold">Reference a project</p>
                {filteredProjects.slice(0, 6).map((candidate) => (
                  <button
                    type="button"
                    key={candidate.id}
                    onClick={() => addProjectMention(candidate)}
                  >
                    <DsIcon name="chats" size={16} />
                    <span>
                      <strong className="label-s-semibold">{candidate.code}</strong>
                      <small className="label-xs">{candidate.title}</small>
                    </span>
                  </button>
                ))}
              </>
            ) : null}
            {activePicker === "emoji" ? (
              <div className="chat-emoji-grid" aria-label="Emoji">
                {filteredEmoji.map((option) => (
                  <button
                    type="button"
                    key={option.shortcode}
                    title={`:${option.shortcode}:`}
                    onClick={() => addEmoji(option.emoji)}
                  >
                    {option.emoji}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="composer-toolbar chat-composer-toolbar">
          <div className="composer-tools chat-format-tools" aria-label="Formatting tools">
            <EmphasisButtons bold={isBold} italic={isItalic} onToggle={(style) => {
              if (style === "bold") setIsBold((current) => !current);
              else setIsItalic((current) => !current);
            }} />
            <button type="button" aria-label="Add link" disabled title="Link editing is not available in this prototype. Paste a URL into your message instead.">
              <DsIcon name="link" size={16} />
            </button>
            <button type="button" aria-label="Add image" onClick={() => fileInputRef.current?.click()}>
              <DsIcon name="image-square" size={16} />
            </button>
            <button
              type="button"
              aria-label="Choose emoji"
              aria-expanded={activePicker === "emoji"}
              onClick={() => setActivePicker((current) => current === "emoji" ? null : "emoji")}
            >
              <DsIcon name="smiley" size={16} />
            </button>
          </div>

          <div className="chat-composer-send-area">
            <button
              className="chat-attach-button"
              type="button"
              aria-label="Attach file"
              onClick={() => fileInputRef.current?.click()}
            >
              <DsIcon name="paperclip" size={18} />
            </button>
            <button
              className="chat-record-button"
              type="button"
              aria-label="Record video - coming in V2"
              title="Video recording comes in V2"
              disabled
            >
              <DsIcon name="video-camera" size={18} />
            </button>
            {channel === "external" && (lockedSource || !canUseConnectors) ? (
              <div
                className="chat-source-select locked label-xs-semibold"
                aria-label={`Replies use ${getSourceLabel(outboundSource)}`}
              >
                <SourceLogo
                  source={outboundSource}
                  project={project}
                  direction="composer"
                  tooltipPlacement="end"
                />
                <span>{getSourceLabel(outboundSource)}</span>
              </div>
            ) : channel === "external" ? (
              <BriskSelect<ChatSource> ariaLabel="Choose outbound channel" className="chat-source-picker" triggerClassName="chat-source-select label-xs-semibold"
                clearable={false} searchable={false} open={isSourceMenuOpen}
                onOpenChange={(open) => { setIsSourceMenuOpen(open); if (open) setIsScheduleMenuOpen(false); }}
                triggerContent={<><SourceLogo source={outboundSource} project={project} direction="composer" tooltipPlacement="end" tooltipFocusable={false} /><span>{getSourceLabel(outboundSource)}</span></>}
                placeholder="Choose channel" value={outboundSource}
                options={enabledSources.map((source) => ({ value: source, label: getSourceLabel(source), content: <><SourceLogo source={source} size={20} tooltipFocusable={false} /><span>{getSourceLabel(source)}</span></> }))}
                onChange={(source) => { if (source) setOutboundSource(source); }} />
            ) : null}
            <div
              className={`chat-send-split${isSendDisabled ? " disabled" : ""}`}
              onBlur={(event) => {
                const nextFocus = event.relatedTarget;

                if (!(nextFocus instanceof Node) || !event.currentTarget.contains(nextFocus)) {
                  setIsScheduleMenuOpen(false);
                  setIsCustomScheduleOpen(false);
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setIsScheduleMenuOpen(false);
                  setIsCustomScheduleOpen(false);
                }
              }}
            >
              <button
                className="send-button chat-send-button"
                type="button"
                aria-label={editingMessageId ? "Save message" : "Send message"}
                disabled={isSendDisabled}
                onClick={submit}
              >
                <DsIcon name={editingMessageId ? "check" : "paper-plane-tilt"} size={17} />
              </button>
              {!editingMessageId ? (
                <span
                  className="chat-schedule-tooltip"
                  data-tooltip="Schedule for later"
                >
                  <button
                    className="chat-schedule-toggle"
                    type="button"
                    aria-label="Schedule message for later"
                    aria-haspopup="menu"
                    aria-expanded={isScheduleMenuOpen}
                    disabled={isSendDisabled}
                    onClick={() => {
                      setActivePicker(null);
                      setIsSourceMenuOpen(false);
                      setIsCustomScheduleOpen(false);
                      setIsScheduleMenuOpen((current) => !current);
                    }}
                  >
                    <DsIcon name="caret-down" size={12} />
                  </button>
                </span>
              ) : null}

              {isScheduleMenuOpen ? (
                <div className="chat-schedule-menu" role="menu" aria-label="Schedule message">
                  <p className="label-s">Schedule message</p>
                  <button
                    className="label-m"
                    type="button"
                    role="menuitem"
                    onClick={() => scheduleMessage("Tomorrow at 9:00 am")}
                  >
                    Tomorrow at 9:00 am
                  </button>
                  <button
                    className="label-m"
                    type="button"
                    role="menuitem"
                    onClick={() => scheduleMessage("Monday at 9:00 am")}
                  >
                    Monday at 9:00 am
                  </button>
                  <button
                    className="chat-schedule-custom-trigger label-m"
                    type="button"
                    role="menuitem"
                    aria-expanded={isCustomScheduleOpen}
                    onClick={() => setIsCustomScheduleOpen((current) => !current)}
                  >
                    Custom time
                    <DsIcon name="caret-right" size={14} />
                  </button>
                  {isCustomScheduleOpen ? (
                    <div className="chat-schedule-custom">
                      <label className="label-xs-semibold" htmlFor={`schedule-${project.id}-${channel}`}>
                        Date and time
                      </label>
                      <input
                        id={`schedule-${project.id}-${channel}`}
                        type="datetime-local"
                        value={customScheduleValue}
                        onChange={(event) => setCustomScheduleValue(event.target.value)}
                      />
                      <Button size="S" variant="primary"
                        className="chat-schedule-confirm"
                        type="button"
                        disabled={!customScheduleValue}
                        onClick={() => {
                          const label = formatScheduledDate(customScheduleValue);

                          if (label) {
                            scheduleMessage(label);
                          }
                        }}
                      >
                        <DsIcon name="clock-clockwise" size={16} />
                        Schedule message
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <input
        className="sr-only"
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*,audio/*,.pdf,.doc,.docx"
        onChange={(event) => {
          addFiles(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
    </section>
  );
}

function getComposerPlaceholder(
  basePlaceholder: string,
  project: ChatProject,
  channel: ChatChannel,
  source: ChatSource,
) {
  if (channel !== "external" || source === "brisk") {
    return basePlaceholder;
  }

  const clientPossessive = makePossessive(project.clientName);
  const destination = project.connectors[source].detail;

  if (source === "slack") {
    return `${basePlaceholder} and send to ${clientPossessive} ${destination} Slack channel`;
  }

  if (source === "whatsapp") {
    return `${basePlaceholder} and send to ${clientPossessive} WhatsApp channel`;
  }

  return basePlaceholder;
}

function makePossessive(name: string) {
  return name.toLowerCase().endsWith("s") ? `${name}’` : `${name}’s`;
}

function formatFileSize(bytes: number) {
  if (bytes < 1_000_000) {
    return `${Math.max(1, Math.round(bytes / 1_000))} KB`;
  }

  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

function formatScheduledDate(value: string) {
  const scheduledDate = new Date(value);

  if (Number.isNaN(scheduledDate.getTime())) {
    return null;
  }

  const date = new Intl.DateTimeFormat("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(scheduledDate);
  const time = new Intl.DateTimeFormat("en-AU", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(scheduledDate).toLowerCase();

  return `${date} at ${time}`;
}

function lowercaseInitial(value: string) {
  return `${value.charAt(0).toLowerCase()}${value.slice(1)}`;
}
