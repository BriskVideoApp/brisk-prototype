"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { ScriptMediaItem } from "@/data/script";
import type { ScriptVideoLookup, ScriptVideoStream } from "@/data/script-video";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { scriptVisualFiles } from "./script-local-visuals";

const ScriptInlineVideo = dynamic(() => import("./ScriptInlineVideo"), { ssr: false });

export function ScriptUploadPreview({ fileKey, item, onAvailability, lookupVideo }: {
  fileKey: string;
  item: ScriptMediaItem;
  onAvailability: (key: string, available: boolean) => void;
  lookupVideo?: ScriptVideoLookup;
}) {
  const [source, setSource] = useState<string | null>();
  const [localFailed, setLocalFailed] = useState(false);
  const [streamFailed, setStreamFailed] = useState(false);
  const [stream, setStream] = useState<ScriptVideoStream>();
  const [attempt, setAttempt] = useState(0);
  const shared = Boolean(item.muxUpload && lookupVideo);

  useEffect(() => {
    if (!item.browserFile) return;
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
    };
  }, [fileKey, item.browserFile]);

  const uploadId = item.muxUpload?.uploadId;
  useEffect(() => {
    if (!uploadId || !lookupVideo) return;
    const controller = new AbortController();
    const lookup = lookupVideo;
    let timer: number;
    const started = Date.now();

    async function check() {
      try {
        const result = await lookup(item.id, controller.signal);
        if (controller.signal.aborted) return;
        if (result === "processing" && Date.now() - started < 5 * 60_000) {
          timer = window.setTimeout(check, 5000);
        } else if (result === "processing") {
          setStreamFailed(true);
        } else {
          setStream(result);
        }
      } catch {
        if (!controller.signal.aborted) setStreamFailed(true);
      }
    }

    // Give the Script's automatic save time to publish the new attachment.
    timer = window.setTimeout(check, attempt ? 0 : 750);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [attempt, item.id, lookupVideo, uploadId]);

  const playback = shared && !streamFailed ? stream : undefined;
  const available = Boolean(playback || (source && !localFailed));
  useEffect(() => {
    onAvailability(fileKey, available);
  }, [available, fileKey, onAvailability]);

  const localVideo = source && !localFailed ? source : undefined;
  if (item.browserFile === "image" && localVideo) {
    return <img className="script-visual-preview" src={localVideo} alt={item.label} onError={() => setLocalFailed(true)} />;
  }
  if (!available && !shared) {
    if (localFailed) return <span className="label-xs">This browser couldn’t preview {item.label}.</span>;
    return source === null ? <span className="label-xs">Preview for {item.label} is saved in the browser that added it.</span> : null;
  }
  return <div className="script-upload-preview">
    {available && <ScriptInlineVideo src={localVideo} stream={playback} label={item.label}
      onError={() => playback ? setStreamFailed(true) : setLocalFailed(true)} />}
    {shared && !playback && (streamFailed ? (
      <Button type="button" variant="ghost" size="S" onClick={() => {
        setStream(undefined);
        setStreamFailed(false);
        setAttempt(current => current + 1);
      }}>Retry shared preview</Button>
    ) : <span className="label-xs" role="status">Preparing shared video…</span>)}
  </div>;
}
