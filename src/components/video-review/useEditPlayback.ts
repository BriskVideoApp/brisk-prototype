"use client";

import { useEffect, useState } from "react";
import type { SharedEditAccess } from "@/backend/shared-edit";

export function useEditPlayback(access: SharedEditAccess | null, version: string | undefined) {
  const [result, setResult] = useState<{ access: SharedEditAccess; version: string; url?: string; error?: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!access || !version) return;
    const controller = new AbortController();
    let expiry: number | undefined;
    const request = async () => {
      try {
        const receipt = await access.playback(version, controller.signal);
        if (controller.signal.aborted) return;
        setResult({ access, version, url: receipt.url });
        expiry = window.setTimeout(request, Math.max(5000, Date.parse(receipt.expiresAt) - Date.now() - 30000));
      } catch { if (!controller.signal.aborted) setResult({ access, version, error: true }); }
    };
    void request();
    return () => { controller.abort(); window.clearTimeout(expiry); };
  }, [access, version, attempt]);
  return { ...(access && version && result?.access === access && result.version === version ? result : {}), retry: () => setAttempt(n => n + 1) };
}
