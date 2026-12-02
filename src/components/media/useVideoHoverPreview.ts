import { useRef, useState, type PointerEvent } from "react";

export function useVideoHoverPreview() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const session = useRef<{ video: HTMLVideoElement; muted: boolean; time: number } | null>(null);
  const [previewing, setPreviewing] = useState(false);

  function endPreview() {
    const previous = session.current;
    if (!previous) return;
    session.current = null;
    setPreviewing(false);
    previous.video.pause();
    if (previous.video.readyState > 0) previous.video.currentTime = previous.time;
    previous.video.muted = previous.muted;
  }

  function beginPreview(event: PointerEvent<HTMLElement>) {
    const video = videoRef.current;
    if (event.pointerType !== "mouse" || !video || !video.paused || session.current
      || document.fullscreenElement?.contains(video)) return;
    const previous = { video, muted: video.muted, time: video.currentTime };
    session.current = previous;
    video.muted = true;
    setPreviewing(true);
    void video.play().catch(() => {
      if (session.current === previous) endPreview();
    });
  }

  function scrub(event: PointerEvent<HTMLElement>) {
    const video = session.current?.video;
    if (event.pointerType !== "mouse" || !video || !Number.isFinite(video.duration) || video.duration <= 0) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width) return;
    const position = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
    video.currentTime = position * video.duration;
  }

  return { videoRef, previewing, endPreview, hoverEvents: {
    onPointerEnter: beginPreview, onPointerMove: scrub, onPointerLeave: endPreview, onPointerCancel: endPreview,
  } };
}
