import { browserFileStore } from "@/lib/browser-file-store";

export const scriptVisualFiles = browserFileStore("brisk-script-visuals", "files");
export const scriptVisualFileKey = (scope: string, id: string) => JSON.stringify([scope, id]);
