import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCaption } from "@/features/captions/operations";
import { createDefaultStyleSettings } from "@/features/captions/presets";
import {
  claimNextQueuedJob,
  createJob,
  getJobById,
} from "@/features/jobs/repository";
import {
  createProject,
  deleteProject,
  duplicateProject,
  getProjectById,
  updateProject,
} from "@/features/projects/repository";
import { runTranscriptionPipeline } from "@/features/transcription/pipeline";
import type { TranscriptionProvider } from "@/features/transcription/types";
import { getFfmpegBinary, runBinary } from "@/lib/ffmpeg/binary";
import { generateThumbnail } from "@/lib/ffmpeg/ffmpeg";
import { probeMediaFile } from "@/lib/ffmpeg/ffprobe";
import { getUploadsDir, resolveSafePath } from "@/lib/storage/paths";
import { processRenderJob } from "../../worker/processors/render";

describe("Media, SQLite, Transcription Pipeline, and Remotion+FFmpeg Render", () => {
  let tmpDir: string;
  let sampleVideoPath: string;
  let createdProjectId: string | null = null;
  let duplicatedProjectId: string | null = null;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "caption-studio-int-"));
    sampleVideoPath = path.join(tmpDir, "sample-portrait.mp4");

    // Generate a real 2.0s 720x1280 portrait video with 440Hz audio tone using FFmpeg
    const gen = await runBinary(getFfmpegBinary(), [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=#18191C:s=720x1280:r=30:d=2",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:sample_rate=44100:duration=2",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-shortest",
      sampleVideoPath,
    ]);
    if (gen.code !== 0) {
      throw new Error(`Could not generate sample video: ${gen.stderr}`);
    }
  });

  afterAll(async () => {
    if (createdProjectId) await deleteProject(createdProjectId).catch(() => {});
    if (duplicatedProjectId) await deleteProject(duplicatedProjectId).catch(() => {});
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  });

  it("probes real video metadata and generates a JPEG thumbnail", async () => {
    const probed = await probeMediaFile(sampleVideoPath);
    expect(probed.width).toBe(720);
    expect(probed.height).toBe(1280);
    expect(probed.aspectRatio).toBe("9:16");
    expect(probed.hasAudio).toBe(true);
    expect(probed.duration).toBeGreaterThan(1.8);

    const thumbPath = path.join(tmpDir, "thumb.jpg");
    await generateThumbnail(sampleVideoPath, thumbPath, 0.5);
    const stat = await fs.stat(thumbPath);
    expect(stat.size).toBeGreaterThan(500);
  });

  it("extracts audio chunks and aligns Gujarati + Hinglish + English words via pipeline", async () => {
    const stubProvider: TranscriptionProvider = {
      name: "test-adapter",
      async transcribeChunk({ language }) {
        if (language === "gu") {
          return {
            text: "આજે આપણે એક નવો પ્રોજેક્ટ બનાવવાના છીએ.",
            detectedLanguage: "gujarati",
            segments: [{ start: 0.1, end: 1.8, text: "આજે આપણે એક નવો પ્રોજેક્ટ બનાવવાના છીએ." }],
            words: [],
          };
        }
        return {
          text: "Guys aaj hum ek amazing project banayenge.",
          detectedLanguage: "hindi",
          segments: [{ start: 0.1, end: 1.8, text: "Guys aaj hum ek amazing project banayenge." }],
          words: [
            { word: "Guys", start: 0.1, end: 0.35 },
            { word: "aaj", start: 0.4, end: 0.6 },
            { word: "hum", start: 0.65, end: 0.85 },
            { word: "ek", start: 0.9, end: 1.05 },
            { word: "amazing", start: 1.1, end: 1.45 },
            { word: "project", start: 1.5, end: 1.75 },
            { word: "banayenge.", start: 1.76, end: 1.95 },
          ],
        };
      },
    };

    const guRes = await runTranscriptionPipeline({
      videoPath: sampleVideoPath,
      workingDir: path.join(tmpDir, "gu-work"),
      language: "gu",
      provider: stubProvider,
    });
    expect(guRes.detectedLanguage).toBe("Gujarati");
    expect(guRes.captions.length).toBeGreaterThan(0);
    expect(guRes.captions[0].text).toContain("આજે આપણે");
    expect(guRes.captions[0].words.length).toBe(6);

    const hiRes = await runTranscriptionPipeline({
      videoPath: sampleVideoPath,
      workingDir: path.join(tmpDir, "hi-work"),
      language: "hinglish",
      provider: stubProvider,
    });
    expect(hiRes.detectedLanguage).toBe("Hinglish");
    expect(hiRes.captions.map((c) => c.text).join(" ")).toContain("amazing project");
  });

  it("persists projects in SQLite, duplicates media, and renders an MP4 with burned captions + synced audio", async () => {
    const project = await createProject({
      name: "Integration Render Test",
      aspectRatio: "9:16",
      language: "auto",
      styleSettings: createDefaultStyleSettings("viral-shorts"),
    });
    createdProjectId = project.id;

    const uploadDir = getUploadsDir(project.id);
    await fs.mkdir(uploadDir, { recursive: true });
    const destVideo = resolveSafePath(uploadDir, "sample.mp4");
    await fs.copyFile(sampleVideoPath, destVideo);
    const probed = await probeMediaFile(destVideo);

    const captions = [
      createCaption({
        start: 0.1,
        end: 1.0,
        text: "Caption Studio LIVE",
        animation: "karaoke-highlight",
      }),
      createCaption({
        start: 1.05,
        end: 1.9,
        text: "ગુજરાતી અને Hinglish",
        animation: "word-pop",
      }),
    ];

    const updated = await updateProject(project.id, {
      video: {
        filename: "sample.mp4",
        originalName: "sample-portrait.mp4",
        mimeType: "video/mp4",
        sizeBytes: probed.sizeBytes,
        duration: probed.duration,
        width: probed.width,
        height: probed.height,
        fps: probed.fps,
        aspectRatio: probed.aspectRatio,
        hasAudio: probed.hasAudio,
        audioCodec: probed.audioCodec,
        videoCodec: probed.videoCodec,
      },
      captions,
    });
    expect(updated?.captions.length).toBe(2);

    const copy = await duplicateProject(project.id);
    expect(copy).not.toBeNull();
    duplicatedProjectId = copy!.id;
    const loadedCopy = await getProjectById(copy!.id);
    expect(loadedCopy?.captions.length).toBe(2);

    const renderJob = await createJob({
      projectId: project.id,
      type: "render",
      payload: {
        projectId: project.id,
        exportSettings: {
          format: "mp4",
          resolution: "720p",
          aspectRatio: "9:16",
          fps: 30,
          quality: "standard",
          filename: "integration-output",
          preserveAudio: true,
          showCaptions: true,
        },
      },
    });

    const claimed = await claimNextQueuedJob();
    expect(claimed?.id).toBe(renderJob.id);

    await processRenderJob(claimed!);
    const finished = await getJobById(renderJob.id);
    expect(finished?.error).toBeNull();
    expect(finished?.status).toBe("completed");
    expect(finished?.outputPath).toBeTruthy();

    const renderedMeta = await probeMediaFile(finished!.outputPath!);
    expect(renderedMeta.width).toBe(720);
    expect(renderedMeta.height).toBe(1280);
    expect(renderedMeta.hasAudio).toBe(true);
    expect(renderedMeta.duration).toBeGreaterThan(1.5);
  }, 240000);
});
