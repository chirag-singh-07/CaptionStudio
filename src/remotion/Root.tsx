import React from "react";
import { Composition } from "remotion";
import { CaptionComposition, type CaptionCompositionProps } from "@/features/rendering/CaptionComposition";
import { createDefaultStyleSettings } from "@/features/captions/presets";

const DEFAULT_PROPS: CaptionCompositionProps = {
  videoSrc: "",
  captions: [],
  styleSettings: createDefaultStyleSettings("creator-style"),
  showCaptions: true,
  isRendering: true,
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <style>
        {`
          @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&family=JetBrains+Mono:wght@500;700;800&family=Montserrat:ital,wght@0,600;0,700;0,800;0,900;1,700;1,900&family=Noto+Sans+Gujarati:wght@400;500;600;700;800;900&family=Playfair+Display:wght@600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Space+Grotesk:wght@600;700&display=swap');
        `}
      </style>
      <Composition
        id="CaptionStudioVideo"
        component={CaptionComposition as unknown as React.ComponentType<Record<string, unknown>>}
        durationInFrames={300}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={DEFAULT_PROPS as unknown as Record<string, unknown>}
        calculateMetadata={({ props }) => {
          const p = props as unknown as {
            width?: number;
            height?: number;
            fps?: number;
            durationInFrames?: number;
          };
          return {
            width: p.width ?? 1080,
            height: p.height ?? 1920,
            fps: p.fps ?? 30,
            durationInFrames: Math.max(1, p.durationInFrames ?? 300),
          };
        }}
      />
    </>
  );
};
