import { useCallback, useEffect, useRef, useState } from "react";
import { browserFileStore } from "@/lib/browser-file-store";

const files = browserFileStore("brisk-review-uploads", "files");
const fileKey = (scope: string, id: string) => JSON.stringify([scope, id]);

export function useSaveReviewFile(scope: string, notify: (message: string) => void) {
  const pending = useRef(false);
  const activeScope = useRef<string | null>(scope);
  useEffect(() => {
    activeScope.current = scope;
    return () => { activeScope.current = null; };
  }, [scope]);
  return async (file: File) => {
    if (pending.current) {
      notify("Wait for the current file to finish saving.");
      return;
    }
    pending.current = true;
    const id = crypto.randomUUID();
    try {
      notify("Saving file in this browser…");
      await files.save(fileKey(scope, id), file);
      if (activeScope.current === scope) return id;
      await files.remove(fileKey(scope, id));
    } catch {
      if (activeScope.current === scope) notify("This browser couldn’t save the file. Check the available space and try again.");
    } finally {
      pending.current = false;
    }
  };
}

export const readReviewFile = (scope: string, id: string) => files.load(fileKey(scope, id));
// Release replaced or deleted files only after their metadata has been saved.
export function useCommittedReviewFiles(scope: string) {
  const previous = useRef<{ scope: string; ids: Set<string> } | null>(null);
  return useCallback((ids: (string | undefined)[]) => {
    const retained = new Set(ids.filter((id): id is string => Boolean(id)));
    if (previous.current?.scope === scope) {
      for (const id of previous.current.ids) {
        if (!retained.has(id)) void files.remove(fileKey(scope, id)).catch(() => undefined);
      }
    }
    previous.current = { scope, ids: retained };
  }, [scope]);
}

export function useReviewFileUrl(scope: string, id?: string) {
  const key = id ? fileKey(scope, id) : null;
  const [loaded, setLoaded] = useState<{ key: string; url?: string }>();
  useEffect(() => {
    if (!key) return;
    let active = true;
    let url: string | undefined;
    void files.load(key).then(file => {
      if (!active) return;
      url = file && URL.createObjectURL(file);
      setLoaded({ key, url });
    }).catch(() => { if (active) setLoaded({ key }); });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [key]);
  return loaded?.key === key ? loaded?.url : undefined;
}
