import React from "react";
import { AbsoluteFill, Html5Video, OffthreadVideo, useCurrentFrame, useVideoConfig } from "remotion";
import { CaptionRenderer } from "./CaptionRenderer";
import type { CaptionItem, ProjectStyleSettings } from "@/types/caption";

export interface CaptionCompositionProps {
  videoSrc: string;
  captions: CaptionItem[];
  styleSettings: ProjectStyleSettings;
  showCaptions: boolean;
  selectedCaptionId?: string | null;
  volume?: number;
  muted?: boolean;
  isRendering?: boolean;
  interactive?: boolean;
  onPointerDownCaption?: (e: React.PointerEvent<HTMLDivElement>, captionId: string) => void;
}

export const CaptionComposition: React.FC<CaptionCompositionProps> = ({
  videoSrc,
  captions,
  styleSettings,
  showCaptions,
  selectedCaptionId,
  volume = 1,
  muted = false,
  isRendering = false,
  interactive = false,
  onPointerDownCaption,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const currentTime = frame / fps;

  const activeCaptions = showCaptions && styleSettings.showCaptions
    ? captions.filter((c) => currentTime >= c.start && currentTime <= c.end && c.text.trim().length > 0)
    : [];

  const customFontName = styleSettings.typography.customFontName;
  const customFontUrl = styleSettings.typography.customFontUrl;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#090A0B",
        overflow: "hidden",
      }}
    >
      {customFontName && customFontUrl ? (
        <style>
          {`@font-face { font-family: '${customFontName}'; src: url('${customFontUrl}'); font-display: swap; }`}
        </style>
      ) : null}
      {videoSrc ? (
        isRendering ? (
          <OffthreadVideo
            src={videoSrc}
            muted={muted}
            volume={volume}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
            }}
          />
        ) : (
          <Html5Video
            src={videoSrc}
            muted={muted}
            volume={volume}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
            }}
          />
        )
      ) : null}

      {activeCaptions.map((caption) => (
        <CaptionRenderer
          key={caption.id}
          caption={caption}
          currentTime={currentTime}
          styleSettings={styleSettings}
          compositionWidth={width}
          compositionHeight={height}
          isSelected={caption.id === selectedCaptionId}
          interactive={interactive}
          onPointerDownCaption={onPointerDownCaption}
        />
      ))}
    </AbsoluteFill>
  );
};
