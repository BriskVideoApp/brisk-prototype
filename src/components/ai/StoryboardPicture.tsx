"use client";

import { useRef, useEffect } from "react";
import type { StoryboardSketch } from "@/data/brisk-ai";

export function StoryboardPicture({ frame, showCaption = true }: { frame: StoryboardSketch; showCaption?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.setTransform(canvas.width / 160, 0, 0, canvas.height / 90, 0, 0);
    ctx.clearRect(0, 0, 160, 90);
    ctx.fillStyle = getComputedStyle(canvas).getPropertyValue("--brisk-border-secondary").trim();
    ctx.fill(new Path2D(frame.silhouette));
    ctx.lineWidth = 1.3;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = getComputedStyle(canvas).color;
    ctx.stroke(new Path2D(frame.lines));
  }, [frame]);
  return <figure className="brisk-storyboard-picture">
    <canvas ref={ref} width={640} height={360} aria-hidden="true" />
    {showCaption ? <figcaption className="label-xs">{frame.caption}</figcaption> : null}
  </figure>;
}
