import type { CaptionItem, ProjectStyleSettings } from "./caption";

export type AspectRatio = "original" | "16:9" | "9:16" | "1:1";
export type TranscriptionLanguage = "auto" | "en" | "hinglish" | "gu";

export interface VideoMetadata {
  filename: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  duration: number;
  width: number;
  height: number;
  fps: number;
  aspectRatio: string;
  hasAudio: boolean;
  audioCodec?: string;
  videoCodec?: string;
  thumbnailPath?: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  language: TranscriptionLanguage;
  detectedLanguage: string | null;
  video: VideoMetadata | null;
  captionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectData {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  language: TranscriptionLanguage;
  detectedLanguage: string | null;
  video: VideoMetadata | null;
  styleSettings: ProjectStyleSettings;
  captions: CaptionItem[];
  timelineZoom: number;
  createdAt: string;
  updatedAt: string;
}
