"use client";

import dynamic from "next/dynamic";

export const ScriptVideoPreview = dynamic(() => import("./ScriptInlineVideo"), { ssr: false });
