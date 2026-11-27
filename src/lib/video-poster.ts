export function captureVideoPoster(file: File, maxDimension = 160): Promise<string | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let finished = false;
    const finish = (posterUrl?: string) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timeout);
      video.pause();
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(posterUrl);
    };
    const capture = () => {
      if (!video.videoWidth || !video.videoHeight) { finish(); return; }
      try {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, maxDimension / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) { finish(); return; }
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        finish(canvas.toDataURL("image/jpeg", 0.68));
      } catch { finish(); }
    };
    const timeout = window.setTimeout(() => finish(), 4000);
    video.muted = true;
    video.preload = "auto";
    video.onloadedmetadata = () => {
      if (video.duration > 0.2) video.currentTime = Math.min(0.2, video.duration / 2);
      else capture();
    };
    video.onseeked = capture;
    video.onerror = () => finish();
    video.src = url;
  });
}

/** Produce a small, chronological contact sheet without uploading the clip. */
export function captureVideoContactSheet(file: Blob | string): Promise<string | undefined> {
  if (typeof file === "string" && !file.startsWith("blob:" + window.location.origin + "/")) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const url = typeof file === "string" ? file : URL.createObjectURL(file);
    const video = document.createElement("video");
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    const positions = [0.12, 0.36, 0.64, 0.88];
    canvas.width = 512;
    canvas.height = 384;
    let index = 0;
    let finished = false;

    function finish(image?: string) {
      if (finished) return;
      finished = true;
      window.clearTimeout(timeout);
      video.onloadedmetadata = video.onseeked = video.onerror = null;
      video.removeAttribute("src");
      video.load();
      if (typeof file !== "string") URL.revokeObjectURL(url);
      resolve(image);
    }

    const timeout = window.setTimeout(finish, 7500);
    video.muted = true;
    video.preload = "auto";
    video.onerror = () => finish();
    video.onloadedmetadata = () => {
      if (!context || !video.videoWidth || !video.videoHeight || !Number.isFinite(video.duration) || video.duration <= 0) {
        finish();
        return;
      }
      context.fillStyle = "#000";
      context.fillRect(0, 0, canvas.width, canvas.height);
      video.currentTime = video.duration * positions[0];
    };
    video.onseeked = () => {
      if (!context) return;
      try {
        const width = canvas.width / 2;
        const height = canvas.height / 2;
        const scale = Math.min(width / video.videoWidth, height / video.videoHeight);
        const frameWidth = video.videoWidth * scale;
        const frameHeight = video.videoHeight * scale;
        context.drawImage(video,
          (index % 2) * width + (width - frameWidth) / 2,
          Math.floor(index / 2) * height + (height - frameHeight) / 2,
          frameWidth, frameHeight);
        index += 1;
        if (index === positions.length) finish(canvas.toDataURL("image/jpeg", 0.6));
        else video.currentTime = video.duration * positions[index];
      } catch {
        finish();
      }
    };
    video.src = url;
  });
}
