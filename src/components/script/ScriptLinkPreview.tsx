"use client";

import { useEffect, useState } from "react";
import { scriptLinkEmbed, type ScriptLinkPreview as LinkPreview } from "@/data/script-visuals";

export type ScriptLinkPreviewLookup = (href: string, signal: AbortSignal) => Promise<LinkPreview | null>;

export function ScriptLinkPreview({ href, onLookup, onAvailability, onTitle }: {
  href: string;
  onLookup?: ScriptLinkPreviewLookup;
  onAvailability: (key: string, available: boolean) => void;
  onTitle: (key: string, title: string) => void;
}) {
  const embed = scriptLinkEmbed(href);
  const [image, setImage] = useState<string>();
  useEffect(() => {
    if (embed || !onLookup) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const preview = await onLookup(href, controller.signal).catch(() => null);
      if (controller.signal.aborted || !preview) return;
      if (preview.title) onTitle(href, preview.title);
      setImage(preview.image);
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [embed, href, onLookup, onTitle]);

  const available = Boolean(embed || image);
  useEffect(() => onAvailability(href, available), [href, onAvailability, available]);

  if (embed) return <iframe className="script-visual-preview" src={embed} title={`Video from ${new URL(href).hostname}`}
    loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />;
  if (image) return <a href={href} target="_blank" rel="noreferrer" aria-label={`Open ${new URL(href).hostname}`}>
    <img className="script-visual-preview" src={image} alt="" loading="lazy" onError={() => setImage(undefined)} />
  </a>;
  return null;
}
