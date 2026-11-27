"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type DragEvent, type MouseEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { ProductionFlowStageKey as Stage } from "@/data/production-flow";
import { reorderedProjectStages } from "./ProjectFlowContext";

type Gesture = { stage: Stage; id: number; startX: number; startY: number; active: boolean };

export function useStageReorder(stages: Stage[], enabled: boolean, commit: (stage: Stage, before: Stage | null) => void) {
  const track = useRef<HTMLOListElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const [drag, setDrag] = useState<{ stage: Stage; x: number; y: number; before: Stage | null | undefined } | null>(null);

  function cancel() {
    gesture.current = null;
    setDrag(null);
  }

  useEffect(() => {
    function targetAt(event: PointerEvent, from: Stage) {
      const item = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-flow-stage]");
      if (!item || item.parentElement !== track.current) return undefined;
      const target = item.dataset.flowStage as Stage;
      if (target === from) return undefined;
      const bounds = item.getBoundingClientRect();
      const offset = event.clientX - (bounds.left + bounds.width / 2);
      // Dropping directly on a chip moves into its position, from either direction.
      const after = Math.abs(offset) <= (item.querySelector(".project-stage-chip")?.clientWidth ?? 0) / 2
        ? stages.indexOf(from) < stages.indexOf(target) : offset > 0;
      const before = stages[stages.indexOf(target) + (after ? 1 : 0)] ?? null;
      return reorderedProjectStages(stages, from, before) ? before : undefined;
    }

    function move(event: PointerEvent) {
      const current = gesture.current;
      if (!current || current.id !== event.pointerId) return;
      if (!current.active && Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 5) return;
      current.active = true;
      suppressClick.current = true;
      setDrag({ stage: current.stage, x: event.clientX, y: event.clientY, before: targetAt(event, current.stage) });
    }

    function finish(event: PointerEvent) {
      const current = gesture.current;
      if (!current || current.id !== event.pointerId) return;
      const before = current.active ? targetAt(event, current.stage) : undefined;
      cancel();
      if (before !== undefined) commit(current.stage, before);
    }

    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") cancel(); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", cancel);
    };
  }, [stages, commit]);

  function handlers(stage: Stage) {
    const movable = enabled && [...stages, null].some(before => reorderedProjectStages(stages, stage, before));
    if (!movable) return {};
    return {
      "data-reorderable": true,
      onPointerDown(event: ReactPointerEvent<HTMLLIElement>) {
        if (!event.isPrimary || event.button !== 0) return;
        suppressClick.current = false;
        const grip = (event.target as Element).closest<HTMLElement>(".project-stage-chip, .project-stage-label");
        if (!grip) return;
        grip.setPointerCapture(event.pointerId);
        gesture.current = { stage, id: event.pointerId, startX: event.clientX, startY: event.clientY, active: false };
      },
      onDragStart: (event: DragEvent) => event.preventDefault(),
      onClickCapture(event: MouseEvent) {
        if (suppressClick.current && event.detail !== 0) {
          event.preventDefault();
          event.stopPropagation();
          suppressClick.current = false;
        }
      },
      onKeyDown(event: ReactKeyboardEvent) {
        if (!event.altKey || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
        event.preventDefault();
        const index = stages.indexOf(stage);
        const step = event.key === "ArrowLeft" ? -1 : 1;
        if (!stages[index + step]) return;
        const before = step < 0 ? stages[index - 1] : stages[index + 2] ?? null;
        if (reorderedProjectStages(stages, stage, before)) commit(stage, before);
      },
    };
  }

  return { track, drag, handlers };
}
