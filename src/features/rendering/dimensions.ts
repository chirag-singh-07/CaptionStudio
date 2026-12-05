import type { AspectRatio, VideoMetadata } from "@/types/project";

export function computeOutputDimensions(
  aspectRatio: AspectRatio,
  resolution: "original" | "1080p" | "720p",
  video: VideoMetadata | null | undefined
): { width: number; height: number } {
  const srcW = video?.width || 1920;
  const srcH = video?.height || 1080;

  let baseRatio = srcW / srcH;
  if (aspectRatio === "16:9") baseRatio = 16 / 9;
  else if (aspectRatio === "9:16") baseRatio = 9 / 16;
  else if (aspectRatio === "1:1") baseRatio = 1;

  let width: number;
  let height: number;

  if (resolution === "original" && aspectRatio === "original" && video) {
    width = srcW;
    height = srcH;
  } else {
    const shortSide = resolution === "720p" ? 720 : 1080;
    if (baseRatio >= 1) {
      // Landscape or square
      height = shortSide;
      width = Math.round(height * baseRatio);
    } else {
      // Portrait
      width = shortSide;
      height = Math.round(width / baseRatio);
    }
  }

  // Ensure even dimensions for H.264 yuv420p
  width = Math.max(2, width % 2 === 0 ? width : width + 1);
  height = Math.max(2, height % 2 === 0 ? height : height + 1);
  return { width, height };
}
