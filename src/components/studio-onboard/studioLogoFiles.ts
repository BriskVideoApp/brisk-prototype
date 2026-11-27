import { studioLogoMaxBytes } from "@/backend/studio-onboarding";

export const connectedStudioLogoTypes = "image/png,image/jpeg,image/gif,image/webp";
export const connectedStudioLogoError = "Choose a PNG, JPEG, GIF or WebP logo of up to 256 KB.";

export function validConnectedStudioLogo(file: File) {
  return file.size <= studioLogoMaxBytes && connectedStudioLogoTypes.split(",").includes(file.type);
}

export function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
        return;
      }

      reject(new Error("The selected logo could not be read."));
    });
    reader.addEventListener("error", () => reject(reader.error ?? new Error("The selected logo could not be read.")));
    reader.readAsDataURL(file);
  });
}
