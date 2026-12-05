import fs from "node:fs/promises";
import { getFfprobeBinary, runBinary } from "./binary";

export interface ProbedMedia {
  duration: number;
  width: number;
  height: number;
  fps: number;
  aspectRatio: string;
  hasAudio: boolean;
  audioCodec?: string;
  videoCodec?: string;
  sizeBytes: number;
}

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  duration?: string;
}

interface FfprobeOutput {
  streams?: FfprobeStream[];
  format?: {
    duration?: string;
    size?: string;
  };
}

function parseFrameRate(rateStr?: string): number {
  if (!rateStr || rateStr === "0/0") return 30;
  const parts = rateStr.split("/");
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (den > 0 && Number.isFinite(num / den) && num / den > 0) {
      return Math.round((num / den) * 100) / 100;
    }
  }
  const parsed = Number(rateStr);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function computeAspectRatioLabel(width: number, height: number): string {
  if (!width || !height) return "16:9";
  const ratio = width / height;
  if (Math.abs(ratio - 16 / 9) < 0.08) return "16:9";
  if (Math.abs(ratio - 9 / 16) < 0.08) return "9:16";
  if (Math.abs(ratio - 1) < 0.08) return "1:1";
  const divisor = gcd(width, height);
  return `${Math.round(width / divisor)}:${Math.round(height / divisor)}`;
}

export async function probeMediaFile(filePath: string): Promise<ProbedMedia> {
  const stat = await fs.stat(filePath);
  const { stdout, stderr, code } = await runBinary(getFfprobeBinary(), [
    "-v",
    "error",
    "-show_format",
    "-show_streams",
    "-of",
    "json",
    filePath,
  ]);

  if (code !== 0) {
    throw new Error(`FFprobe failed to inspect media file: ${stderr.trim() || "invalid media"}`);
  }

  const parsed = JSON.parse(stdout) as FfprobeOutput;
  const streams = parsed.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === "video");
  const audioStream = streams.find((s) => s.codec_type === "audio");

  if (!videoStream || !videoStream.width || !videoStream.height) {
    throw new Error("No valid video stream was found in this file.");
  }

  const durationRaw =
    Number(parsed.format?.duration) || Number(videoStream.duration) || 0;
  const duration = Number.isFinite(durationRaw) && durationRaw > 0
    ? Math.round(durationRaw * 1000) / 1000
    : 0;

  return {
    duration,
    width: videoStream.width,
    height: videoStream.height,
    fps: parseFrameRate(videoStream.avg_frame_rate || videoStream.r_frame_rate),
    aspectRatio: computeAspectRatioLabel(videoStream.width, videoStream.height),
    hasAudio: Boolean(audioStream),
    audioCodec: audioStream?.codec_name,
    videoCodec: videoStream.codec_name,
    sizeBytes: stat.size,
  };
}

export async function probeAudioDuration(filePath: string): Promise<number> {
  const { stdout, code } = await runBinary(getFfprobeBinary(), [
    "-v",
    "error",
    "-show_format",
    "-of",
    "json",
    filePath,
  ]);
  if (code !== 0) return 0;
  const parsed = JSON.parse(stdout) as FfprobeOutput;
  const dur = Number(parsed.format?.duration);
  return Number.isFinite(dur) && dur > 0 ? dur : 0;
}
