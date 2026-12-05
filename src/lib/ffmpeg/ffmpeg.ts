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
  format?: "mp3" | "wav";
  signal?: AbortSignal;
}): Promise<string[]> {
  const format = options.format ?? "mp3";
  const segmentSec = options.segmentDurationSeconds ?? (format === "wav" ? 25 : 600);
  await fs.mkdir(options.outputDir, { recursive: true });
  const pattern = path.join(options.outputDir, `chunk-%03d.${format}`);

  const codecArgs =
    format === "wav"
      ? ["-c:a", "pcm_s16le"]
      : ["-b:a", "64k"];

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
    "highpass=f=80",
    ...codecArgs,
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
    .filter((f) => f.endsWith(`.${format}`))
    .sort()
    .map((f) => path.join(options.outputDir, f));

  if (!files.length) {
    throw new Error("No audio stream found in the video file.");
  }

  return files;
}

export interface SpeechIsland {
  start: number;
  end: number;
}

export async function extractCleanAudioWav(
  videoPath: string,
  outputWavPath: string,
  signal?: AbortSignal
): Promise<void> {
  await fs.mkdir(path.dirname(outputWavPath), { recursive: true });
  const res = await runBinary(
    getFfmpegBinary(),
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      videoPath,
      "-map",
      "0:a:0",
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-af",
      "highpass=f=80",
      "-c:a",
      "pcm_s16le",
      outputWavPath,
    ],
    { signal }
  );
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || "Failed to extract audio track from video.");
  }
}

export async function sliceAudioWav(
  inputWavPath: string,
  outputWavPath: string,
  startSec: number,
  endSec: number,
  signal?: AbortSignal
): Promise<void> {
  const duration = Math.max(0.2, endSec - startSec);
  const res = await runBinary(
    getFfmpegBinary(),
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-ss",
      String(Math.max(0, startSec)),
      "-t",
      String(duration),
      "-i",
      inputWavPath,
      "-ac",
      "1",
      "-ar",
      "16000",
      "-c:a",
      "pcm_s16le",
      outputWavPath,
    ],
    { signal }
  );
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || "Failed to slice audio segment.");
  }
}

async function detectMeanVolumeDb(audioPath: string, signal?: AbortSignal): Promise<number> {
  const res = await runBinary(
    getFfmpegBinary(),
    ["-hide_banner", "-i", audioPath, "-af", "volumedetect", "-f", "null", "-"],
    { signal }
  );
  const match = /mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i.exec(res.stderr);
  return match ? Number(match[1]) : -26;
}

async function runSilenceDetect(
  audioPath: string,
  noiseDb: number,
  minSilenceSec: number,
  signal?: AbortSignal
): Promise<Array<{ start: number; end: number }>> {
  const res = await runBinary(
    getFfmpegBinary(),
    [
      "-hide_banner",
      "-i",
      audioPath,
      "-af",
      `silencedetect=noise=${noiseDb}dB:d=${minSilenceSec}`,
      "-f",
      "null",
      "-",
    ],
    { signal }
  );

  const silences: Array<{ start: number; end: number }> = [];
  let pendingStart: number | null = null;

  for (const line of res.stderr.split(/\r?\n/)) {
    const startMatch = /silence_start:\s*(-?\d+(?:\.\d+)?)/.exec(line);
    if (startMatch) {
      pendingStart = Math.max(0, Number(startMatch[1]));
      continue;
    }
    const endMatch = /silence_end:\s*(-?\d+(?:\.\d+)?)/.exec(line);
    if (endMatch) {
      const endVal = Math.max(0, Number(endMatch[1]));
      silences.push({
        start: pendingStart ?? Math.max(0, endVal - minSilenceSec),
        end: endVal,
      });
      pendingStart = null;
    }
  }

  if (pendingStart !== null) {
    silences.push({ start: pendingStart, end: Number.POSITIVE_INFINITY });
  }

  return silences;
}

/**
 * Detects spoken audio intervals ("speech islands") using adaptive FFmpeg volumedetect + silencedetect.
 * Prevents caption timing from drifting across pauses and avoids slicing words across fixed chunks.
 */
export async function detectSpeechIslands(
  audioPath: string,
  totalDuration: number,
  options?: {
    minSilenceSec?: number;
    maxIslandSec?: number;
    paddingSec?: number;
    signal?: AbortSignal;
  }
): Promise<SpeechIsland[]> {
  const safeDuration = Math.max(0.5, totalDuration);
  const minSilenceSec = options?.minSilenceSec ?? 0.35;
  const maxIslandSec = options?.maxIslandSec ?? 18;
  const paddingSec = options?.paddingSec ?? 0.1;

  const meanDb = await detectMeanVolumeDb(audioPath, options?.signal).catch(() => -26);
  const adaptiveNoiseDb = Math.round(Math.max(-46, Math.min(-24, meanDb - 9)));

  const silences = await runSilenceDetect(
    audioPath,
    adaptiveNoiseDb,
    minSilenceSec,
    options?.signal
  ).catch(() => []);

  const rawIslands: SpeechIsland[] = [];
  let cursor = 0;

  for (const sil of silences) {
    const silStart = Math.max(0, Math.min(safeDuration, sil.start));
    const silEnd = Math.max(silStart, Math.min(safeDuration, sil.end));
    if (silStart - cursor >= 0.18) {
      rawIslands.push({
        start: Math.max(0, cursor - paddingSec),
        end: Math.min(safeDuration, silStart + paddingSec),
      });
    }
    cursor = Math.max(cursor, silEnd);
  }

  if (safeDuration - cursor >= 0.18) {
    rawIslands.push({
      start: Math.max(0, cursor - paddingSec),
      end: safeDuration,
    });
  }

  if (!rawIslands.length) {
    rawIslands.push({ start: 0, end: safeDuration });
  }

  // Clamp overlaps caused by padding and sub-split overly long islands (> maxIslandSec)
  const finalIslands: SpeechIsland[] = [];
  for (let i = 0; i < rawIslands.length; i++) {
    const curr = rawIslands[i];
    const prevEnd = finalIslands.length ? finalIslands[finalIslands.length - 1].end : 0;
    const start = Math.max(prevEnd, curr.start);
    const end = Math.max(start + 0.15, curr.end);

    if (end - start <= maxIslandSec) {
      finalIslands.push({
        start: Math.round(start * 1000) / 1000,
        end: Math.round(Math.min(safeDuration, end) * 1000) / 1000,
      });
    } else {
      // Sub-split long continuous speech into manageable <= maxIslandSec segments
      let subCursor = start;
      while (subCursor < end - 0.15) {
        const subEnd = Math.min(end, subCursor + maxIslandSec);
        finalIslands.push({
          start: Math.round(subCursor * 1000) / 1000,
          end: Math.round(subEnd * 1000) / 1000,
        });
        subCursor = subEnd;
      }
    }
  }

  return finalIslands;
}
