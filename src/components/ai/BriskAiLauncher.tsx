"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { DsIcon } from "@/components/video-review/DsIcon";
import { CommentCountBadge } from "@/components/CommentCountBadge";
import { useBriskAi } from "./BriskAiContext";

type LauncherPosition = {
  x: number;
  y: number;
};

type LauncherDrag = {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  width: number;
  height: number;
  moved: boolean;
};

const launcherPositionStorageKey = "brisk-ai-launcher-position-v1";
const launcherDragThreshold = 5;

export function BriskAiLauncher() {
  const { openAssistant, setAssistantView, view, assistantName, unreadInsightCount } = useBriskAi();
  const [launcherPosition, setLauncherPosition] = useState<LauncherPosition | null>(null);
  const [isLauncherDragging, setIsLauncherDragging] = useState(false);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const launcherDragRef = useRef<LauncherDrag | null>(null);
  const suppressLauncherClickRef = useRef(false);
  const isMinimised = view === "minimised";
  const visible = isMinimised || view === "closed";
  const wasVisible = useRef(visible);
  const actionLabel = isMinimised ? `Resume ${assistantName}` : assistantName;
  const insightLabel = `${unreadInsightCount} new ${unreadInsightCount === 1 ? "insight" : "insights"}`;

  useEffect(() => {
    if (visible && !wasVisible.current) launcherRef.current?.focus({ preventScroll: true });
    wasVisible.current = visible;
  }, [visible]);

  useEffect(() => {
    const storedPosition = window.sessionStorage.getItem(launcherPositionStorageKey);
    if (!storedPosition) return;

    try {
      const parsedPosition: unknown = JSON.parse(storedPosition);
      if (!isLauncherPosition(parsedPosition)) return;

      window.requestAnimationFrame(() => {
        const launcher = launcherRef.current;
        setLauncherPosition(clampLauncherPosition(
          parsedPosition,
          launcher?.offsetWidth ?? 0,
          launcher?.offsetHeight ?? 0,
        ));
      });
    } catch {
      window.sessionStorage.removeItem(launcherPositionStorageKey);
    }
  }, []);

  useEffect(() => {
    if (!launcherPosition) return;
    window.sessionStorage.setItem(launcherPositionStorageKey, JSON.stringify(launcherPosition));
  }, [launcherPosition]);

  useEffect(() => {
    if (!visible) return;
    const keepLauncherInViewport = () => {
      const launcher = launcherRef.current;
      if (!launcher) return;
      setLauncherPosition((current) => {
        if (!current) return current;
        const clamped = clampLauncherPosition(current, launcher.offsetWidth, launcher.offsetHeight);
        return current.x === clamped.x && current.y === clamped.y ? current : clamped;
      });
    };

    keepLauncherInViewport();
    window.addEventListener("resize", keepLauncherInViewport);
    return () => window.removeEventListener("resize", keepLauncherInViewport);
  }, [visible]);

  const handleLauncherPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;

    const bounds = event.currentTarget.getBoundingClientRect();
    launcherDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: bounds.left,
      originY: bounds.top,
      width: bounds.width,
      height: bounds.height,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleLauncherPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = launcherDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(deltaX, deltaY) < launcherDragThreshold) return;

    drag.moved = true;
    setIsLauncherDragging(true);
    setLauncherPosition(clampLauncherPosition(
      { x: drag.originX + deltaX, y: drag.originY + deltaY },
      drag.width,
      drag.height,
    ));
  };

  const finishLauncherDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = launcherDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    suppressLauncherClickRef.current = drag.moved;
    if (drag.moved) {
      window.setTimeout(() => {
        suppressLauncherClickRef.current = false;
      }, 0);
    }
    launcherDragRef.current = null;
    setIsLauncherDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  if (!visible) return null;

  return (
    <button
      ref={launcherRef}
      className={`brisk-ai-launcher ${isLauncherDragging ? "is-dragging" : ""}`}
      type="button"
      aria-label={unreadInsightCount ? `${actionLabel}, ${insightLabel}` : actionLabel}
      aria-expanded={false}
      style={{
        top: launcherPosition ? `${launcherPosition.y}px` : "auto",
        right: launcherPosition ? "auto" : "var(--brisk-space-2xl)",
        bottom: launcherPosition ? "auto" : "calc(var(--brisk-space-3xl) * 3)",
        left: launcherPosition ? `${launcherPosition.x}px` : "auto",
      }}
      onClick={() => {
        if (suppressLauncherClickRef.current) {
          suppressLauncherClickRef.current = false;
          return;
        }
        if (isMinimised) setAssistantView("panel");
        else openAssistant();
      }}
      onPointerCancel={finishLauncherDrag}
      onPointerDown={handleLauncherPointerDown}
      onPointerMove={handleLauncherPointerMove}
      onPointerUp={finishLauncherDrag}
    >
      <DsIcon name="star-four" size={16} />
      <span className="label-s-semibold">{assistantName}</span>
      <CommentCountBadge count={unreadInsightCount} label={insightLabel} maxCount={9} />
    </button>
  );
}

function isLauncherPosition(value: unknown): value is LauncherPosition {
  if (!value || typeof value !== "object") return false;

  const candidate = value as Partial<LauncherPosition>;
  return Number.isFinite(candidate.x) && Number.isFinite(candidate.y);
}

function clampLauncherPosition(position: LauncherPosition, width: number, height: number): LauncherPosition {
  return {
    x: Math.min(Math.max(position.x, 0), Math.max(window.innerWidth - width, 0)),
    y: Math.min(Math.max(position.y, 0), Math.max(window.innerHeight - height, 0)),
  };
}
