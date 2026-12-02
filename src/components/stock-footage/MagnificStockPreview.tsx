import { magnificUrl, type MagnificClipReference } from "@/data/stock-footage";

export function MagnificStockPreview({ clip, className, autoPlay, onError }: {
  clip: Pick<MagnificClipReference, "title" | "preview" | "thumbnail">;
  className?: string;
  autoPlay?: boolean;
  onError?: () => void;
}) {
  const preview = magnificUrl(clip.preview, true);
  const thumbnail = magnificUrl(clip.thumbnail, true);
  if (preview) return <video className={className} controls playsInline preload="none" src={preview} poster={thumbnail}
    autoPlay={autoPlay} muted={autoPlay} onError={onError} aria-label={`Preview ${clip.title}`} />;
  return thumbnail ? <img className={className} src={thumbnail} alt="" loading="lazy" onError={onError} /> : null;
}
