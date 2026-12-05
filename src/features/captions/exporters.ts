import type { CaptionItem } from "@/types/caption";
import type { ProjectData } from "@/types/project";

function pad(num: number, width = 2): string {
  return String(num).padStart(width, "0");
}

export function formatSrtTimestamp(seconds: number): string {
  const msTotal = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(msTotal / 3600000);
  const minutes = Math.floor((msTotal % 3600000) / 60000);
  const secs = Math.floor((msTotal % 60000) / 1000);
  const millis = msTotal % 1000;
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)},${pad(millis, 3)}`;
}

export function formatVttTimestamp(seconds: number): string {
  const msTotal = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(msTotal / 3600000);
  const minutes = Math.floor((msTotal % 3600000) / 60000);
  const secs = Math.floor((msTotal % 60000) / 1000);
  const millis = msTotal % 1000;
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)}.${pad(millis, 3)}`;
}

export function captionsToSrt(captions: CaptionItem[]): string {
  const ordered = [...captions].sort((a, b) => a.start - b.start);
  return ordered
    .filter((c) => c.text.trim().length > 0)
    .map(
      (c, index) =>
        `${index + 1}\n${formatSrtTimestamp(c.start)} --> ${formatSrtTimestamp(c.end)}\n${c.text.trim()}`
    )
    .join("\n\n");
}

export function captionsToVtt(captions: CaptionItem[]): string {
  const ordered = [...captions].sort((a, b) => a.start - b.start);
  const cues = ordered
    .filter((c) => c.text.trim().length > 0)
    .map(
      (c, index) =>
        `${index + 1}\n${formatVttTimestamp(c.start)} --> ${formatVttTimestamp(c.end)}\n${c.text.trim()}`
    )
    .join("\n\n");
  return `WEBVTT\n\n${cues}\n`;
}

export function projectToBackupJson(project: ProjectData): string {
  return JSON.stringify(
    {
      schemaVersion: "2.0",
      exportedAt: new Date().toISOString(),
      name: project.name,
      aspectRatio: project.aspectRatio,
      language: project.language,
      detectedLanguage: project.detectedLanguage,
      styleSettings: project.styleSettings,
      captions: project.captions,
      timelineZoom: project.timelineZoom,
    },
    null,
    2
  );
}
