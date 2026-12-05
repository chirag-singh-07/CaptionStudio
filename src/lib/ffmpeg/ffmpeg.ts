import fs from "node:fs/promises";
import path from "node:path";
import { getFfmpegBinary, runBinary } from "./binary";

export async function generateThumbnail(
  videoPath: string,
  outputPath: string,
  seekSeconds = 0.5
): Promise<void> {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-ss",
    String(Math.max(0, seekSeconds)),
    "-i",
    videoPath,
    "-frames:v",
    "1",
    "-vf",
    "scale=640:-2",
    "-q:v",
    "3",
    outputPath,
  ];
  const res = await runBinary(getFfmpegBinary(), args);
  if (res.code !== 0) {
    // Fallback to frame 0 if seek past end
    const fallback = await runBinary(getFfmpegBinary(), [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      videoPath,
      "-frames:v",
      "1",
      "-vf",
      "scale=640:-2",
      "-q:v",
      "3",
      outputPath,
    ]);
    if (fallback.code !== 0) {
      throw new Error(`Thumbnail generation failed: ${fallback.stderr.trim()}`);
    }
  }
}

export async function extractAudioChunks(options: {
  videoPath: string;
  outputDir: string;
  segmentDurationSeconds?: number;
  signal?: AbortSignal;
}): Promise<string[]> {
  const segmentSec = options.segmentDurationSeconds ?? 600; // 10 min chunks (~4.8 MB each at 64kbps)
  await fs.mkdir(options.outputDir, { recursive: true });
  const pattern = path.join(options.outputDir, "chunk-%03d.mp3");

  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    options.videoPath,
    "-map",
    "0:a:0",
    "-vn",
    "-ac",
    "1",
    "-ar",
    "16000",
    "-af",
    "highpass=f=80,dynaudnorm=f=150:g=15",
    "-b:a",
    "64k",
    "-f",
    "segment",
    "-segment_time",
    String(segmentSec),
    "-reset_timestamps",
    "1",
    pattern,
  ];

  const res = await runBinary(getFfmpegBinary(), args, { signal: options.signal });
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || "Failed to extract audio track from video.");
  }

  const files = (await fs.readdir(options.outputDir))
    .filter((f) => f.endsWith(".mp3"))
    .sort()
    .map((f) => path.join(options.outputDir, f));

  if (!files.length) {
    throw new Error("No audio stream found in the video file.");
  }

  return files;
}
