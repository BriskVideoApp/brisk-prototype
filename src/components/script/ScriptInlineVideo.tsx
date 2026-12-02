"use client";

import { Container, FullscreenButton, MuteButton, PlayButton, Time, TimeSlider } from "@videojs/react";
import { MuxVideo } from "@videojs/react/media/mux-video";
import { Video, VideoPlayer } from "@videojs/react/video";
import type { ScriptVideoStream } from "@/data/script-video";
import { DsIcon } from "@/components/video-review/DsIcon";

export default function ScriptInlineVideo({ src, stream, label, onError }: {
  src?: string;
  stream?: ScriptVideoStream;
  label: string;
  onError: () => void;
}) {
  return (
    <VideoPlayer title={label}>
      <Container className="script-visual-preview script-inline-video">
        {stream ? (
          <MuxVideo
            source={{ playbackId: stream.playbackId, playback: { token: stream.token }, poster: { token: stream.thumbnailToken } }}
            poster={`https://image.mux.com/${stream.playbackId}/thumbnail.webp?token=${encodeURIComponent(stream.thumbnailToken)}`}
            playsInline preload="metadata" crossOrigin="anonymous" onError={onError}
          />
        ) : (
          <Video src={src} playsInline preload="metadata" onError={onError} />
        )}
        <div className="script-inline-video-controls">
          <PlayButton render={(props, state) => (
            <button {...props} type="button"><DsIcon name={state.paused ? "play" : "pause"} size={16} /></button>
          )} />
          <TimeSlider.Root className="script-inline-video-seek" aria-label="Seek">
            <TimeSlider.Track className="script-inline-video-track">
              <TimeSlider.Fill className="script-inline-video-fill" />
            </TimeSlider.Track>
            <TimeSlider.Thumb className="script-inline-video-thumb" />
          </TimeSlider.Root>
          <Time.Value type="duration" className="label-xs" />
          <MuteButton render={(props, state) => (
            <button {...props} type="button" className={state.muted ? "is-muted" : undefined}>
              <DsIcon name="speaker-high" size={16} />
            </button>
          )} />
          <FullscreenButton render={props => (
            <button {...props} type="button"><DsIcon name="frame-corners" size={16} /></button>
          )} />
        </div>
      </Container>
    </VideoPlayer>
  );
}
