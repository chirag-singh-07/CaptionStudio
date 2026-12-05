import type { AspectRatio, TranscriptionLanguage } from "./project";

export type JobType = "transcription" | "render";
export type JobStatus = "queued" | "processing" | "completed" | "failed" | "cancelled";

export interface ExportSettings {
  format: "mp4";
  resolution: "original" | "1080p" | "720p";
  aspectRatio: AspectRatio;
  fps: 24 | 30 | 60;
  quality: "standard" | "high" | "ultra";
  filename: string;
  preserveAudio: boolean;
  showCaptions: boolean;
}

export interface TranscriptionJobPayload {
  projectId: string;
  language: TranscriptionLanguage;
  maxWordsPerCaption?: number;
}

export interface RenderJobPayload {
  projectId: string;
  exportSettings: ExportSettings;
}

export interface JobRecord {
  id: string;
  projectId: string;
  type: JobType;
  status: JobStatus;
  progress: number; // 0 - 100
  stage: string;
  message: string | null;
  error: string | null;
  payloadJson: string;
  resultJson: string | null;
  outputPath: string | null;
  etaSeconds: number | null;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  completedAt: string | null;
}
